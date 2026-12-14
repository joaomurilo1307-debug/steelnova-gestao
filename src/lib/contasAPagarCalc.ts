import type { ContasAPagar, DiaConta, ItemConta, ObraConta, PessoaDiaria } from "@/lib/contasAPagarTipos";

// ---------------------------------------------------------------------------
// Cálculo PURO (sem banco) do relatório "Contas a pagar": custos do mês por obra.
// Recebe dados simples e devolve o relatório pronto — separado do Prisma de propósito,
// para poder ser testado sem banco. Quem carrega os dados é src/lib/contasAPagar.ts.
//
// Regras (as mesmas do restante do sistema, exceto o almoço):
//  - Diária: horas do ponto × (diária da pessoa, ou a padrão da obra) ÷ horas por diária (8).
//  - Almoço (regra do João, 27/11): todo turno que cobre 12:00–13:00 perde 1 h; sem hora extra.
//  - Contratos: custos avulsos da categoria "Terceiros" + funcionário de valor fixo (no mês do 1º ponto dele na obra).
//  - Compras e notas: desembolsos COM data + demais custos avulsos do mês. Adiantamento não soma (já foi pago).
// ---------------------------------------------------------------------------

export type ObraEntrada = {
  id: string;
  nome: string;
  cliente: string;
  status: string;
  valorContrato: number;
  diariaPadrao: number;
  horasPorDiaria: number;
};

export type PontoEntrada = {
  obraId: string;
  funcionarioId: string;
  nome: string;
  cargo: string | null;
  ativo: boolean;
  regime: string; // "Diaria" | "Fixo"
  diariaPadrao: number | null;
  valorFixo: number;
  dia: string; // yyyy-mm-dd
  entrada: string; // HH:MM
  saida: string; // HH:MM
};

export type CustoEntrada = {
  id?: string;
  obraId: string;
  categoria: string;
  tipo: string;
  descricao: string;
  valorPrevisto: number;
  valorRealizado: number | null;
  data: string; // yyyy-mm-dd
  pessoa?: string | null; // quem pagou do bolso (dono do reembolso); vazio = sem dono
};

export type DesembolsoEntrada = {
  id?: string;
  local?: string | null;
  obraId: string;
  pessoa: string;
  item: string;
  categoria: string;
  valor: number;
  data: string; // yyyy-mm-dd
};

export type EntradaAgregar = {
  ano: number;
  mes: number; // 1–12
  descontaAlmoco: boolean;
  obras: ObraEntrada[];
  pontos: PontoEntrada[]; // só os do mês
  custos: CustoEntrada[]; // só os do mês
  desembolsos: DesembolsoEntrada[]; // só os do mês, com data
  // chave "obraId|funcionarioId" → dia do PRIMEIRO ponto da pessoa naquela obra (de qualquer mês)
  primeiroPontoFixo: Record<string, string>;
};

const ALMOCO_INICIO = 12 * 60;
const ALMOCO_FIM = 13 * 60;

function emMinutos(hhmm: string): number {
  const [h, m] = hhmm.split(":").map(Number);
  return h * 60 + m;
}

export const r2 = (n: number): number => Math.round((n + Number.EPSILON) * 100) / 100;

// Horas de um turno: brutas, almoço descontado e líquidas.
export function turno(
  entrada: string,
  saida: string,
  descontaAlmoco: boolean
): { brutas: number; almoco: number; liquidas: number } {
  const ini = emMinutos(entrada);
  let fim = emMinutos(saida);
  if (!Number.isFinite(ini) || !Number.isFinite(fim)) return { brutas: 0, almoco: 0, liquidas: 0 };
  if (fim < ini) fim += 24 * 60; // virou a meia-noite
  const brutas = (fim - ini) / 60;
  const almoco = descontaAlmoco && ini <= ALMOCO_INICIO && fim >= ALMOCO_FIM ? 1 : 0;
  return { brutas, almoco, liquidas: Math.max(0, brutas - almoco) };
}

type AcumObra = {
  obra: ObraConta;
  diariaPadrao: number;
  horasPorDiaria: number;
  dias: Set<string>;
  pessoas: Map<string, { p: PessoaDiaria; dias: Set<string> }>;
};

export function agregar(inp: EntradaAgregar): ContasAPagar {
  const { ano, mes, descontaAlmoco } = inp;
  const prefixo = `${ano}-${String(mes).padStart(2, "0")}`;
  const diasNoMes = new Date(Date.UTC(ano, mes, 0)).getUTCDate();

  const porObra = new Map<string, AcumObra>();
  for (const o of inp.obras) {
    porObra.set(o.id, {
      obra: {
        obraId: o.id,
        nome: o.nome.trim(),
        cliente: o.cliente,
        status: o.status,
        valorContrato: o.valorContrato,
        diarias: { dias: [], quantidade: 0, horasBrutas: 0, horasAlmoco: 0, horasLiquidas: 0, valor: 0, pessoas: [] },
        contratos: { valor: 0, itens: [] },
        compras: { valor: 0, itens: [], adiantado: 0 },
        total: 0,
      },
      diariaPadrao: o.diariaPadrao,
      horasPorDiaria: o.horasPorDiaria > 0 ? o.horasPorDiaria : 8,
      dias: new Set<string>(),
      pessoas: new Map(),
    });
  }

  // série diária (para o gráfico de acumulado) — um item por dia do mês
  const porDia = new Map<string, DiaConta>();
  for (let d = 1; d <= diasNoMes; d++) {
    const k = `${prefixo}-${String(d).padStart(2, "0")}`;
    porDia.set(k, { dia: k, diarias: 0, contratos: 0, compras: 0 });
  }
  const somaDia = (k: string, campo: "diarias" | "contratos" | "compras", v: number) => {
    const d = porDia.get(k);
    if (d) d[campo] += v;
  };

  // ---- Diárias (ponto) ----
  const fixos = new Map<string, { ponto: PontoEntrada; minDia: string }>();
  for (const p of inp.pontos) {
    const a = porObra.get(p.obraId);
    if (!a) continue;

    if (p.regime === "Fixo") {
      const chave = `${p.obraId}|${p.funcionarioId}`;
      const atual = fixos.get(chave);
      if (!atual) fixos.set(chave, { ponto: p, minDia: p.dia });
      else if (p.dia < atual.minDia) atual.minDia = p.dia;
      continue;
    }

    const t = turno(p.entrada, p.saida, descontaAlmoco);
    if (t.brutas <= 0) continue; // entrada = saída (batida sem horas): não é dia trabalhado

    const taxaDiaria = p.diariaPadrao ?? a.diariaPadrao;
    const valor = t.liquidas * (taxaDiaria / a.horasPorDiaria);

    a.dias.add(p.dia);
    let pe = a.pessoas.get(p.funcionarioId);
    if (!pe) {
      pe = {
        p: {
          funcionarioId: p.funcionarioId,
          nome: p.nome,
          cargo: p.cargo,
          ativo: p.ativo,
          diarias: 0,
          horasBrutas: 0,
          horasAlmoco: 0,
          horasLiquidas: 0,
          taxaDiaria,
          valor: 0,
        },
        dias: new Set<string>(),
      };
      a.pessoas.set(p.funcionarioId, pe);
    }
    pe.dias.add(p.dia);
    pe.p.horasBrutas += t.brutas;
    pe.p.horasAlmoco += t.almoco;
    pe.p.horasLiquidas += t.liquidas;
    pe.p.valor += valor;
    somaDia(p.dia, "diarias", valor);
  }

  // ---- Contratos: funcionário de valor fixo (conta no mês do 1º ponto dele na obra) ----
  for (const [chave, fx] of Array.from(fixos.entries())) {
    const a = porObra.get(fx.ponto.obraId);
    if (!a) continue;
    const primeiro = inp.primeiroPontoFixo[chave] ?? fx.minDia;
    if (!primeiro.startsWith(prefixo)) continue; // o valor fixo já foi contado num mês anterior
    a.obra.contratos.itens.push({
      data: primeiro,
      descricao: `${fx.ponto.nome} (valor fixo)`,
      categoria: "Fixo",
      pessoa: fx.ponto.nome,
      valor: fx.ponto.valorFixo,
      origem: "fixo",
    });
    somaDia(primeiro, "contratos", fx.ponto.valorFixo);
  }

  // ---- Custos avulsos (aba Custos da obra) ----
  for (const c of inp.custos) {
    const a = porObra.get(c.obraId);
    if (!a) continue;
    const realizado = c.valorRealizado;
    const valor = realizado ?? c.valorPrevisto;
    const item: ItemConta = {
      id: c.id,
      origem: "custo",
      data: c.data,
      descricao: c.descricao,
      categoria: c.tipo === "Indireto" ? `${c.categoria} (indireto)` : c.categoria,
      pessoa: c.pessoa?.trim() ? c.pessoa.trim() : null,
      valor,
      previsto: realizado == null,
    };
    if (c.categoria === "Terceiros") {
      a.obra.contratos.itens.push(item);
      somaDia(c.data, "contratos", valor);
    } else {
      a.obra.compras.itens.push(item);
      somaDia(c.data, "compras", valor);
    }
  }

  // ---- Desembolsos (notinhas pagas do bolso; aba Diárias da obra) ----
  for (const d of inp.desembolsos) {
    const a = porObra.get(d.obraId);
    if (!a) continue;
    const ehAdiantamento = d.categoria === "Adiantamento";
    a.obra.compras.itens.push({
      id: d.id,
      origem: "desembolso",
      local: d.local ?? null,
      data: d.data,
      descricao: d.item,
      categoria: d.categoria,
      pessoa: d.pessoa,
      valor: d.valor,
      abate: ehAdiantamento,
    });
    if (ehAdiantamento) a.obra.compras.adiantado += d.valor;
    else somaDia(d.data, "compras", d.valor);
  }

  // ---- Fecha cada obra ----
  const lista: ObraConta[] = [];
  const diasTodos = new Set<string>();
  for (const a of Array.from(porObra.values())) {
    const o = a.obra;

    const pessoas: PessoaDiaria[] = Array.from(a.pessoas.values())
      .map(({ p, dias }) => ({
        ...p,
        diarias: dias.size,
        horasBrutas: r2(p.horasBrutas),
        horasAlmoco: r2(p.horasAlmoco),
        horasLiquidas: r2(p.horasLiquidas),
        valor: r2(p.valor),
      }))
      .sort((x, y) => y.valor - x.valor || x.nome.localeCompare(y.nome, "pt-BR"));

    o.diarias = {
      dias: Array.from(a.dias).sort(),
      quantidade: pessoas.reduce((s, p) => s + p.diarias, 0),
      horasBrutas: r2(pessoas.reduce((s, p) => s + p.horasBrutas, 0)),
      horasAlmoco: r2(pessoas.reduce((s, p) => s + p.horasAlmoco, 0)),
      horasLiquidas: r2(pessoas.reduce((s, p) => s + p.horasLiquidas, 0)),
      valor: r2(pessoas.reduce((s, p) => s + p.valor, 0)),
      pessoas,
    };

    o.contratos.itens.sort((x, y) => x.data.localeCompare(y.data));
    o.compras.itens.sort((x, y) => x.data.localeCompare(y.data));
    o.contratos.valor = r2(o.contratos.itens.reduce((s, i) => s + i.valor, 0));
    o.compras.valor = r2(o.compras.itens.filter((i) => !i.abate).reduce((s, i) => s + i.valor, 0));
    o.compras.adiantado = r2(o.compras.adiantado);
    o.total = r2(o.diarias.valor + o.contratos.valor + o.compras.valor);

    if (o.diarias.quantidade > 0 || o.contratos.itens.length > 0 || o.compras.itens.length > 0) {
      lista.push(o);
      o.diarias.dias.forEach((d) => diasTodos.add(d));
    }
  }
  lista.sort((x, y) => y.total - x.total || x.nome.localeCompare(y.nome, "pt-BR"));

  const soma = (f: (o: ObraConta) => number) => lista.reduce((s, o) => s + f(o), 0);

  return {
    mes: prefixo,
    descontaAlmoco,
    obras: lista,
    totais: {
      diarias: r2(soma((o) => o.diarias.valor)),
      contratos: r2(soma((o) => o.contratos.valor)),
      compras: r2(soma((o) => o.compras.valor)),
      total: r2(soma((o) => o.total)),
      diasTrabalhados: diasTodos.size,
      quantidadeDiarias: soma((o) => o.diarias.quantidade),
      horasLiquidas: r2(soma((o) => o.diarias.horasLiquidas)),
      horasAlmoco: r2(soma((o) => o.diarias.horasAlmoco)),
      adiantado: r2(soma((o) => o.compras.adiantado)),
    },
    porDia: Array.from(porDia.values()).map((d) => ({
      dia: d.dia,
      diarias: r2(d.diarias),
      contratos: r2(d.contratos),
      compras: r2(d.compras),
    })),
  };
}
