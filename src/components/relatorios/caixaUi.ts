import { formatBRL } from "@/lib/format";
import type { CaixaPrevisao } from "@/lib/caixaPrevisaoTipos";
import { fmtData } from "./comum";

// Peças sem tela compartilhadas pelas abas que lançam dados no caixa (Caixa e previsão, Controle de caixa).

// Texto de erro para mostrar ao usuário a partir da resposta da API.
export async function mensagemDeErro(r: Response): Promise<string> {
  if (r.status === 403) return "Seu usuário só pode consultar (sem permissão para lançar).";
  if (r.status === 401) return "Sua sessão expirou. Entre de novo.";
  try {
    const j = (await r.json()) as { error?: unknown };
    const e = j.error;
    if (typeof e === "string" && e) return e;
    if (e && typeof e === "object") {
      const f = e as { formErrors?: string[]; fieldErrors?: Record<string, string[] | undefined> };
      if (f.formErrors && f.formErrors[0]) return f.formErrors[0];
      for (const v of Object.values(f.fieldErrors ?? {})) if (v && v[0]) return v[0];
    }
  } catch {
    // resposta sem corpo JSON: cai na mensagem genérica
  }
  return `Não foi possível salvar (erro ${r.status}).`;
}

export function enviarJson(url: string, metodo: "POST" | "PUT" | "DELETE", corpo?: unknown): Promise<Response> {
  if (corpo === undefined) return fetch(url, { method: metodo });
  return fetch(url, { method: metodo, headers: { "Content-Type": "application/json" }, body: JSON.stringify(corpo) });
}

// Linha de apoio do cartão "Caixa hoje": de que saldo conferido parte e o que entrou/saiu depois.
export function subCaixa(d: CaixaPrevisao): string {
  if (!d.caixa) return "nenhum saldo lançado ainda";
  const base = `saldo conferido de ${fmtData(d.caixa.data)}`;
  const partes: string[] = [];
  if (d.desdeSaldo.entradas > 0) partes.push(`+ ${formatBRL(d.desdeSaldo.entradas)} de entradas`);
  if (d.desdeSaldo.saidas > 0) partes.push(`− ${formatBRL(d.desdeSaldo.saidas)} de saídas`);
  return partes.length > 0 ? `${base} ${partes.join(" ")}` : base;
}
