// Tipos compartilhados entre a API /api/resultado-obras e a aba Relatórios > Custos e receita por obra.
// Só tipos (nada de Prisma aqui) para poderem ser importados por componentes de tela.

export type CustosObra = {
  diarias: number;
  contratos: number; // terceiros e funcionários de valor fixo
  compras: number; // compras e notas
  total: number;
};

export type ObraResultado = {
  obraId: string;
  nome: string;
  cliente: string;
  status: string;
  pagaEm: string | null; // yyyy-mm-dd — obra encerrada (marcada como paga)
  contrato: number; // valor do contrato hoje
  receita: number; // recebido no período: medições lançadas (+ o que faltava do contrato, se a obra foi encerrada)
  aReceber: number; // HOJE: contrato − medido (zero se a obra foi encerrada)
  custos: CustosObra; // do período
  diariasQtd: number; // diárias (pessoa-dia) do período
  resultado: number; // receita − custos
  margem: number | null; // resultado ÷ receita (null se não houve receita)
  seReceberTudo: number | null; // só no acumulado e só se ainda há a receber: receita + a receber − custos
};

export type ResultadoObras = {
  periodo: string; // "tudo" (acumulado de tudo o que está lançado) ou "yyyy-mm"
  descontaAlmoco: boolean;
  obras: ObraResultado[]; // só obras com receita, custo ou (no acumulado) contrato / a receber
  totais: {
    contrato: number;
    receita: number;
    aReceber: number;
    custos: CustosObra;
    resultado: number;
    margem: number | null;
    seReceberTudo: number | null;
  };
};
