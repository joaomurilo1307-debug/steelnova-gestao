// Tipos compartilhados entre a API /api/caixa-previsao e a aba Relatórios > Caixa e previsão.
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
};

export type CaixaPrevisao = {
  hoje: string; // yyyy-mm-dd (dia de Brasília)
  mes: string; // yyyy-mm — mês das "contas do mês"
  caixa: SnapshotCaixa | null; // saldo mais recente (com data até hoje)
  historico: SnapshotCaixa[]; // do mais novo para o mais antigo (até 12)
  obras: ObraReceber[]; // só obras com contrato ou medição lançados
  contasDoMes: { total: number; diarias: number; contratos: number; compras: number };
  totais: { contrato: number; medido: number; aReceber: number; saldo: number | null };
};
