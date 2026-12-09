// Tipos compartilhados entre a API /api/resultado-obras e a aba Relatórios > Custos e receita por obra.
// Só tipos (nada de Prisma aqui) para poderem ser importados por componentes de tela.

import type { ItemConta, PessoaDiaria } from "@/lib/contasAPagarTipos";

export type CustosObra = {
  diarias: number;
  contratos: number; // terceiros e funcionários de valor fixo
  compras: number; // compras e notas
  total: number;
};

// Uma batida de ponto (pessoa × dia) com a conta feita: horas no ponto − almoço = horas pagas; valor = horas pagas × diária ÷ horas por diária.
export type LinhaPonto = {
  dia: string; // yyyy-mm-dd
  funcionarioId: string;
  nome: string;
  entrada: string; // HH:MM
  saida: string; // HH:MM
  horasBrutas: number;
  horasAlmoco: number;
  horasLiquidas: number; // horas pagas
  taxaDiaria: number; // R$ por diária de 8 h
  valor: number; // do dia, arredondado em centavos (o total da pessoa é somado antes de arredondar)
};

export type CategoriaCompra = { categoria: string; qtd: number; valor: number };

// A composição dos custos de uma obra no período — as mesmas contas da aba Contas a pagar, somadas mês a mês.
export type DetalheCustos = {
  diarias: {
    dias: string[]; // dias distintos com ponto no período (yyyy-mm-dd)
    pessoas: PessoaDiaria[]; // por pessoa, somando os meses do período
    linhas: LinhaPonto[]; // dia a dia, em ordem de data
    horasBrutas: number;
    horasAlmoco: number;
    horasLiquidas: number;
  };
  contratos: ItemConta[]; // terceiros e valor fixo, em ordem de data
  compras: ItemConta[]; // notas, desembolsos e custos avulsos, em ordem de data (o adiantamento vem marcado `abate`: não soma)
  categorias: CategoriaCompra[]; // as compras que somam, por categoria (maior valor primeiro; sem adiantamento)
  adiantado: number; // adiantamentos a funcionários no período — já pagos, NÃO somam nos custos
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
  detalhe: DetalheCustos; // como os custos acima foram calculados
  resultado: number; // receita − custos
  margem: number | null; // resultado ÷ receita (null se não houve receita)
  seReceberTudo: number | null; // só no acumulado e só se ainda há a receber: receita + a receber − custos
};

// Custos de todas as obras num mês (mesmo número da aba Contas a pagar daquele mês).
export type CustosDoMes = {
  mes: string; // yyyy-mm
  diarias: number;
  contratos: number;
  compras: number;
  total: number;
  diasTrabalhados: number; // dias distintos, em qualquer obra
  quantidadeDiarias: number; // pessoa-dia
};

export type ResultadoObras = {
  periodo: string; // "tudo" (acumulado de tudo o que está lançado) ou "yyyy-mm"
  descontaAlmoco: boolean;
  obras: ObraResultado[]; // só obras com receita, custo ou (no acumulado) contrato / a receber
  porMes: CustosDoMes[]; // mês a mês (só meses com custo), em ordem de data; a soma é o custo total do período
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
