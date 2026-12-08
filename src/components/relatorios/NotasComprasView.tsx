"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useSession } from "next-auth/react";
import { formatBRL } from "@/lib/format";
import type { ContasAPagar, ItemConta } from "@/lib/contasAPagarTipos";
import { FiltroMes, Tile, fmtDiaMes, hojeISO, mesAtual, rotuloMes } from "./comum";

// Relatórios > Notas e compras — o lugar de lançar as notinhas (o que foi comprado, onde, valor, categoria e
// quem pagou) e de ver o mês nota por nota. Cada nota é um desembolso da obra escolhida. As notas lançadas na
// aba Custos da obra também aparecem aqui, só para consulta. O total é o mesmo do cartão "Compras e notas"
// da aba Contas a pagar.

const CATEGORIAS = ["Material", "Alimentação", "Combustível", "Ferramenta", "Outro"];

type ObraOpcao = { id: string; nome: string; status: string };
type Pessoa = { id: string; nome: string };
type Linha = ItemConta & { obraId: string; obra: string };

const FORM_VAZIO = { obraId: "", data: "", descricao: "", local: "", categoria: CATEGORIAS[0], valor: "", pagoPor: "Empresa" };

export default function NotasComprasView() {
  const { data: sessao } = useSession();
  const somenteLeitura = (sessao?.user as any)?.role === "VISUALIZADOR";

  const [mes, setMes] = useState("");
  const [dados, setDados] = useState<ContasAPagar | null>(null);
  const [carregando, setCarregando] = useState(true);
  const [erro, setErro] = useState<string | null>(null);

  const [obras, setObras] = useState<ObraOpcao[]>([]);
  const [pessoas, setPessoas] = useState<Pessoa[]>([]);
  const [form, setForm] = useState(FORM_VAZIO);
  const [enviando, setEnviando] = useState(false);
  const [erroForm, setErroForm] = useState<string | null>(null);
  const [aviso, setAviso] = useState<string | null>(null);

  const pedido = useRef(0); // descarta resposta atrasada quando o mês muda rápido

  const carregar = useCallback(async (m: string) => {
    const meu = ++pedido.current;
    setCarregando(true);
    setErro(null);
    try {
      const r = await fetch(`/api/contas-a-pagar?mes=${m}`);
      if (!r.ok) throw new Error(`Não foi possível carregar (erro ${r.status}).`);
      const j = (await r.json()) as ContasAPagar;
      if (meu === pedido.current) setDados(j);
    } catch (e) {
      if (meu === pedido.current) setErro(e instanceof Error ? e.message : "Erro ao carregar.");
    } finally {
      if (meu === pedido.current) setCarregando(false);
    }
  }, []);

  // valores iniciais definidos no navegador (evita diferença entre servidor e cliente na virada do dia/mês)
  useEffect(() => {
    setMes(mesAtual());
    setForm((f) => ({ ...f, data: hojeISO() }));

    fetch("/api/obras")
      .then((r) => (r.ok ? r.json() : []))
      .then((lista: ObraOpcao[]) => {
        setObras(lista);
        const padrao = lista.find((o) => o.status === "EM_ANDAMENTO") ?? lista[0];
        if (padrao) setForm((f) => (f.obraId ? f : { ...f, obraId: padrao.id }));
      })
      .catch(() => setObras([]));

    fetch("/api/funcionarios")
      .then((r) => (r.ok ? r.json() : []))
      .then((lista: Pessoa[]) => setPessoas(lista))
      .catch(() => setPessoas([]));
  }, []);

  useEffect(() => {
    if (mes) void carregar(mes);
  }, [mes, carregar]);

  const linhas: Linha[] = useMemo(() => {
    if (!dados) return [];
    return dados.obras
      .flatMap((o) => o.compras.itens.map((i) => ({ ...i, obraId: o.obraId, obra: o.nome })))
      .sort((a, b) => b.data.localeCompare(a.data) || a.descricao.localeCompare(b.descricao, "pt-BR"));
  }, [dados]);

  const porCategoria = useMemo(() => {
    const m = new Map<string, number>();
    for (const l of linhas) if (!l.abate) m.set(l.categoria, (m.get(l.categoria) ?? 0) + l.valor);
    return Array.from(m.entries())
      .map(([categoria, total]) => ({ categoria, total }))
      .sort((a, b) => b.total - a.total);
  }, [linhas]);

  const locais = useMemo(() => {
    const s = new Set<string>();
    for (const l of linhas) if (l.local) s.add(l.local);
    return Array.from(s).sort((a, b) => a.localeCompare(b, "pt-BR"));
  }, [linhas]);

  const nomeObra = (id: string) => obras.find((o) => o.id === id)?.nome.trim() ?? "";
  const qtdNotas = linhas.filter((l) => !l.abate).length;

  async function lancar(e: React.FormEvent) {
    e.preventDefault();
    setAviso(null);
    setErroForm(null);

    const valor = Number(String(form.valor).replace(",", "."));
    if (!form.obraId) return setErroForm("Escolha a obra.");
    if (!form.descricao.trim()) return setErroForm("Escreva o que foi comprado.");
    if (!Number.isFinite(valor) || valor <= 0) return setErroForm("Informe um valor maior que zero.");
    if (!/^\d{4}-\d{2}-\d{2}$/.test(form.data)) return setErroForm("Informe a data da nota.");

    setEnviando(true);
    try {
      const r = await fetch("/api/desembolsos", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          obraId: form.obraId,
          pessoa: form.pagoPor.trim() || "Empresa",
          item: form.descricao.trim(),
          categoria: form.categoria,
          valor,
          data: form.data,
          local: form.local.trim() || undefined,
        }),
      });
      if (!r.ok) {
        setErroForm(r.status === 403 ? "Seu usuário só pode consultar (sem permissão para lançar)." : `Não foi possível lançar (erro ${r.status}).`);
        return;
      }
      setAviso(
        `Lançado: ${formatBRL(valor)} — ${form.descricao.trim()}${form.local.trim() ? ` (${form.local.trim()})` : ""} em ${nomeObra(form.obraId)}.`
      );
      setForm((f) => ({ ...f, descricao: "", local: "", valor: "" }));
      const mesDaNota = form.data.slice(0, 7);
      if (mesDaNota !== mes) setMes(mesDaNota);
      else await carregar(mes);
    } catch {
      setErroForm("Sem conexão com o servidor. Tente de novo.");
    } finally {
      setEnviando(false);
    }
  }

  async function excluir(l: Linha) {
    if (!l.id || l.origem !== "desembolso") return;
    const resumo = `${fmtDiaMes(l.data)} · ${l.descricao}${l.local ? ` · ${l.local}` : ""} · ${formatBRL(l.valor)}`;
    if (!window.confirm(`Excluir esta nota?\n\n${resumo}\n\nIsso não pode ser desfeito.`)) return;
    try {
      const r = await fetch(`/api/desembolsos/${l.id}`, { method: "DELETE" });
      if (!r.ok) throw new Error(`Não foi possível excluir (erro ${r.status}).`);
      setAviso(null);
      await carregar(mes);
    } catch (e) {
      setErro(e instanceof Error ? e.message : "Não foi possível excluir.");
    }
  }

  const t = dados?.totais;

  return (
    <div>
      <FiltroMes mes={mes} onChange={setMes} />

      {!somenteLeitura && (
        <form onSubmit={lancar} className="card mb-6 p-4">
          <h2 className="mb-3 text-sm font-semibold text-fg">Lançar nota ou compra</h2>
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <label className="block">
              <span className="mb-1 block text-xs text-neutral-500">Obra</span>
              <select value={form.obraId} onChange={(e) => setForm({ ...form, obraId: e.target.value })} className="pill-field w-full px-3 py-2 text-sm">
                {obras.map((o) => (
                  <option key={o.id} value={o.id}>
                    {o.nome.trim()}
                  </option>
                ))}
              </select>
            </label>
            <label className="block">
              <span className="mb-1 block text-xs text-neutral-500">Data da nota</span>
              <input type="date" value={form.data} onChange={(e) => setForm({ ...form, data: e.target.value })} className="pill-field w-full px-3 py-2 text-sm" />
            </label>
            <label className="block">
              <span className="mb-1 block text-xs text-neutral-500">Valor (R$)</span>
              <input
                type="number"
                step="0.01"
                min="0"
                inputMode="decimal"
                value={form.valor}
                onChange={(e) => setForm({ ...form, valor: e.target.value })}
                className="pill-field w-full px-3 py-2 text-sm"
              />
            </label>
            <label className="block">
              <span className="mb-1 block text-xs text-neutral-500">Categoria</span>
              <select value={form.categoria} onChange={(e) => setForm({ ...form, categoria: e.target.value })} className="pill-field w-full px-3 py-2 text-sm">
                {CATEGORIAS.map((c) => (
                  <option key={c}>{c}</option>
                ))}
              </select>
            </label>

            <label className="block sm:col-span-2">
              <span className="mb-1 block text-xs text-neutral-500">O que foi comprado</span>
              <input
                value={form.descricao}
                onChange={(e) => setForm({ ...form, descricao: e.target.value })}
                placeholder="Ex.: parafuso 12 mm, café da equipe, gasolina"
                maxLength={200}
                className="pill-field w-full px-3 py-2 text-sm"
              />
            </label>
            <label className="block sm:col-span-2">
              <span className="mb-1 block text-xs text-neutral-500">Onde comprou</span>
              <input
                list="locais-notas"
                value={form.local}
                onChange={(e) => setForm({ ...form, local: e.target.value })}
                placeholder="Ex.: Casa do Parafuso, padaria, posto"
                maxLength={120}
                className="pill-field w-full px-3 py-2 text-sm"
              />
              <datalist id="locais-notas">
                {locais.map((l) => (
                  <option key={l} value={l} />
                ))}
              </datalist>
            </label>

            <label className="block sm:col-span-2">
              <span className="mb-1 block text-xs text-neutral-500">Pago por (empresa ou a pessoa que pagou do bolso)</span>
              <input
                list="pessoas-notas"
                value={form.pagoPor}
                onChange={(e) => setForm({ ...form, pagoPor: e.target.value })}
                maxLength={80}
                className="pill-field w-full px-3 py-2 text-sm"
              />
              <datalist id="pessoas-notas">
                <option value="Empresa" />
                {pessoas.map((p) => (
                  <option key={p.id} value={p.nome} />
                ))}
              </datalist>
            </label>
            <div className="flex items-end sm:col-span-2">
              <button type="submit" disabled={enviando} className="btn-primary px-5 py-2 text-sm disabled:opacity-60">
                {enviando ? "Lançando…" : "Lançar nota"}
              </button>
            </div>
          </div>
          {erroForm && <p className="mt-3 text-sm text-red-700">{erroForm}</p>}
          {aviso && <p className="mt-3 text-sm text-emerald-700">{aviso}</p>}
          <p className="mt-3 text-xs text-neutral-500">
            Cada nota fica separada, com data, onde foi comprada e quem pagou. Adiantamento a funcionário continua sendo lançado na aba Diárias da obra.
          </p>
        </form>
      )}

      {erro && <p className="mb-4 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">{erro}</p>}
      {!dados && !erro && <p className="text-sm text-neutral-500">Carregando…</p>}

      {dados && t && (
        <div className={`transition-opacity ${carregando ? "opacity-60" : ""}`}>
          <h2 className="mb-3 text-sm font-semibold text-fg">{rotuloMes(dados.mes)}</h2>

          <div className="mb-6 grid gap-4 md:grid-cols-3">
            <Tile titulo="Total em notas e compras" valor={formatBRL(t.compras)} sub={`${qtdNotas} ${qtdNotas === 1 ? "nota" : "notas"} no mês`} />
            <div className="card p-4 md:col-span-2">
              <p className="text-xs font-semibold uppercase tracking-wide text-neutral-500">Por categoria</p>
              {porCategoria.length === 0 ? (
                <p className="mt-2 text-sm text-neutral-500">Nenhuma nota neste mês.</p>
              ) : (
                <ul className="mt-2 flex flex-wrap gap-x-6 gap-y-1 text-sm">
                  {porCategoria.map((c) => (
                    <li key={c.categoria} className="flex items-baseline gap-2">
                      <span className="text-neutral-600">{c.categoria}</span>
                      <span className="font-semibold text-fg">{formatBRL(c.total)}</span>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </div>

          <div className="overflow-x-auto card">
            <table className="w-full text-sm">
              <thead className="text-left text-neutral-600">
                <tr>
                  <th className="th-label">Data</th>
                  <th className="th-label">Obra</th>
                  <th className="th-label">Descrição</th>
                  <th className="th-label">Onde comprou</th>
                  <th className="th-label">Categoria</th>
                  <th className="th-label">Pago por</th>
                  <th className="th-label text-right">Valor</th>
                  <th className="th-label"></th>
                </tr>
              </thead>
              <tbody>
                {linhas.map((l, k) => (
                  <tr key={`${l.origem ?? "x"}-${l.id ?? k}`} className="border-t border-ink-800 align-top">
                    <td className="whitespace-nowrap px-3 py-2.5 text-neutral-600">{fmtDiaMes(l.data)}</td>
                    <td className="px-3 py-2.5">
                      <Link href={`/obras/${l.obraId}`} className="text-brand hover:underline">
                        {l.obra}
                      </Link>
                    </td>
                    <td className="px-3 py-2.5 text-fg">
                      {l.descricao}
                      {l.previsto && <span className="ml-1 text-xs text-neutral-500">(previsto)</span>}
                    </td>
                    <td className="px-3 py-2.5 text-neutral-600">{l.local ?? "—"}</td>
                    <td className="px-3 py-2.5 text-neutral-600">{l.categoria}</td>
                    <td className="px-3 py-2.5 text-neutral-600">{l.pessoa ?? "—"}</td>
                    <td className={`whitespace-nowrap px-3 py-2.5 text-right font-medium ${l.abate ? "text-neutral-400" : "text-fg"}`}>
                      {formatBRL(l.valor)}
                      {l.abate && <span className="block text-[11px] font-normal text-neutral-500">adiantamento já pago — não soma</span>}
                    </td>
                    <td className="whitespace-nowrap px-3 py-2.5 text-right text-xs">
                      {l.origem === "desembolso" && !somenteLeitura && (
                        <button type="button" onClick={() => void excluir(l)} className="text-red-700 hover:underline">
                          Excluir
                        </button>
                      )}
                      {l.origem === "custo" && (
                        <Link href={`/obras/${l.obraId}/custos`} className="text-brand hover:underline">
                          Custos da obra →
                        </Link>
                      )}
                    </td>
                  </tr>
                ))}
                {linhas.length === 0 && (
                  <tr>
                    <td colSpan={8} className="px-4 py-8 text-center text-neutral-500">
                      Nenhuma nota com data em {rotuloMes(dados.mes)}.{!somenteLeitura && " Use o formulário acima para lançar a primeira."}
                    </td>
                  </tr>
                )}
              </tbody>
              {linhas.length > 0 && (
                <tfoot>
                  <tr className="border-t-2 border-ink-700 font-semibold">
                    <td colSpan={6} className="px-3 py-3 text-fg">
                      TOTAL DO MÊS
                    </td>
                    <td className="px-3 py-3 text-right text-fg">{formatBRL(t.compras)}</td>
                    <td></td>
                  </tr>
                </tfoot>
              )}
            </table>
          </div>

          <p className="mt-4 text-xs text-neutral-500">
            Só entram notas com data. Desembolsos antigos lançados sem data não aparecem nos relatórios por mês (continuam na aba Diárias da obra). O total é o
            mesmo do cartão &ldquo;Compras e notas&rdquo; da aba Contas a pagar.
          </p>
        </div>
      )}
    </div>
  );
}
