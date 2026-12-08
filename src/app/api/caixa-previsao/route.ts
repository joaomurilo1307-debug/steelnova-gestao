import { NextResponse } from "next/server";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { carregarCaixaPrevisao } from "@/lib/caixaPrevisao";

export const dynamic = "force-dynamic";

// Relatório "Caixa e previsão": caixa de hoje, a receber das obras e contas do mês. Só leitura.
export async function GET() {
  const session = await getServerSession(authOptions);
  if (!session) return NextResponse.json({ error: "unauthorized" }, { status: 401 });

  return NextResponse.json(await carregarCaixaPrevisao());
}
