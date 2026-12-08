import { NextResponse } from "next/server";
import { getServerSession } from "next-auth";
import { z } from "zod";
import { authOptions } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { diaUTC, hojeSP } from "@/lib/datas";

// Receber de uma obra (Relatórios > Caixa e previsão > Receber / Encerrar, e Controle de caixa > Entrada com obra).
// Numa única transação, grava os três lados do mesmo fato, para ninguém precisar digitar duas vezes:
//   1) uma medição na obra  → entra na receita e abate o "A receber" (contrato − medido);
//   2) uma entrada no controle de caixa  → aumenta o "Caixa hoje";
//   3) se `encerrar`, marca a obra como paga.
const schema = z.object({
  obraId: z.string().min(1),
  valor: z.number().positive().max(100_000_000),
  data: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  descricao: z.string().max(200).optional(),
  encerrar: z.boolean().optional(),
});

export async function POST(req: Request) {
  const session = await getServerSession(authOptions);
  if (!session) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  if ((session.user as any).role === "VISUALIZADOR") {
    return NextResponse.json({ error: "sem permissão" }, { status: 403 });
  }

  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "corpo da requisição inválido" }, { status: 400 });
  }
  const parsed = schema.safeParse(body);
  if (!parsed.success) return NextResponse.json({ error: parsed.error.flatten() }, { status: 400 });

  const { obraId, data, encerrar } = parsed.data;
  const valor = Math.round(parsed.data.valor * 100) / 100;
  if (!(valor > 0)) return NextResponse.json({ error: "Informe um valor maior que zero." }, { status: 400 });

  const dia = diaUTC(data);
  if (Number.isNaN(dia.getTime()) || dia.toISOString().slice(0, 10) !== data) {
    return NextResponse.json({ error: "Data inválida." }, { status: 400 });
  }
  if (data > hojeSP()) {
    return NextResponse.json({ error: "A data do recebimento não pode ser no futuro." }, { status: 400 });
  }

  const obra = await prisma.obra.findUnique({ where: { id: obraId }, select: { id: true, nome: true, cliente: true } });
  if (!obra) return NextResponse.json({ error: "obra não encontrada" }, { status: 404 });

  const texto = (parsed.data.descricao ?? "").trim();

  const { medicao, lancamento } = await prisma.$transaction(async (tx) => {
    const ultima = await tx.medicao.findFirst({ where: { obraId }, orderBy: { numero: "desc" }, select: { numero: true } });
    const medicao = await tx.medicao.create({
      data: { obraId, numero: (ultima?.numero ?? 0) + 1, data: dia, descricao: texto || "Recebimento", valor },
    });
    const lancamento = await tx.lancamentoFinanceiro.create({
      data: {
        tipo: "ENTRADA",
        descricao: texto || `Recebimento — ${obra.nome.trim()}`,
        pessoa: obra.cliente.trim(),
        valor,
        data: dia,
        obraId,
        medicaoId: medicao.id,
        encerrouObra: !!encerrar,
      },
    });
    if (encerrar) await tx.obra.update({ where: { id: obraId }, data: { pagaEm: dia } });
    return { medicao, lancamento };
  });

  return NextResponse.json({ ok: true, lancamentoId: lancamento.id, medicaoId: medicao.id, encerrada: !!encerrar }, { status: 201 });
}
