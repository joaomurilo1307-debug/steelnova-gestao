import { NextResponse } from "next/server";
import { getServerSession } from "next-auth";
import { z } from "zod";
import { authOptions } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { diaUTC, hojeSP } from "@/lib/datas";
import { ehSaldoDeCaixa } from "@/lib/caixaPrevisaoCalc";

// Controle de caixa (Relatórios > Controle de caixa): lança UMA entrada ou saída de dinheiro SEM obra
// (com obra, o caminho é POST /api/recebimentos, que também cria a medição). Só entra no "Caixa hoje" o que for lançado
// DEPOIS do último saldo conferido (ver caixaPrevisaoCalc.ts).
const schema = z.object({
  tipo: z.enum(["ENTRADA", "SAIDA"]),
  valor: z.number().positive().max(100_000_000),
  data: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  descricao: z.string().trim().min(1, "Descreva o lançamento.").max(200),
  pessoa: z.string().trim().max(120).optional(),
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

  const { tipo, data, descricao, pessoa } = parsed.data;
  const valor = Math.round(parsed.data.valor * 100) / 100;
  if (!(valor > 0)) return NextResponse.json({ error: "Informe um valor maior que zero." }, { status: 400 });

  // "Saldo em caixa" é o nome da conferência com o banco: se uma entrada usasse esse nome, o cálculo a trataria como saldo
  if (ehSaldoDeCaixa(descricao)) {
    return NextResponse.json({ error: "Esse nome é usado pelo saldo do caixa. Use outra descrição." }, { status: 400 });
  }

  const dia = diaUTC(data);
  if (Number.isNaN(dia.getTime()) || dia.toISOString().slice(0, 10) !== data) {
    return NextResponse.json({ error: "Data inválida." }, { status: 400 });
  }
  if (data > hojeSP()) {
    return NextResponse.json({ error: "A data não pode ser no futuro: lance quando o dinheiro entrar ou sair." }, { status: 400 });
  }

  const lancamento = await prisma.lancamentoFinanceiro.create({
    data: { tipo, descricao, pessoa: pessoa ? pessoa : null, valor, data: dia },
  });

  return NextResponse.json({ ok: true, id: lancamento.id }, { status: 201 });
}
