import { NextResponse } from "next/server";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { calcularContasAPagar, parseMes } from "@/lib/contasAPagar";

export const dynamic = "force-dynamic";

// Relatório "Contas a pagar": custos do mês por obra (diárias, contratos, compras e notas).
// Só leitura. ?mes=yyyy-mm (padrão: mês atual) &almoco=0 para NÃO descontar a hora de almoço.
export async function GET(req: Request) {
  const session = await getServerSession(authOptions);
  if (!session) return NextResponse.json({ error: "unauthorized" }, { status: 401 });

  const { searchParams } = new URL(req.url);
  const { ano, mes } = parseMes(searchParams.get("mes"));
  const descontaAlmoco = searchParams.get("almoco") !== "0";

  const dados = await calcularContasAPagar(ano, mes, descontaAlmoco);
  return NextResponse.json(dados);
}
