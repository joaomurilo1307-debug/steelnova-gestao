"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useSession } from "next-auth/react";
import { formatBRL } from "@/lib/format";
import type { CaixaPrevisao, MovimentoCaixa } from "@/lib/caixaPrevisaoTipos";
import AtualizarCaixa from "./AtualizarCaixa";
import { enviarJson, mensagemDeErro, subCaixa } from "./caixaUi";
import { FiltroMes, Tile, fmtData, hojeISO, mesAtual, rotuloMes } from "./comum";

// Relatórios > Controle de caixa — onde se lançam as entradas e saídas de dinheiro.
//  - Entrada COM obra = recebimento: lança a entrada no caixa E a medição na obra (o "A receber" diminui); pode encerrar a obra.
//  - Entrada ou saída SEM obra: só o lançamento no caixa.
//  - Caixa hoje = último saldo conferido (Atualizar o caixa) + entradas − saídas lançadas depois dele.

type Forma = "ENTRADA" | "SAIDA";
type Form = { valor: string; data: string; descricao: string; pessoa: string; obraId: string; encerrar: boolean };

const novoForm = (): Form => ({ valor: "", data: hojeISO(), descricao: "", pessoa: "", obraId: "", encerrar: false });

export default function ControleCaixaView() {
  const { data: sessao } = useSession();
  const somenteLeitura = (sessao?.user as any)?.role === "VISUALIZADOR";

  const [mes, setMes] = useState("");
  const [dados, setDados] = useState<CaixaPrevisao | null>(null);
  const [carregando, setCarregando] = useState(true);
  const [erro, setErro] = useState<string | null>(null);
  const pedido = useRef(0); // descarta resposta antiga se o mês mudou no meio do caminho

  const [forma, setForma] = useState<Forma | null>(null);
  const [form, setForm] = useState<Form>(novoForm);
  const [salvando, setSalvando] = useState(false);
  const [erroForm, setErroForm] = useState<string | null>(null);
  const [erroAcao, setErroAcao] = useState<string | null>(null);
  const [aviso, setAviso] = useState<string | null>(null);

  // o mês inicial é definido no navegador (evita diferença entre servidor e cliente na virada do mês)
  useEffect(() => {
    setMes(mesAtual());
  }, []);

  const carregar = useCallback(async () => {
    if (!mes) return;
    const meu = ++pedido.current;
    setCarregando(true);
    setErro(null);
    try {
      const r = await fetch(`/api/caixa-previsao?mes=${mes}`);
      if (!r.ok) throw new Error(`Não foi possível carregar (erro ${r.status}).`);
      const j = (await r.json()) as CaixaPrevisao;
      if (meu === pedido.current) setDados(j);
    } catch (e) {
      if (meu === pedido.current) setErro(e instanceof Error ? e.message : "Erro ao carregar.");
    } finally {
      if (meu === pedido.current) setCarregando(false);
    }
  }, [mes]);

  useEffect(() => {
    void carregar();
  }, [carregar]);

  function abrirForma(f: Forma) {
    setErroForm(null);
    setErroAcao(null);
    setAviso(null);
    setForm(novoForm());
    setForma(f);
  }

  async function salvar(e: React.FormEvent) {
    e.preventDefault();
    if (!forma) return;
    setErroForm(null);

    const texto = form.valor.trim();
    const valor = Number(texto.replace(",", "."));
    if (texto === "" || !Number.isFinite(valor) || valor <= 0) return setErroForm("Informe um valor maior que zero.");
    if (!/^\d{4}-\d{2}-\d{2}$/.test(form.data)) return setErroForm("Informe a data.");
    if (form.data > hojeISO()) return setErroForm("A data não pode ser no futuro: lance quando o dinheiro entrar ou sair.");
    const descricao = form.descricao.trim();
    const comObra = forma === "ENTRADA" && form.obraId !== "";
    if (!comObra && descricao === "") return setErroForm(forma === "ENTRADA" ? "Descreva a entrada ou escolha a obra." : "Descreva a saída.");

    setSalvando(true);
    try {
      const r = comObra
        ? await enviarJson("/api/recebimentos", "POST", {
            obraId: form.obraId,
            valor,
            data: form.data,
            descricao: descricao || undefined,
            encerrar: form.encerrar,
          })
        : await enviarJson("/api/caixa-movimentos", "POST", {
            tipo: forma,
            valor,
            data: form.data,
            descricao,
            pessoa: form.pessoa.trim() || undefined,
          });
      if (!r.ok) {
        setErroForm(await mensagemDeErro(r));
        return;
      }
      const nomeDaObra = comObra ? dados?.obras.find((o) => o.obraId === form.obraId)?.nome : undefined;
      setAviso(
        `${forma === "ENTRADA" ? "Entrada" : "Saída"} de ${formatBRL(valor)} lançada em ${fmtData(form.data)}${nomeDaObra ? ` (obra “${nomeDaObra}”${form.encerrar ? ", encerrada" : ""})` : ""}.`
      );
      setForma(null);
      const mesDoLancamento = form.data.slice(0, 7);
      if (mesDoLancamento !== mes) setMes(mesDoLancamento); // mostra o mês do lançamento (o efeito recarrega)
      else await carregar();
    } catch {
      setErroForm("Sem conexão com o servidor. Tente de novo.");
    } finally {
      setSalvando(false);
    }
  }

  async function excluir(m: MovimentoCaixa) {
    const extra = m.recebimento
      ? `\n\nA medição lançada junto na obra também será excluída${m.encerrouObra ? " e a obra volta para o “A receber”" : ""}.`
      : "";
    const ok = window.confirm(`Excluir ${m.tipo === "ENTRADA" ? "a entrada" : "a saída"} de ${formatBRL(m.valor)} (${m.descricao}) de ${fmtData(m.data)}?${extra}`);
    if (!ok) return;
    setErroAcao(null);
    setAviso(null);
    try {
      const r = await enviarJson(`/api/caixa-movimentos/${m.id}`, "DELETE");
      if (!r.ok) {
        setErroAcao(await mensagemDeErro(r));
        return;
      }
      setAviso("Lançamento excluído.");
      await carregar();
    } catch {
      setErroAcao("Sem conexão com o servidor. Tente de novo.");
    }
  }

  const resumo = dados?.resumoMes;
  const nEntradas = dados ? dados.movimentos.filter((m) => m.tipo === "ENTRADA").length : 0;
  const nSaidas = dados ? dados.movimentos.filter((m) => m.tipo === "SAIDA").length : 0;
  const colunas = somenteLeitura ? 4 : 5;

  return (
    <div>
      <FiltroMes mes={mes} onChange={setMes} />

      {erro && <p className="mb-4 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">{erro}</p>}
      {!dados && !erro && <p className="text-sm text-neutral-500">Calculando…</p>}

      {dados && resumo && (
        <div className={`transition-opacity ${carregando ? "opacity-60" : ""}`}>
          <div className="mb-4 grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
            <Tile titulo="Caixa hoje" valor={dados.caixaAtual !== null ? formatBRL(dados.caixaAtual) : "—"} sub={subCaixa(dados)} />
            <Tile titulo="Entradas do mês" valor={formatBRL(resumo.entradas)} sub={`${rotuloMes(dados.mesMovimentos)} · ${nEntradas} ${nEntradas === 1 ? "lançamento" : "lançamentos"}`} />
            <Tile titulo="Saídas do mês" valor={formatBRL(resumo.saidas)} sub={`${rotuloMes(dados.mesMovimentos)} · ${nSaidas} ${nSaidas === 1 ? "lançamento" : "lançamentos"}`} />
            <Tile titulo="Resultado do mês" valor={formatBRL(resumo.resultado)} sub="entradas − saídas" />
          </div>

          {!somenteLeitura && (
            <div className="mb-4 space-y-3">
              <div className="flex flex-wrap items-center gap-3">
                <button type="button" onClick={() => abrirForma("ENTRADA")} className="btn-primary px-4 py-2 text-sm">
                  + Entrada
                </button>
                <button type="button" onClick={() => abrirForma("SAIDA")} className="btn-secondary px-4 py-2 text-sm">
                  − Saída
                </button>
              </div>

              {forma && (
                <form onSubmit={salvar} className="card p-4">
                  <h2 className="mb-3 text-sm font-semibold text-fg">{forma === "ENTRADA" ? "Nova entrada" : "Nova saída"}</h2>
                  <div className="flex flex-wrap items-end gap-3">
                    <label className="block">
                      <span className="mb-1 block text-xs text-neutral-500">Valor (R$)</span>
                      <input
                        type="number"
                        step="0.01"
                        min="0"
                        inputMode="decimal"
                        autoFocus
                        value={form.valor}
                        onChange={(e) => setForm({ ...form, valor: e.target.value })}
                        className="pill-field w-40 px-3 py-2 text-sm"
                      />
                    </label>
                    <label className="block">
                      <span className="mb-1 block text-xs text-neutral-500">{forma === "ENTRADA" ? "Entrou em" : "Saiu em"}</span>
                      <input
                        type="date"
                        max={hojeISO()}
                        value={form.data}
                        onChange={(e) => setForm({ ...form, data: e.target.value })}
                        className="pill-field px-3 py-2 text-sm"
                      />
                    </label>
                    {forma === "ENTRADA" && (
                      <label className="block">
                        <span className="mb-1 block text-xs text-neutral-500">Obra (se for recebimento)</span>
                        <select
                          value={form.obraId}
                          onChange={(e) => setForm({ ...form, obraId: e.target.value, encerrar: e.target.value ? form.encerrar : false })}
                          className="pill-field max-w-[260px] px-3 py-2 text-sm"
                        >
                          <option value="">— sem obra —</option>
                          {dados.obras.map((o) => (
                            <option key={o.obraId} value={o.obraId}>
                              {o.nome} · a receber {formatBRL(o.aReceber)}
                            </option>
                          ))}
                        </select>
                      </label>
                    )}
                    <label className="block min-w-[220px] flex-1">
                      <span className="mb-1 block text-xs text-neutral-500">
                        {forma === "ENTRADA" && form.obraId ? "Descrição (opcional)" : "Descrição"}
                      </span>
                      <input
                        type="text"
                        maxLength={200}
                        value={form.descricao}
                        onChange={(e) => setForm({ ...form, descricao: e.target.value })}
                        placeholder={forma === "ENTRADA" ? "ex.: Pix do cliente" : "ex.: Pagamento da contadora"}
                        className="pill-field w-full px-3 py-2 text-sm"
                      />
                    </label>
                    {forma === "SAIDA" && (
                      <label className="block min-w-[180px]">
                        <span className="mb-1 block text-xs text-neutral-500">Para quem (opcional)</span>
                        <input
                          type="text"
                          maxLength={120}
                          value={form.pessoa}
                          onChange={(e) => setForm({ ...form, pessoa: e.target.value })}
                          className="pill-field w-full px-3 py-2 text-sm"
                        />
                      </label>
                    )}
                  </div>
                  {forma === "ENTRADA" && form.obraId && (
                    <label className="mt-3 flex cursor-pointer items-center gap-2 text-sm text-neutral-600">
                      <input type="checkbox" checked={form.encerrar} onChange={(e) => setForm({ ...form, encerrar: e.target.checked })} />
                      Encerrar a obra (marcar como paga — ela sai do “A receber”)
                    </label>
                  )}
                  <p className="mt-2 text-xs text-neutral-500">
                    {forma === "ENTRADA" && form.obraId
                      ? "Com obra: lança a entrada no caixa e uma medição do mesmo valor na obra (o “A receber” diminui)."
                      : forma === "ENTRADA"
                        ? "Sem obra: só lança a entrada no caixa (use para dinheiro que não é de uma obra)."
                        : "Lança a saída no caixa. Os custos das obras continuam na aba Contas a pagar."}
                  </p>
                  <div className="mt-3 flex flex-wrap items-center gap-3">
                    <button type="submit" disabled={salvando} className="btn-primary px-5 py-2 text-sm disabled:opacity-60">
                      {salvando ? "Salvando…" : "Lançar"}
                    </button>
                    <button type="button" onClick={() => setForma(null)} className="btn-ghost px-4 py-2 text-sm">
                      Cancelar
                    </button>
                  </div>
                  {erroForm && <p className="mt-3 text-sm text-red-700">{erroForm}</p>}
                </form>
              )}

              <AtualizarCaixa onSalvo={carregar} />
            </div>
          )}

          {aviso && <p className="mb-4 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-800">{aviso}</p>}
          {erroAcao && <p className="mb-4 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">{erroAcao}</p>}

          <h2 className="mb-2 text-sm font-semibold text-fg">Entradas e saídas — {rotuloMes(dados.mesMovimentos)}</h2>
          <div className="overflow-x-auto card">
            <table className="w-full text-sm">
              <thead className="text-left text-neutral-600">
                <tr>
                  <th className="th-label">Data</th>
                  <th className="th-label">Descrição</th>
                  <th className="th-label text-right">Entrada</th>
                  <th className="th-label text-right">Saída</th>
                  {!somenteLeitura && <th className="th-label"></th>}
                </tr>
              </thead>
              <tbody>
                {dados.movimentos.map((m) => {
                  const situacao = m.contaNoCaixa ? null : m.data > dados.hoje ? "data futura — não conta no caixa" : "já estava no saldo conferido";
                  const resto = [m.recebimento ? null : m.pessoa, m.encerrouObra ? "encerrou a obra" : null, situacao].filter(Boolean).join(" · ");
                  return (
                    <tr key={m.id} className="border-t border-ink-800 align-top">
                      <td className="whitespace-nowrap px-3 py-3 text-neutral-600">{fmtData(m.data)}</td>
                      <td className="px-3 py-3">
                        <span className="text-fg">{m.descricao}</span>
                        {(m.obraId && m.obraNome) || resto ? (
                          <p className="text-xs text-neutral-500">
                            {m.obraId && m.obraNome && (
                              <Link href={`/obras/${m.obraId}`} className="text-brand hover:underline">
                                {m.obraNome}
                              </Link>
                            )}
                            {m.obraId && m.obraNome && resto ? " · " : ""}
                            {resto}
                          </p>
                        ) : null}
                      </td>
                      <td className="px-3 py-3 text-right font-medium text-fg">{m.tipo === "ENTRADA" ? formatBRL(m.valor) : ""}</td>
                      <td className="px-3 py-3 text-right font-medium text-fg">{m.tipo === "SAIDA" ? formatBRL(m.valor) : ""}</td>
                      {!somenteLeitura && (
                        <td className="whitespace-nowrap px-3 py-3 text-right text-xs">
                          <button type="button" onClick={() => void excluir(m)} className="text-red-700 hover:underline">
                            Excluir
                          </button>
                        </td>
                      )}
                    </tr>
                  );
                })}
                {dados.movimentos.length === 0 && (
                  <tr>
                    <td colSpan={colunas} className="px-4 py-8 text-center text-neutral-500">
                      Nenhuma entrada ou saída lançada em {rotuloMes(dados.mesMovimentos)}.
                    </td>
                  </tr>
                )}
              </tbody>
              {dados.movimentos.length > 0 && (
                <tfoot>
                  <tr className="border-t-2 border-ink-700 font-semibold">
                    <td className="px-3 py-3 text-fg" colSpan={2}>
                      TOTAL DO MÊS
                    </td>
                    <td className="px-3 py-3 text-right text-fg">{formatBRL(resumo.entradas)}</td>
                    <td className="px-3 py-3 text-right text-fg">{formatBRL(resumo.saidas)}</td>
                    {!somenteLeitura && <td></td>}
                  </tr>
                </tfoot>
              )}
            </table>
          </div>

          <div className="mt-4 space-y-1 text-xs text-neutral-500">
            <p>
              <strong className="font-medium text-neutral-600">Caixa hoje</strong> = último saldo conferido (botão Atualizar o caixa) + entradas − saídas
              lançadas <em>depois</em> dele. O que foi lançado antes de o saldo ser conferido, ou com data anterior a ele, já está no saldo e não conta de novo.
            </p>
            <p>
              <strong className="font-medium text-neutral-600">Entrada com obra</strong> também lança a medição na obra: o valor entra na receita e sai do
              &ldquo;A receber&rdquo;. Excluir essa entrada exclui a medição junto.
            </p>
            <p>Os lançamentos antigos de Finanças &gt; Caixa (salário, retirada, contabilidade, nota fiscal) não entram nesta conta.</p>
          </div>
        </div>
      )}
    </div>
  );
}
