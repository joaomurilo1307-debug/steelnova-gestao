import { NextResponse } from "next/server";
import { getServerSession } from "next-auth";
import { z } from "zod";
import { authOptions } from "@/lib/auth";
import { prisma } from "@/lib/prisma";

// Define (ou limpa) QUEM PAGOU um custo avulso da obra: o "dono" do reembolso.
// Só mexe nesse campo — valor, data, categoria e descrição não mudam por aqui.
const patchSchema = z.object({
  pessoa: z.string().max(80).nullable(),
});

export async function PATCH(req: Request, { params }: { params: { id: string } }) {
  const session = await getServerSession(authOptions);
  if (!session) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  if ((session.user as any).role === "VISUALIZADOR") {
    return NextResponse.json({ error: "sem permissão" }, { status: 403 });
  }

  const body = await req.json().catch(() => null);
  const parsed = patchSchema.safeParse(body);
  if (!parsed.success) return NextResponse.json({ error: parsed.error.flatten() }, { status: 400 });

  const existe = await prisma.custoLancamento.findUnique({ where: { id: params.id }, select: { id: true } });
  if (!existe) return NextResponse.json({ error: "não encontrado" }, { status: 404 });

  const pessoa = parsed.data.pessoa?.trim();
  const custo = await prisma.custoLancamento.update({
    where: { id: params.id },
    data: { pessoa: pessoa ? pessoa : null },
  });
  return NextResponse.json(custo);
}
