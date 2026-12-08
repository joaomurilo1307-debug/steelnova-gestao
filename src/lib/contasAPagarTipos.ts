// Tipos compartilhados entre a API /api/contas-a-pagar e a aba Relatórios > Contas a pagar.
// Só tipos (nada de Prisma aqui) para poderem ser importados por componentes de tela.

export type PessoaDiaria = {
  funcionarioId: string;
  nome: string;
  cargo: string | null;
  ativo: boolean;
  diarias: number; // dias trabalhados pela pessoa na obra no mês (pessoa-dia)
  horasBrutas: number;
  horasAlmoco: number; // horas descontadas de almoço (regra do turno que cobre 12h–13h)
  horasLiquidas: number;
  taxaDiaria: number; // R$ por diária de 8 h (a da pessoa, ou a padrão da obra)
  valor: number;
};

export type ItemConta = {
  data: string; // yyyy-mm-dd
  descricao: string;
  categoria: string;
  pessoa: string | null;
  valor: number;
  previsto?: boolean; // lançado só como previsto (sem valor realizado)
  abate?: boolean; // adiantamento: já foi pago ao funcionário — não entra no total
  id?: string; // id do registro de origem (desembolso ou custo da obra)
  origem?: "desembolso" | "custo" | "fixo";
  local?: string | null; // onde foi comprado (só desembolso)
};

export type ObraConta = {
  obraId: string;
  nome: string;
  cliente: string;
  status: string;
  valorContrato: number;
  diarias: {
    dias: string[]; // dias distintos com ponto (yyyy-mm-dd)
    quantidade: number; // diárias = pessoa-dia
    horasBrutas: number;
    horasAlmoco: number;
    horasLiquidas: number;
    valor: number; // total acumulado de diárias no mês
    pessoas: PessoaDiaria[];
  };
  contratos: { valor: number; itens: ItemConta[] }; // terceiros + funcionários de valor fixo
  compras: { valor: number; itens: ItemConta[]; adiantado: number }; // notas, desembolsos e custos avulsos
  total: number;
};

export type DiaConta = { dia: string; diarias: number; contratos: number; compras: number };

export type ContasAPagar = {
  mes: string; // yyyy-mm
  descontaAlmoco: boolean;
  obras: ObraConta[];
  totais: {
    diarias: number;
    contratos: number;
    compras: number;
    total: number;
    diasTrabalhados: number; // dias distintos, em qualquer obra
    quantidadeDiarias: number;
    horasLiquidas: number;
    horasAlmoco: number;
    adiantado: number;
  };
  porDia: DiaConta[]; // um item por dia do mês (para o gráfico de acumulado)
};
