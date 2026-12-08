"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useSession } from "next-auth/react";
import { formatBRL, obraStatusLabel } from "@/lib/format";
import type { CaixaPrevisao } from "@/lib/caixaPrevisaoTipos";
import { DESCRICAO_CAIXA } from "@/lib/caixaPrevisaoCalc";
import { Tile, fmtData, hojeISO, rotuloMes } from "./comum";

// Relatórios > Caixa e previsão — o caixa de hoje, o que falta receber das obras e as contas do mês.
// O caixa é o último lançamento "Saldo em caixa" (Finanças > Caixa). Atualizar o caixa lança um novo saldo;
// os antigos ficam no histórico e nada é apagado.

function fmtQuando(iso: string): string {
  const d = new Date(iso);
  return d.toLocaleString("pt-BR", { day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit" });
}

export default function CaixaPrevisaoView() {
  const { data: sessao } = useSession();
  const somenteLeitura = (sessao?.user as any)?.role === "VISUALIZADOR";

  const [dados, setDados] = useState<CaixaPrevisao | null>(null);
  const [carregando, setCarregando] = useState(true);
  const [erro, setErro] = useState<string | null>(null);

  const [editando, setEditando] = useState(false);
  const [form, setForm] = useState({ valor: "", data: "" });
  const [salvando, setSalvando] = useState(false);
  const [erroForm, setErroForm] = useState<string | null>(null);
  const [aviso, setAviso] = useState<string | null>(null);

  const carregar = useCallback(async () => {
    setCarregando(true);
    setErro(null);
    try {
      const r = await fetch("/api/caixa-previsao");
      if (!r.ok) throw new Error(`Não foi possível carregar (erro ${r.status}).`);
      setDados((await r.json()) as CaixaPrevisao);
    } catch (e) {
      setErro(e instanceof Error ? e.message : "Erro ao carregar.");
    } finally {
      setCarregando(false);
    }
  }, []);

  useEffect(() => {
    void carregar();
  }, [carregar]);

  function abrirEdicao() {
    setErroForm(null);
    setAviso(null);
    setForm({ valor: "", data: hojeISO() });
    setEditando(true);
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
      const r = await fetch("/api/financas", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ tipo: "ENTRADA", descricao: DESCRICAO_CAIXA, valor, data: form.data }),
      });
      if (!r.ok) {
        setErroForm(r.status === 403 ? "Seu usuário só pode consultar (sem permissão para lançar)." : `Não foi possível salvar (erro ${r.status}).`);
        return;
      }
      setEditando(false);
      setAviso(`Caixa atualizado: ${formatBRL(valor)} em ${fmtData(form.data)}. O saldo anterior ficou no histórico.`);
      await carregar();
    } catch {
      setErroForm("Sem conexão com o servidor. Tente de novo.");
    } finally {
      setSalvando(false);
    }
  }

  const t = dados?.totais;

  return (
    <div>
      {erro && <p className="mb-4 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">{erro}</p>}
      {!dados && !erro && <p className="text-sm text-neutral-500">Calculando…</p>}

      {dados && t && (
        <div className={`transition-opacity ${carregando ? "opacity-60" : ""}`}>
          <div className="mb-4 grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
            <Tile
              titulo="Caixa hoje"
              valor={dados.caixa ? formatBRL(dados.caixa.valor) : "—"}
              sub={dados.caixa ? `saldo de ${fmtData(dados.caixa.data)}` : "nenhum saldo lançado ainda"}
            />
            <Tile titulo="A receber das obras" valor={formatBRL(t.aReceber)} sub="contrato − medido, antes do desconto da nota" />
            <Tile
              titulo="Contas do mês"
              valor={formatBRL(dados.contasDoMes.total)}
              sub={`${rotuloMes(dados.mes)} · diárias, contratos e compras`}
            />
            <Tile
              titulo="Saldo possível"
              valor={t.saldo !== null ? formatBRL(t.saldo) : "—"}
              sub="caixa + a receber − contas do mês"
            />
          </div>

          {!somenteLeitura && (
            <div className="mb-6">
              {!editando ? (
                <div className="flex flex-wrap items-center gap-3">
                  <button type="button" onClick={abrirEdicao} className="btn-secondary px-4 py-2 text-sm">
                    Atualizar o caixa
                  </button>
                  {aviso && <span className="text-sm text-emerald-700">{aviso}</span>}
                </div>
              ) : (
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
                    <button type="button" onClick={() => setEditando(false)} className="btn-ghost px-4 py-2 text-sm">
                      Cancelar
                    </button>
                  </div>
                  {erroForm && <p className="mt-3 text-sm text-red-700">{erroForm}</p>}
                  <p className="mt-3 text-xs text-neutral-500">O saldo anterior não é apagado: fica no histórico abaixo e o mais recente vale como &ldquo;Caixa hoje&rdquo;.</p>
                </form>
              )}
            </div>
          )}

          <h2 className="mb-2 text-sm font-semibold text-fg">A receber por obra</h2>
          <div className="mb-6 overflow-x-auto card">
            <table className="w-full text-sm">
              <thead className="text-left text-neutral-600">
                <tr>
                  <th className="th-label">Obra</th>
                  <th className="th-label text-right">Contrato</th>
                  <th className="th-label text-right">Medido</th>
                  <th className="th-label text-right">A receber</th>
                </tr>
              </thead>
              <tbody>
                {dados.obras.map((o) => (
                  <tr key={o.obraId} className="border-t border-ink-800">
                    <td className="px-3 py-3">
                      <Link href={`/obras/${o.obraId}`} className="font-medium text-brand hover:underline">
                        {o.nome}
                      </Link>
                      <p className="text-xs text-neutral-500">
                        {o.cliente} · {obraStatusLabel(o.status)}
                      </p>
                    </td>
                    <td className="px-3 py-3 text-right text-neutral-600">{formatBRL(o.contrato)}</td>
                    <td className="px-3 py-3 text-right text-neutral-600">{formatBRL(o.medido)}</td>
                    <td className="px-3 py-3 text-right font-semibold text-fg">{formatBRL(o.aReceber)}</td>
                  </tr>
                ))}
                {dados.obras.length === 0 && (
                  <tr>
                    <td colSpan={4} className="px-4 py-8 text-center text-neutral-500">
                      Nenhuma obra com contrato ou medição lançados.
                    </td>
                  </tr>
                )}
              </tbody>
              {dados.obras.length > 0 && (
                <tfoot>
                  <tr className="border-t-2 border-ink-700 font-semibold">
                    <td className="px-3 py-3 text-fg">TOTAL</td>
                    <td className="px-3 py-3 text-right text-fg">{formatBRL(t.contrato)}</td>
                    <td className="px-3 py-3 text-right text-fg">{formatBRL(t.medido)}</td>
                    <td className="px-3 py-3 text-right text-fg">{formatBRL(t.aReceber)}</td>
                  </tr>
                </tfoot>
              )}
            </table>
          </div>

          <h2 className="mb-2 text-sm font-semibold text-fg">Histórico do caixa</h2>
          <div className="overflow-x-auto card">
            <table className="w-full text-sm">
              <thead className="text-left text-neutral-600">
                <tr>
                  <th className="th-label">Saldo de</th>
                  <th className="th-label text-right">Valor</th>
                  <th className="th-label">Lançado em</th>
                </tr>
              </thead>
              <tbody>
                {dados.historico.map((s, i) => (
                  <tr key={s.id} className="border-t border-ink-800">
                    <td className="px-3 py-2.5 text-neutral-600">
                      {fmtData(s.data)}
                      {dados.caixa?.id === s.id && <span className="ml-2 rounded-full bg-neutral-200 px-1.5 py-0.5 text-[10px] text-neutral-600">vale hoje</span>}
                    </td>
                    <td className={`px-3 py-2.5 text-right ${i === 0 ? "font-semibold text-fg" : "text-neutral-600"}`}>{formatBRL(s.valor)}</td>
                    <td className="px-3 py-2.5 text-neutral-600">{fmtQuando(s.registradoEm)}</td>
                  </tr>
                ))}
                {dados.historico.length === 0 && (
                  <tr>
                    <td colSpan={3} className="px-4 py-6 text-center text-neutral-500">
                      Nenhum saldo de caixa lançado ainda.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>

          <div className="mt-4 space-y-1 text-xs text-neutral-500">
            <p>
              <strong className="font-medium text-neutral-600">A receber</strong> = valor do contrato − medições lançadas na obra, sem descontar imposto da
              nota. Obra com contrato zerado e sem medição não aparece.
            </p>
            <p>
              <strong className="font-medium text-neutral-600">Contas do mês</strong> = as mesmas da aba Contas a pagar (almoço descontado), do mês de hoje.
              O sistema ainda não sabe o que já foi pago, por isso o saldo é uma conta simples.
            </p>
            <p>Não entram: imposto, contadora, folha e retirada dos sócios, que ainda não estão lançados no sistema.</p>
          </div>
        </div>
      )}
    </div>
  );
}
