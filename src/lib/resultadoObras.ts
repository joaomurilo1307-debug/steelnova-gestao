import { prisma } from "@/lib/prisma";
import { calcularResultadoObras } from "@/lib/resultadoObrasCalc";
import type { ResultadoObras } from "@/lib/resultadoObrasTipos";

const iso = (d: Date): string => d.toISOString().slice(0, 10);

// Carrega do banco tudo o que o relatório "Custos e receita por obra" precisa e entrega para o cálculo puro.
// Só LEITURA: nada aqui altera dado. `periodo` = "yyyy-mm" (um mês) ou qualquer outra coisa/vazio = acumulado.
export async function carregarResultadoObras(periodo: string | null, descontaAlmoco: boolean): Promise<ResultadoObras> {
  const [obras, medicoes, pontos, custos, desembolsos] = await Promise.all([
    prisma.obra.findMany({ include: { parametrosOrcamento: true } }),
    prisma.medicao.findMany({ select: { obraId: true, data: true, valor: true } }),
    prisma.lancamentoPonto.findMany({ include: { funcionario: true } }),
    prisma.custoLancamento.findMany(),
    prisma.desembolso.findMany(),
  ]);

  return calcularResultadoObras({
    periodo: periodo ?? "tudo",
    descontaAlmoco,
    obras: obras.map((o) => ({
      id: o.id,
      nome: o.nome,
      cliente: o.cliente,
      status: o.status,
      valorContrato: Number(o.valorContrato),
      diariaPadrao: Number(o.parametrosOrcamento?.diariaPadrao ?? 150),
      horasPorDiaria: Number(o.parametrosOrcamento?.horasPorDiaria ?? 8),
      pagaEm: o.pagaEm ? iso(o.pagaEm) : null,
    })),
    medicoes: medicoes.map((m) => ({ obraId: m.obraId, data: iso(m.data), valor: Number(m.valor) })),
    pontos: pontos.map((p) => ({
      obraId: p.obraId,
      funcionarioId: p.funcionarioId,
      nome: p.funcionario.nome,
      cargo: p.funcionario.cargo,
      ativo: p.funcionario.active,
      regime: p.funcionario.regime,
      diariaPadrao: p.funcionario.diariaPadrao ? Number(p.funcionario.diariaPadrao) : null,
      valorFixo: Number(p.funcionario.valorFixo ?? 0),
      dia: iso(p.dia),
      entrada: p.entrada,
      saida: p.saida,
    })),
    custos: custos.map((c) => ({
      id: c.id,
      obraId: c.obraId,
      categoria: c.categoria,
      tipo: c.tipo,
      descricao: c.descricao,
      valorPrevisto: Number(c.valorPrevisto),
      valorRealizado: c.valorRealizado != null ? Number(c.valorRealizado) : null,
      data: iso(c.data),
    })),
    desembolsos: desembolsos.flatMap((d) =>
      d.data
        ? [{ id: d.id, local: d.local, obraId: d.obraId, pessoa: d.pessoa, item: d.item, categoria: d.categoria, valor: Number(d.valor), data: iso(d.data) }]
        : []
    ),
  });
}
