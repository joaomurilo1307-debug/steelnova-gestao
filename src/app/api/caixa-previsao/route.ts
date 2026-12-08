import { NextResponse } from "next/server";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { carregarCaixaPrevisao } from "@/lib/caixaPrevisao";

export const dynamic = "force-dynamic";

// Relatórios "Caixa e previsão" e "Controle de caixa": caixa de hoje, entradas e saídas do mês, a receber das obras
// e contas do mês. Só leitura. ?mes=yyyy-mm escolhe o mês da lista de entradas e saídas (padrão: o mês de hoje).
export async function GET(req: Request) {
  const session = await getServerSession(authOptions);
  if (!session) return NextResponse.json({ error: "unauthorized" }, { status: 401 });

  const { searchParams } = new URL(req.url);
  return NextResponse.json(await carregarCaixaPrevisao(searchParams.get("mes")));
}
