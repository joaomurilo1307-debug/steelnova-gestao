import { agregar, r2 } from "./contasAPagarCalc";
import type { CustoEntrada, DesembolsoEntrada, ObraEntrada, PontoEntrada } from "./contasAPagarCalc";
import type { ObraResultado, ResultadoObras } from "@/lib/resultadoObrasTipos";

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

type Acum = { diarias: number; contratos: number; compras: number; diariasQtd: number };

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
      const a = custoDaObra.get(o.obraId) ?? { diarias: 0, contratos: 0, compras: 0, diariasQtd: 0 };
      a.diarias += o.diarias.valor;
      a.contratos += o.contratos.valor;
      a.compras += o.compras.valor;
      a.diariasQtd += o.diarias.quantidade;
      custoDaObra.set(o.obraId, a);
    }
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
