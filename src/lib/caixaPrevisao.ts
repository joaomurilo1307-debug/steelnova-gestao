import { prisma } from "@/lib/prisma";
import { calcularCaixaPrevisao } from "@/lib/caixaPrevisaoCalc";
import { calcularContasAPagar } from "@/lib/contasAPagar";
import { hojeSP } from "@/lib/datas";
import type { CaixaPrevisao } from "@/lib/caixaPrevisaoTipos";

// Carrega do banco o que os relatórios "Caixa e previsão" e "Controle de caixa" precisam e entrega para o cálculo puro.
// Só LEITURA: nada aqui altera dado. `mesMovimentos` (yyyy-mm) escolhe o mês da lista de entradas e saídas.
export async function carregarCaixaPrevisao(mesMovimentos?: string | null): Promise<CaixaPrevisao> {
  const hoje = hojeSP();
  const ano = Number(hoje.slice(0, 4));
  const mes = Number(hoje.slice(5, 7));

  const [lancamentos, obras, medidos, contas] = await Promise.all([
    prisma.lancamentoFinanceiro.findMany({
      where: { OR: [{ descricao: { contains: "saldo em caixa", mode: "insensitive" } }, { tipo: { in: ["ENTRADA", "SAIDA"] } }] },
    }),
    prisma.obra.findMany({ select: { id: true, nome: true, cliente: true, status: true, valorContrato: true, pagaEm: true } }),
    prisma.medicao.groupBy({ by: ["obraId"], _sum: { valor: true } }),
    calcularContasAPagar(ano, mes, true),
  ]);

  const medidoPorObra = new Map<string, number>(medidos.map((m): [string, number] => [m.obraId, Number(m._sum.valor ?? 0)]));

  return calcularCaixaPrevisao({
    hoje,
    mesMovimentos: mesMovimentos ?? undefined,
    lancamentos: lancamentos.map((l) => ({
      id: l.id,
      descricao: l.descricao,
      valor: Number(l.valor),
      data: l.data.toISOString().slice(0, 10),
      criadoEm: l.createdAt.toISOString(),
      tipo: l.tipo,
      pessoa: l.pessoa,
      obraId: l.obraId,
      medicaoId: l.medicaoId,
      encerrouObra: l.encerrouObra,
    })),
    obras: obras.map((o) => ({
      id: o.id,
      nome: o.nome,
      cliente: o.cliente,
      status: o.status,
      valorContrato: Number(o.valorContrato),
      medido: medidoPorObra.get(o.id) ?? 0,
      pagaEm: o.pagaEm ? o.pagaEm.toISOString().slice(0, 10) : null,
    })),
    contasDoMes: {
      total: contas.totais.total,
      diarias: contas.totais.diarias,
      contratos: contas.totais.contratos,
      compras: contas.totais.compras,
    },
  });
}
