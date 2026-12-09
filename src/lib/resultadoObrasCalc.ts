import { agregar, r2, turno } from "./contasAPagarCalc";
import type { CustoEntrada, DesembolsoEntrada, ObraEntrada, PontoEntrada } from "./contasAPagarCalc";
import type { ItemConta, PessoaDiaria } from "@/lib/contasAPagarTipos";
import type { CategoriaCompra, CustosDoMes, LinhaPonto, ObraResultado, ResultadoObras } from "@/lib/resultadoObrasTipos";

// ---------------------------------------------------------------------------
// Cálculo PURO (sem banco) do relatório "Custos e receita por obra".
//
//  - CUSTOS: exatamente os da aba Contas a pagar (diárias com almoço descontado, contratos, compras e notas): este arquivo
//    chama o MESMO `agregar`, mês a mês, e soma. Por isso os números das duas abas batem.
//    Ficam de fora (como lá): materiais do estoque, custos indiretos, depreciação e despesas da empresa (Finanças > Resultado por obra).
//  - RECEITA = o que já foi recebido: medições lançadas na obra com data dentro do período. Obra ENCERRADA (marcada como paga)
//    conta o contrato inteiro: o que faltar das medições entra no mês em que ela foi encerrada.
//  - A RECEBER = contrato − medido, HOJE (independe do período); zero se a obra foi encerrada.
//  - RESULTADO = receita − custos. MARGEM = resultado ÷ receita.
//  - Período: "yyyy-mm" (um mês) ou "tudo" (acumulado de tudo o que está lançado).
//  - DETALHE dos custos de cada obra (o "cálculo"): diárias por pessoa e dia a dia (horas no ponto − almoço = horas pagas, × diária ÷ 8),
//    contratos e compras item a item (compras também por categoria) e, no total, mês a mês. Tudo sai do mesmo `agregar`, então
//    a soma do detalhe é o custo da obra e a soma dos meses é o custo do período.
// Quem carrega os dados do banco é src/lib/resultadoObras.ts.
// ---------------------------------------------------------------------------

export type ObraResultadoEntrada = ObraEntrada & { pagaEm?: string | null };

export type MedicaoEntrada = { obraId: string; data: string; valor: number }; // data: yyyy-mm-dd

export type EntradaResultadoObras = {
  periodo: string; // "tudo" ou "yyyy-mm"
  descontaAlmoco: boolean;
  obras: ObraResultadoEntrada[];
  medicoes: MedicaoEntrada[]; // de qualquer data
  pontos: PontoEntrada[]; // de qualquer mês
  custos: CustoEntrada[]; // de qualquer mês
  desembolsos: DesembolsoEntrada[]; // de qualquer mês, só com data
};

const MES_VALIDO = /^\d{4}-(0[1-9]|1[0-2])$/;

type Acum = {
  diarias: number;
  contratos: number;
  compras: number;
  diariasQtd: number;
  dias: Set<string>;
  pessoas: Map<string, PessoaDiaria>; // por funcionário, somando os meses
  contratosItens: ItemConta[];
  comprasItens: ItemConta[];
  adiantado: number;
};

function novoAcum(): Acum {
  return {
    diarias: 0,
    contratos: 0,
    compras: 0,
    diariasQtd: 0,
    dias: new Set<string>(),
    pessoas: new Map<string, PessoaDiaria>(),
    contratosItens: [],
    comprasItens: [],
    adiantado: 0,
  };
}

const porData = (x: ItemConta, y: ItemConta): number => x.data.localeCompare(y.data) || x.descricao.localeCompare(y.descricao, "pt-BR");

export function calcularResultadoObras(inp: EntradaResultadoObras): ResultadoObras {
  const periodo = MES_VALIDO.test(inp.periodo) ? inp.periodo : "tudo";
  const noPeriodo = (dia: string): boolean => periodo === "tudo" || dia.startsWith(periodo);

  // dia do PRIMEIRO ponto de cada funcionário de valor fixo em cada obra, de qualquer mês (o valor fixo entra nesse mês)
  const primeiroPontoFixo: Record<string, string> = {};
  for (const p of inp.pontos) {
    if (p.regime !== "Fixo") continue;
    const k = `${p.obraId}|${p.funcionarioId}`;
    if (primeiroPontoFixo[k] === undefined || p.dia < primeiroPontoFixo[k]) primeiroPontoFixo[k] = p.dia;
  }

  // ---- custos: separa por mês (só os do período) e roda o `agregar` de Contas a pagar em cada mês ----
  const meses = new Map<string, { pontos: PontoEntrada[]; custos: CustoEntrada[]; desembolsos: DesembolsoEntrada[] }>();
  const mesDe = (mes: string) => {
    let m = meses.get(mes);
    if (!m) {
      m = { pontos: [], custos: [], desembolsos: [] };
      meses.set(mes, m);
    }
    return m;
  };
  for (const p of inp.pontos) if (noPeriodo(p.dia)) mesDe(p.dia.slice(0, 7)).pontos.push(p);
  for (const c of inp.custos) if (noPeriodo(c.data)) mesDe(c.data.slice(0, 7)).custos.push(c);
  for (const d of inp.desembolsos) if (noPeriodo(d.data)) mesDe(d.data.slice(0, 7)).desembolsos.push(d);

  const custoDaObra = new Map<string, Acum>();
  const porMes: CustosDoMes[] = [];
  for (const [chave, dados] of Array.from(meses.entries())) {
    const [ano, mes] = chave.split("-").map(Number);
    const r = agregar({
      ano,
      mes,
      descontaAlmoco: inp.descontaAlmoco,
      obras: inp.obras,
      pontos: dados.pontos,
      custos: dados.custos,
      desembolsos: dados.desembolsos,
      primeiroPontoFixo,
    });
    for (const o of r.obras) {
      const a = custoDaObra.get(o.obraId) ?? novoAcum();
      a.diarias += o.diarias.valor;
      a.contratos += o.contratos.valor;
      a.compras += o.compras.valor;
      a.diariasQtd += o.diarias.quantidade;
      o.diarias.dias.forEach((d) => a.dias.add(d));
      for (const p of o.diarias.pessoas) {
        const x = a.pessoas.get(p.funcionarioId);
        if (!x) {
          a.pessoas.set(p.funcionarioId, { ...p });
        } else {
          x.diarias += p.diarias; // pessoa-dia: os dias de meses diferentes são diferentes
          x.horasBrutas += p.horasBrutas;
          x.horasAlmoco += p.horasAlmoco;
          x.horasLiquidas += p.horasLiquidas;
          x.valor += p.valor;
        }
      }
      a.contratosItens.push(...o.contratos.itens);
      a.comprasItens.push(...o.compras.itens);
      a.adiantado += o.compras.adiantado;
      custoDaObra.set(o.obraId, a);
    }
    // o total do mês é o MESMO número da aba Contas a pagar daquele mês
    if (r.totais.total > 0) {
      porMes.push({
        mes: chave,
        diarias: r.totais.diarias,
        contratos: r.totais.contratos,
        compras: r.totais.compras,
        total: r.totais.total,
        diasTrabalhados: r.totais.diasTrabalhados,
        quantidadeDiarias: r.totais.quantidadeDiarias,
      });
    }
  }
  porMes.sort((a, b) => a.mes.localeCompare(b.mes));

  // ---- dia a dia: cada batida de ponto de quem recebe por diária, com a conta feita (mesma regra do `agregar`) ----
  const obraPorId = new Map<string, ObraResultadoEntrada>();
  for (const o of inp.obras) obraPorId.set(o.id, o);
  const linhasDaObra = new Map<string, LinhaPonto[]>();
  for (const p of inp.pontos) {
    if (p.regime === "Fixo" || !noPeriodo(p.dia)) continue; // valor fixo entra em Contratos, não em diárias
    const ob = obraPorId.get(p.obraId);
    if (!ob) continue;
    const t = turno(p.entrada, p.saida, inp.descontaAlmoco);
    if (t.brutas <= 0) continue; // entrada = saída: não é dia trabalhado
    const taxa = p.diariaPadrao ?? ob.diariaPadrao;
    const horasPorDiaria = ob.horasPorDiaria > 0 ? ob.horasPorDiaria : 8;
    const linhas = linhasDaObra.get(p.obraId) ?? [];
    linhas.push({
      dia: p.dia,
      funcionarioId: p.funcionarioId,
      nome: p.nome,
      entrada: p.entrada,
      saida: p.saida,
      horasBrutas: r2(t.brutas),
      horasAlmoco: t.almoco,
      horasLiquidas: r2(t.liquidas),
      taxaDiaria: taxa,
      valor: r2(t.liquidas * (taxa / horasPorDiaria)),
    });
    linhasDaObra.set(p.obraId, linhas);
  }

  // ---- receita: medições ----
  const medidoTotal = new Map<string, number>();
  const recebidoNoPeriodo = new Map<string, number>();
  for (const m of inp.medicoes) {
    medidoTotal.set(m.obraId, (medidoTotal.get(m.obraId) ?? 0) + m.valor);
    if (noPeriodo(m.data)) recebidoNoPeriodo.set(m.obraId, (recebidoNoPeriodo.get(m.obraId) ?? 0) + m.valor);
  }

  // ---- uma linha por obra ----
  const lista: ObraResultado[] = [];
  for (const o of inp.obras) {
    const paga = o.pagaEm ?? null;
    const medido = medidoTotal.get(o.id) ?? 0;
    const restoDoContrato = paga ? Math.max(0, o.valorContrato - medido) : 0;
    const receita = r2((recebidoNoPeriodo.get(o.id) ?? 0) + (paga && noPeriodo(paga) ? restoDoContrato : 0));
    const aReceber = paga ? 0 : r2(Math.max(0, o.valorContrato - medido));

    const c = custoDaObra.get(o.id);
    const diarias = r2(c?.diarias ?? 0);
    const contratos = r2(c?.contratos ?? 0);
    const compras = r2(c?.compras ?? 0);
    const total = r2(diarias + contratos + compras);

    const aparece = receita > 0 || total > 0 || (periodo === "tudo" && (o.valorContrato > 0 || aReceber > 0));
    if (!aparece) continue;

    // o cálculo por trás dos custos desta obra
    const pessoas: PessoaDiaria[] = c
      ? Array.from(c.pessoas.values())
          .map((p) => ({ ...p, horasBrutas: r2(p.horasBrutas), horasAlmoco: r2(p.horasAlmoco), horasLiquidas: r2(p.horasLiquidas), valor: r2(p.valor) }))
          .sort((x, y) => y.valor - x.valor || x.nome.localeCompare(y.nome, "pt-BR"))
      : [];
    const linhas = (linhasDaObra.get(o.id) ?? []).slice().sort((x, y) => x.dia.localeCompare(y.dia) || x.nome.localeCompare(y.nome, "pt-BR") || x.entrada.localeCompare(y.entrada));
    const contratosItens = c ? c.contratosItens.slice().sort(porData) : [];
    const comprasItens = c ? c.comprasItens.slice().sort(porData) : [];
    const porCategoria = new Map<string, CategoriaCompra>();
    for (const it of comprasItens) {
      if (it.abate) continue; // adiantamento já foi pago: não é custo da obra
      const k = porCategoria.get(it.categoria) ?? { categoria: it.categoria, qtd: 0, valor: 0 };
      k.qtd += 1;
      k.valor += it.valor;
      porCategoria.set(it.categoria, k);
    }
    const categorias = Array.from(porCategoria.values())
      .map((k) => ({ ...k, valor: r2(k.valor) }))
      .sort((x, y) => y.valor - x.valor || x.categoria.localeCompare(y.categoria, "pt-BR"));
    const diasDaObra: string[] = c ? Array.from(c.dias.values()).sort() : [];

    const resultado = r2(receita - total);
    lista.push({
      obraId: o.id,
      nome: o.nome.trim(),
      cliente: o.cliente,
      status: o.status,
      pagaEm: paga,
      contrato: r2(o.valorContrato),
      receita,
      aReceber,
      custos: { diarias, contratos, compras, total },
      diariasQtd: c?.diariasQtd ?? 0,
      detalhe: {
        diarias: {
          dias: diasDaObra,
          pessoas,
          linhas,
          horasBrutas: r2(pessoas.reduce((s, p) => s + p.horasBrutas, 0)),
          horasAlmoco: r2(pessoas.reduce((s, p) => s + p.horasAlmoco, 0)),
          horasLiquidas: r2(pessoas.reduce((s, p) => s + p.horasLiquidas, 0)),
        },
        contratos: contratosItens,
        compras: comprasItens,
        categorias,
        adiantado: r2(c?.adiantado ?? 0),
      },
      resultado,
      margem: receita > 0 ? resultado / receita : null,
      seReceberTudo: periodo === "tudo" && aReceber > 0 ? r2(receita + aReceber - total) : null,
    });
  }

  // quem movimentou mais dinheiro (receita ou custo) primeiro
  const movimento = (o: ObraResultado): number => Math.max(o.receita, o.custos.total);
  lista.sort((a, b) => movimento(b) - movimento(a) || a.nome.localeCompare(b.nome, "pt-BR"));

  const soma = (f: (o: ObraResultado) => number): number => r2(lista.reduce((s, o) => s + f(o), 0));
  const receitaT = soma((o) => o.receita);
  const custosT = {
    diarias: soma((o) => o.custos.diarias),
    contratos: soma((o) => o.custos.contratos),
    compras: soma((o) => o.custos.compras),
    total: soma((o) => o.custos.total),
  };
  const resultadoT = r2(receitaT - custosT.total);
  const aReceberT = soma((o) => o.aReceber);

  return {
    periodo,
    descontaAlmoco: inp.descontaAlmoco,
    obras: lista,
    porMes,
    totais: {
      contrato: soma((o) => o.contrato),
      receita: receitaT,
      aReceber: aReceberT,
      custos: custosT,
      resultado: resultadoT,
      margem: receitaT > 0 ? resultadoT / receitaT : null,
      seReceberTudo: periodo === "tudo" && aReceberT > 0 ? r2(resultadoT + aReceberT) : null,
    },
  };
}
