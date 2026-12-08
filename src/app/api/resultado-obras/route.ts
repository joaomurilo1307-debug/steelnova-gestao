import { NextResponse } from "next/server";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { carregarResultadoObras } from "@/lib/resultadoObras";

export const dynamic = "force-dynamic";

// Relatório "Custos e receita por obra". Só leitura.
// ?mes=yyyy-mm = um mês; sem "mes" (ou "tudo") = acumulado de tudo o que está lançado. &almoco=0 para NÃO descontar a hora de almoço.
export async function GET(req: Request) {
  const session = await getServerSession(authOptions);
  if (!session) return NextResponse.json({ error: "unauthorized" }, { status: 401 });

  const { searchParams } = new URL(req.url);
  const descontaAlmoco = searchParams.get("almoco") !== "0";

  return NextResponse.json(await carregarResultadoObras(searchParams.get("mes"), descontaAlmoco));
}
