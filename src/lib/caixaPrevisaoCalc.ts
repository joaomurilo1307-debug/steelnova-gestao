import type { CaixaPrevisao, ObraReceber, SnapshotCaixa } from "@/lib/caixaPrevisaoTipos";

// ---------------------------------------------------------------------------
// Cálculo PURO (sem banco) do relatório "Caixa e previsão".
//
//  - Caixa hoje = o lançamento financeiro mais recente com a descrição "Saldo em caixa"
//    (data até hoje). Atualizar o caixa = lançar um novo "Saldo em caixa"; os antigos ficam como histórico.
//  - A receber (por obra) = valor do contrato − medições lançadas, nunca negativo, ANTES do desconto da nota.
//  - Saldo = caixa hoje + a receber − contas do mês (aba Contas a pagar). É uma conta simples: o sistema não
//    sabe o que já foi pago, nem tem imposto, contadora e folha.
// Quem carrega os dados do banco é src/lib/caixaPrevisao.ts.
// ---------------------------------------------------------------------------

export const DESCRICAO_CAIXA = "Saldo em caixa";

export type LancamentoEntrada = {
  id: string;
  descricao: string;
  valor: number;
  data: string; // yyyy-mm-dd
  criadoEm: string; // ISO
};

export type ObraReceberEntrada = {
  id: string;
  nome: string;
  cliente: string;
  status: string;
  valorContrato: number;
  medido: number;
};

export type EntradaCaixa = {
  hoje: string; // yyyy-mm-dd
  lancamentos: LancamentoEntrada[]; // qualquer lançamento financeiro (filtra aqui o "Saldo em caixa")
  obras: ObraReceberEntrada[];
  contasDoMes: { total: number; diarias: number; contratos: number; compras: number };
};

const r2 = (n: number): number => Math.round((n + Number.EPSILON) * 100) / 100;

export function ehSaldoDeCaixa(descricao: string): boolean {
  return descricao.trim().toLowerCase() === DESCRICAO_CAIXA.toLowerCase();
}

export function calcularCaixaPrevisao(inp: EntradaCaixa): CaixaPrevisao {
  const snaps: SnapshotCaixa[] = inp.lancamentos
    .filter((l) => ehSaldoDeCaixa(l.descricao))
    .map((l) => ({ id: l.id, valor: r2(l.valor), data: l.data, registradoEm: l.criadoEm }))
    .sort((a, b) => b.data.localeCompare(a.data) || b.registradoEm.localeCompare(a.registradoEm));

  // um saldo com data no futuro (digitado errado) não pode virar o "caixa de hoje"
  const caixa = snaps.find((s) => s.data <= inp.hoje) ?? snaps[0] ?? null;

  const obras: ObraReceber[] = inp.obras
    .filter((o) => o.valorContrato > 0 || o.medido > 0)
    .map((o) => ({
      obraId: o.id,
      nome: o.nome.trim(),
      cliente: o.cliente,
      status: o.status,
      contrato: r2(o.valorContrato),
      medido: r2(o.medido),
      aReceber: r2(Math.max(0, o.valorContrato - o.medido)),
    }))
    .sort((a, b) => b.aReceber - a.aReceber || a.nome.localeCompare(b.nome, "pt-BR"));

  const soma = (f: (o: ObraReceber) => number) => r2(obras.reduce((s, o) => s + f(o), 0));
  const aReceber = soma((o) => o.aReceber);

  return {
    hoje: inp.hoje,
    mes: inp.hoje.slice(0, 7),
    caixa,
    historico: snaps.slice(0, 12),
    obras,
    contasDoMes: {
      total: r2(inp.contasDoMes.total),
      diarias: r2(inp.contasDoMes.diarias),
      contratos: r2(inp.contasDoMes.contratos),
      compras: r2(inp.contasDoMes.compras),
    },
    totais: {
      contrato: soma((o) => o.contrato),
      medido: soma((o) => o.medido),
      aReceber,
      saldo: caixa ? r2(caixa.valor + aReceber - inp.contasDoMes.total) : null,
    },
  };
}
