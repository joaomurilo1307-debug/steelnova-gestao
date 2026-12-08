import { NextResponse } from "next/server";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { ehSaldoDeCaixa } from "@/lib/caixaPrevisaoCalc";

// Exclui UMA entrada ou saída lançada errado no Controle de caixa (a tela pede confirmação antes).
//  - Não exclui "Saldo em caixa" (a conferência com o banco fica no histórico) nem os lançamentos antigos de Finanças > Caixa.
//  - Se a entrada veio de um recebimento de obra, a medição criada junto também é excluída (o "A receber" volta ao que era)
//    e, se esse recebimento encerrou a obra, a obra é reaberta.
export async function DELETE(_req: Request, { params }: { params: { id: string } }) {
  const session = await getServerSession(authOptions);
  if (!session) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  if ((session.user as any).role === "VISUALIZADOR") {
    return NextResponse.json({ error: "sem permissão" }, { status: 403 });
  }

  const l = await prisma.lancamentoFinanceiro.findUnique({ where: { id: params.id } });
  if (!l) return NextResponse.json({ error: "não encontrado" }, { status: 404 });

  const tipo = l.tipo.toUpperCase();
  if (ehSaldoDeCaixa(l.descricao) || (tipo !== "ENTRADA" && tipo !== "SAIDA")) {
    return NextResponse.json({ error: "Só entradas e saídas do Controle de caixa podem ser excluídas aqui." }, { status: 400 });
  }

  await prisma.$transaction(async (tx) => {
    if (l.medicaoId) await tx.medicao.deleteMany({ where: { id: l.medicaoId } });
    if (l.encerrouObra && l.obraId) await tx.obra.updateMany({ where: { id: l.obraId }, data: { pagaEm: null } });
    await tx.lancamentoFinanceiro.delete({ where: { id: l.id } });
  });

  return NextResponse.json({ ok: true, medicaoExcluida: !!l.medicaoId, obraReaberta: !!(l.encerrouObra && l.obraId) });
}
