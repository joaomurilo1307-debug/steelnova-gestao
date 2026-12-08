import { NextResponse } from "next/server";
import { getServerSession } from "next-auth";
import { z } from "zod";
import { authOptions } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { diaUTC, hojeSP } from "@/lib/datas";

// "Encerrar": marca a obra como paga (sai do "A receber" em Relatórios > Caixa e previsão) SEM lançar entrada no caixa.
// Serve para obra que já foi paga antes de o sistema controlar o caixa. Não mexe no status nem no contrato da obra.
// Para receber e encerrar na mesma hora (com a entrada no caixa), use POST /api/recebimentos com encerrar = true.
const schema = z.object({ data: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional() });

async function autorizar(): Promise<NextResponse | null> {
  const session = await getServerSession(authOptions);
  if (!session) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  if ((session.user as any).role === "VISUALIZADOR") {
    return NextResponse.json({ error: "sem permissão" }, { status: 403 });
  }
  return null;
}

// PUT /api/obras/{id}/paga   { data?: "yyyy-mm-dd" }  → marca como paga (padrão: hoje)
export async function PUT(req: Request, { params }: { params: { id: string } }) {
  const negado = await autorizar();
  if (negado) return negado;

  let body: unknown = {};
  try {
    body = await req.json();
  } catch {
    body = {}; // corpo vazio = hoje
  }
  const parsed = schema.safeParse(body);
  if (!parsed.success) return NextResponse.json({ error: parsed.error.flatten() }, { status: 400 });

  const data = parsed.data.data ?? hojeSP();
  const dia = diaUTC(data);
  if (Number.isNaN(dia.getTime()) || dia.toISOString().slice(0, 10) !== data) {
    return NextResponse.json({ error: "Data inválida." }, { status: 400 });
  }
  if (data > hojeSP()) return NextResponse.json({ error: "A data não pode ser no futuro." }, { status: 400 });

  const obra = await prisma.obra.findUnique({ where: { id: params.id }, select: { id: true } });
  if (!obra) return NextResponse.json({ error: "obra não encontrada" }, { status: 404 });

  await prisma.obra.update({ where: { id: params.id }, data: { pagaEm: dia } });
  return NextResponse.json({ ok: true, pagaEm: data });
}

// DELETE /api/obras/{id}/paga  → reabre: a obra volta para o "A receber" (nada mais é alterado)
export async function DELETE(_req: Request, { params }: { params: { id: string } }) {
  const negado = await autorizar();
  if (negado) return negado;

  const obra = await prisma.obra.findUnique({ where: { id: params.id }, select: { id: true } });
  if (!obra) return NextResponse.json({ error: "obra não encontrada" }, { status: 404 });

  await prisma.obra.update({ where: { id: params.id }, data: { pagaEm: null } });
  return NextResponse.json({ ok: true });
}
