import { prisma } from "@/lib/prisma";
import { agregar } from "@/lib/contasAPagarCalc";
import type { ContasAPagar } from "@/lib/contasAPagarTipos";

// "yyyy-mm" → { ano, mes }; se vier vazio/inválido, usa o mês atual.
export function parseMes(valor: string | null): { ano: number; mes: number } {
  const m = /^(\d{4})-(\d{2})$/.exec(valor ?? "");
  if (m) {
    const ano = Number(m[1]);
    const mes = Number(m[2]);
    if (mes >= 1 && mes <= 12) return { ano, mes };
  }
  const hoje = new Date();
  return { ano: hoje.getFullYear(), mes: hoje.getMonth() + 1 };
}

const iso = (d: Date): string => d.toISOString().slice(0, 10);

// Carrega do banco os lançamentos do mês e entrega para o cálculo puro (contasAPagarCalc).
// Só LEITURA: nada aqui altera dado.
export async function calcularContasAPagar(ano: number, mes: number, descontaAlmoco: boolean): Promise<ContasAPagar> {
  const ini = new Date(Date.UTC(ano, mes - 1, 1));
  const fim = new Date(Date.UTC(ano, mes, 1));

  const [obras, pontos, custos, desembolsos] = await Promise.all([
    prisma.obra.findMany({ include: { parametrosOrcamento: true } }),
    prisma.lancamentoPonto.findMany({
      where: { dia: { gte: ini, lt: fim } },
      include: { funcionario: true },
      orderBy: [{ dia: "asc" }, { entrada: "asc" }],
    }),
    prisma.custoLancamento.findMany({ where: { data: { gte: ini, lt: fim } }, orderBy: { data: "asc" } }),
    prisma.desembolso.findMany({ where: { data: { gte: ini, lt: fim } }, orderBy: { data: "asc" } }),
  ]);

  // funcionário de valor fixo: o valor entra no mês do 1º ponto dele na obra (não se repete todo mês)
  const fixos = new Map<string, { obraId: string; funcionarioId: string }>();
  for (const p of pontos) {
    if (p.funcionario.regime === "Fixo") fixos.set(`${p.obraId}|${p.funcionarioId}`, { obraId: p.obraId, funcionarioId: p.funcionarioId });
  }
  const primeiroPontoFixo: Record<string, string> = {};
  for (const [chave, f] of Array.from(fixos.entries())) {
    const primeiro = await prisma.lancamentoPonto.findFirst({
      where: { obraId: f.obraId, funcionarioId: f.funcionarioId },
      orderBy: { dia: "asc" },
      select: { dia: true },
    });
    if (primeiro) primeiroPontoFixo[chave] = iso(primeiro.dia);
  }

  return agregar({
    ano,
    mes,
    descontaAlmoco,
    obras: obras.map((o) => ({
      id: o.id,
      nome: o.nome,
      cliente: o.cliente,
      status: o.status,
      valorContrato: Number(o.valorContrato),
      diariaPadrao: Number(o.parametrosOrcamento?.diariaPadrao ?? 150),
      horasPorDiaria: Number(o.parametrosOrcamento?.horasPorDiaria ?? 8),
    })),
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
      pessoa: c.pessoa,
    })),
    desembolsos: desembolsos.flatMap((d) =>
      d.data
        ? [{ id: d.id, local: d.local, obraId: d.obraId, pessoa: d.pessoa, item: d.item, categoria: d.categoria, valor: Number(d.valor), data: iso(d.data) }]
        : []
    ),
    primeiroPontoFixo,
  });
}
