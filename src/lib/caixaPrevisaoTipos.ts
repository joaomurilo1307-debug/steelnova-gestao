// Tipos compartilhados entre a API /api/caixa-previsao e as abas Relatórios > Caixa e previsão e Controle de caixa.
// Só tipos (nada de Prisma aqui) para poderem ser importados por componentes de tela.

export type SnapshotCaixa = {
  id: string;
  valor: number;
  data: string; // yyyy-mm-dd — dia a que o saldo se refere
  registradoEm: string; // ISO — quando foi lançado no sistema
};

export type ObraReceber = {
  obraId: string;
  nome: string;
  cliente: string;
  status: string;
  contrato: number;
  medido: number;
  aReceber: number; // contrato − medido (nunca negativo)
  pagaEm: string | null; // yyyy-mm-dd — obra encerrada (marcada como paga): sai do "A receber"
};

// Uma entrada ou saída do controle de caixa (não inclui os "Saldo em caixa", que são a conferência com o banco).
export type MovimentoCaixa = {
  id: string;
  tipo: "ENTRADA" | "SAIDA";
  descricao: string;
  pessoa: string | null;
  valor: number;
  data: string; // yyyy-mm-dd
  registradoEm: string; // ISO
  obraId: string | null;
  obraNome: string | null;
  recebimento: boolean; // veio de "Receber/Encerrar" de uma obra (tem medição ligada)
  encerrouObra: boolean;
  contaNoCaixa: boolean; // entra no "Caixa hoje" (data de hoje para trás até o último saldo conferido, lançada depois dele)
};

export type CaixaPrevisao = {
  hoje: string; // yyyy-mm-dd (dia de Brasília)
  mes: string; // yyyy-mm — mês das "contas do mês"
  caixa: SnapshotCaixa | null; // último saldo conferido (com data até hoje)
  caixaAtual: number | null; // saldo conferido + entradas − saídas lançadas depois dele (null se nunca houve saldo)
  desdeSaldo: { entradas: number; saidas: number };
  historico: SnapshotCaixa[]; // do mais novo para o mais antigo (até 12)
  obras: ObraReceber[]; // a receber: só obras com contrato ou medição lançados e ainda NÃO encerradas
  obrasPagas: ObraReceber[]; // encerradas (pagas), da mais recente para a mais antiga
  mesMovimentos: string; // yyyy-mm dos movimentos listados
  movimentos: MovimentoCaixa[]; // do mês pedido, do mais novo para o mais antigo
  resumoMes: { entradas: number; saidas: number; resultado: number };
  contasDoMes: { total: number; diarias: number; contratos: number; compras: number };
  totais: { contrato: number; medido: number; aReceber: number; saldo: number | null };
};
