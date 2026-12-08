import type { CaixaPrevisao, MovimentoCaixa, ObraReceber, SnapshotCaixa } from "@/lib/caixaPrevisaoTipos";

// ---------------------------------------------------------------------------
// Cálculo PURO (sem banco) dos relatórios "Caixa e previsão" e "Controle de caixa".
//
//  - Saldo conferido = o lançamento financeiro mais recente com a descrição "Saldo em caixa" (data até hoje).
//    Atualizar o caixa = lançar um novo "Saldo em caixa"; os antigos ficam como histórico (nada é apagado).
//  - Caixa hoje = saldo conferido + entradas − saídas do controle de caixa. Só entra um movimento que:
//      (a) tem data até hoje, (b) tem data igual ou depois da data do saldo conferido e (c) foi lançado DEPOIS dele.
//    Assim, o que aconteceu antes de o saldo ser conferido (e já está nele) não é contado duas vezes.
//  - A receber (por obra) = valor do contrato − medições lançadas, nunca negativo, ANTES do desconto da nota.
//    Obra encerrada (marcada como paga) sai do "A receber" e aparece em "Obras pagas".
//  - Saldo possível = caixa hoje + a receber − contas do mês (aba Contas a pagar). É uma conta simples: o sistema
//    não sabe o que já foi pago, nem tem imposto, contadora e folha.
// Quem carrega os dados do banco é src/lib/caixaPrevisao.ts.
// ---------------------------------------------------------------------------

export const DESCRICAO_CAIXA = "Saldo em caixa";

export type LancamentoEntrada = {
  id: string;
  descricao: string;
  valor: number;
  data: string; // yyyy-mm-dd
  criadoEm: string; // ISO
  tipo?: string; // "ENTRADA" | "SAIDA" para o controle de caixa; os saldos e os lançamentos antigos de Finanças > Caixa têm outros tipos
  pessoa?: string | null;
  obraId?: string | null;
  medicaoId?: string | null;
  encerrouObra?: boolean;
};

export type ObraReceberEntrada = {
  id: string;
  nome: string;
  cliente: string;
  status: string;
  valorContrato: number;
  medido: number;
  pagaEm?: string | null; // yyyy-mm-dd
};

export type EntradaCaixa = {
  hoje: string; // yyyy-mm-dd
  mesMovimentos?: string; // yyyy-mm dos movimentos listados; padrão: o mês de hoje
  lancamentos: LancamentoEntrada[]; // qualquer lançamento financeiro (filtra aqui o "Saldo em caixa" e as entradas/saídas)
  obras: ObraReceberEntrada[];
  contasDoMes: { total: number; diarias: number; contratos: number; compras: number };
};

const r2 = (n: number): number => Math.round((n + Number.EPSILON) * 100) / 100;

export function ehSaldoDeCaixa(descricao: string): boolean {
  return descricao.trim().toLowerCase() === DESCRICAO_CAIXA.toLowerCase();
}

export function calcularCaixaPrevisao(inp: EntradaCaixa): CaixaPrevisao {
  // ---- saldo conferido (a conferência com o banco) ----
  const snaps: SnapshotCaixa[] = inp.lancamentos
    .filter((l) => ehSaldoDeCaixa(l.descricao))
    .map((l) => ({ id: l.id, valor: r2(l.valor), data: l.data, registradoEm: l.criadoEm }))
    .sort((a, b) => b.data.localeCompare(a.data) || b.registradoEm.localeCompare(a.registradoEm));

  // um saldo com data no futuro (digitado errado) não pode virar o "caixa de hoje"
  const caixa = snaps.find((s) => s.data <= inp.hoje) ?? snaps[0] ?? null;

  // ---- entradas e saídas do controle de caixa ----
  const tipoDe = (l: LancamentoEntrada): "ENTRADA" | "SAIDA" | null => {
    const t = (l.tipo ?? "").toUpperCase();
    return t === "ENTRADA" || t === "SAIDA" ? t : null;
  };
  const movs = inp.lancamentos.filter((l) => !ehSaldoDeCaixa(l.descricao) && tipoDe(l) !== null);

  const contaNoCaixa = (l: LancamentoEntrada): boolean =>
    l.data <= inp.hoje && (!caixa || (l.data >= caixa.data && l.criadoEm > caixa.registradoEm));

  const entradasDesde = r2(movs.filter((l) => tipoDe(l) === "ENTRADA" && contaNoCaixa(l)).reduce((s, l) => s + l.valor, 0));
  const saidasDesde = r2(movs.filter((l) => tipoDe(l) === "SAIDA" && contaNoCaixa(l)).reduce((s, l) => s + l.valor, 0));
  const caixaAtual = caixa ? r2(caixa.valor + entradasDesde - saidasDesde) : null;

  const mesMov = /^\d{4}-\d{2}$/.test(inp.mesMovimentos ?? "") ? (inp.mesMovimentos as string) : inp.hoje.slice(0, 7);
  const nomeDaObra = new Map<string, string>(inp.obras.map((o): [string, string] => [o.id, o.nome.trim()]));
  const movimentos: MovimentoCaixa[] = movs
    .filter((l) => l.data.startsWith(mesMov))
    .sort((a, b) => b.data.localeCompare(a.data) || b.criadoEm.localeCompare(a.criadoEm))
    .map((l) => ({
      id: l.id,
      tipo: tipoDe(l) as "ENTRADA" | "SAIDA",
      descricao: l.descricao,
      pessoa: l.pessoa ?? null,
      valor: r2(l.valor),
      data: l.data,
      registradoEm: l.criadoEm,
      obraId: l.obraId ?? null,
      obraNome: l.obraId ? nomeDaObra.get(l.obraId) ?? null : null,
      recebimento: !!l.medicaoId,
      encerrouObra: !!l.encerrouObra,
      contaNoCaixa: contaNoCaixa(l),
    }));
  const entradasMes = r2(movimentos.filter((m) => m.tipo === "ENTRADA").reduce((s, m) => s + m.valor, 0));
  const saidasMes = r2(movimentos.filter((m) => m.tipo === "SAIDA").reduce((s, m) => s + m.valor, 0));

  // ---- a receber por obra ----
  const base: ObraReceber[] = inp.obras
    .filter((o) => o.valorContrato > 0 || o.medido > 0)
    .map((o) => ({
      obraId: o.id,
      nome: o.nome.trim(),
      cliente: o.cliente,
      status: o.status,
      contrato: r2(o.valorContrato),
      medido: r2(o.medido),
      aReceber: r2(Math.max(0, o.valorContrato - o.medido)),
      pagaEm: o.pagaEm ?? null,
    }));
  const obras = base
    .filter((o) => !o.pagaEm)
    .sort((a, b) => b.aReceber - a.aReceber || a.nome.localeCompare(b.nome, "pt-BR"));
  const obrasPagas = base
    .filter((o) => !!o.pagaEm)
    .sort((a, b) => (b.pagaEm as string).localeCompare(a.pagaEm as string) || a.nome.localeCompare(b.nome, "pt-BR"));

  const soma = (f: (o: ObraReceber) => number) => r2(obras.reduce((s, o) => s + f(o), 0));
  const aReceber = soma((o) => o.aReceber);

  return {
    hoje: inp.hoje,
    mes: inp.hoje.slice(0, 7),
    caixa,
    caixaAtual,
    desdeSaldo: { entradas: entradasDesde, saidas: saidasDesde },
    historico: snaps.slice(0, 12),
    obras,
    obrasPagas,
    mesMovimentos: mesMov,
    movimentos,
    resumoMes: { entradas: entradasMes, saidas: saidasMes, resultado: r2(entradasMes - saidasMes) },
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
      saldo: caixaAtual !== null ? r2(caixaAtual + aReceber - inp.contasDoMes.total) : null,
    },
  };
}
