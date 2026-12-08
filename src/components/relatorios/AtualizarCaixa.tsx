"use client";

import { useState } from "react";
import { formatBRL } from "@/lib/format";
import { DESCRICAO_CAIXA } from "@/lib/caixaPrevisaoCalc";
import { enviarJson, mensagemDeErro } from "./caixaUi";
import { fmtData, hojeISO } from "./comum";

// "Atualizar o caixa": lança um novo "Saldo em caixa" = a conferência com o banco (ou com o dinheiro na mão).
// O saldo anterior fica no histórico e nada é apagado; o mais recente vale como base do "Caixa hoje", e as entradas e saídas
// lançadas DEPOIS dele são somadas por cima (as de antes já estão no saldo conferido).
export default function AtualizarCaixa({ onSalvo }: { onSalvo: () => void | Promise<void> }) {
  const [aberto, setAberto] = useState(false);
  const [form, setForm] = useState({ valor: "", data: "" });
  const [salvando, setSalvando] = useState(false);
  const [erroForm, setErroForm] = useState<string | null>(null);
  const [aviso, setAviso] = useState<string | null>(null);

  function abrir() {
    setErroForm(null);
    setAviso(null);
    setForm({ valor: "", data: hojeISO() });
    setAberto(true);
  }

  async function salvar(e: React.FormEvent) {
    e.preventDefault();
    setErroForm(null);
    const texto = String(form.valor).trim();
    const valor = Number(texto.replace(",", "."));
    if (texto === "" || !Number.isFinite(valor) || valor < 0) return setErroForm("Informe o valor do caixa (zero ou mais).");
    if (!/^\d{4}-\d{2}-\d{2}$/.test(form.data)) return setErroForm("Informe a data do saldo.");

    setSalvando(true);
    try {
      const r = await enviarJson("/api/financas", "POST", { tipo: "ENTRADA", descricao: DESCRICAO_CAIXA, valor, data: form.data });
      if (!r.ok) {
        setErroForm(await mensagemDeErro(r));
        return;
      }
      setAberto(false);
      setAviso(`Caixa atualizado: ${formatBRL(valor)} em ${fmtData(form.data)}. O saldo anterior ficou no histórico.`);
      await onSalvo();
    } catch {
      setErroForm("Sem conexão com o servidor. Tente de novo.");
    } finally {
      setSalvando(false);
    }
  }

  if (!aberto) {
    return (
      <div className="flex flex-wrap items-center gap-3">
        <button type="button" onClick={abrir} className="btn-secondary px-4 py-2 text-sm">
          Atualizar o caixa
        </button>
        {aviso && <span className="text-sm text-emerald-700">{aviso}</span>}
      </div>
    );
  }

  return (
    <form onSubmit={salvar} className="card p-4">
      <h2 className="mb-3 text-sm font-semibold text-fg">Quanto tem no caixa?</h2>
      <div className="flex flex-wrap items-end gap-3">
        <label className="block">
          <span className="mb-1 block text-xs text-neutral-500">Valor do caixa (R$)</span>
          <input
            type="number"
            step="0.01"
            min="0"
            inputMode="decimal"
            autoFocus
            value={form.valor}
            onChange={(e) => setForm({ ...form, valor: e.target.value })}
            className="pill-field w-44 px-3 py-2 text-sm"
          />
        </label>
        <label className="block">
          <span className="mb-1 block text-xs text-neutral-500">Saldo de que dia</span>
          <input type="date" value={form.data} onChange={(e) => setForm({ ...form, data: e.target.value })} className="pill-field px-3 py-2 text-sm" />
        </label>
        <button type="submit" disabled={salvando} className="btn-primary px-5 py-2 text-sm disabled:opacity-60">
          {salvando ? "Salvando…" : "Salvar caixa"}
        </button>
        <button type="button" onClick={() => setAberto(false)} className="btn-ghost px-4 py-2 text-sm">
          Cancelar
        </button>
      </div>
      {erroForm && <p className="mt-3 text-sm text-red-700">{erroForm}</p>}
      <p className="mt-3 text-xs text-neutral-500">
        Use para conferir o caixa com o banco ou com o dinheiro na mão. O saldo anterior não é apagado: fica no histórico e o mais recente vale como
        &ldquo;Caixa hoje&rdquo;. Entradas e saídas lançadas antes dele não contam de novo.
      </p>
    </form>
  );
}
