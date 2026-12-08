"use client";

import { Fragment, useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useSession } from "next-auth/react";
import { formatBRL, obraStatusLabel } from "@/lib/format";
import type { CaixaPrevisao, ObraReceber } from "@/lib/caixaPrevisaoTipos";
import AtualizarCaixa from "./AtualizarCaixa";
import { enviarJson, mensagemDeErro, subCaixa } from "./caixaUi";
import { Tile, fmtData, hojeISO, rotuloMes } from "./comum";

// Relatórios > Caixa e previsão — o caixa de hoje, o que falta receber das obras e as contas do mês.
//  - Caixa hoje = último "Saldo em caixa" conferido + entradas − saídas lançadas depois dele (aba Controle de caixa).
//  - "Encerrar" marca a obra como paga: ela sai do "A receber" e vai para "Obras pagas". Se informar o valor recebido, também
//    lança a entrada no caixa e a medição na obra (numa só ação). "Receber parte" lança o valor sem encerrar.

function fmtQuando(iso: string): string {
  const d = new Date(iso);
  return d.toLocaleString("pt-BR", { day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit" });
}

type Acao = { obraId: string; valor: string; data: string; descricao: string; encerrar: boolean };

function explicacao(valorTxt: string, encerrar: boolean): string {
  const v = valorTxt.trim() === "" ? 0 : Number(valorTxt.replace(",", "."));
  if (Number.isFinite(v) && v > 0) {
    return `Vai lançar uma entrada de ${formatBRL(v)} no caixa e uma medição do mesmo valor na obra${encerrar ? ", e marcar a obra como paga" : ""}.`;
  }
  if (encerrar) return "Sem valor: só marca a obra como paga, sem lançar entrada no caixa (use quando esse dinheiro já está no saldo do caixa).";
  return "Informe o valor recebido.";
}

export default function CaixaPrevisaoView() {
  const { data: sessao } = useSession();
  const somenteLeitura = (sessao?.user as any)?.role === "VISUALIZADOR";

  const [dados, setDados] = useState<CaixaPrevisao | null>(null);
  const [carregando, setCarregando] = useState(true);
  const [erro, setErro] = useState<string | null>(null);

  const [acao, setAcao] = useState<Acao | null>(null);
  const [salvando, setSalvando] = useState(false);
  const [erroForm, setErroForm] = useState<string | null>(null);
  const [erroAcao, setErroAcao] = useState<string | null>(null);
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

  function abrir(o: ObraReceber, encerrar: boolean) {
    setErroForm(null);
    setErroAcao(null);
    setAviso(null);
    setAcao({ obraId: o.obraId, valor: encerrar && o.aReceber > 0 ? String(o.aReceber) : "", data: hojeISO(), descricao: "", encerrar });
  }

  async function confirmar(e: React.FormEvent, o: ObraReceber) {
    e.preventDefault();
    if (!acao) return;
    setErroForm(null);

    const texto = acao.valor.trim();
    const valor = texto === "" ? 0 : Number(texto.replace(",", "."));
    if (!Number.isFinite(valor) || valor < 0) return setErroForm("Informe um valor válido (zero ou mais).");
    if (valor === 0 && !acao.encerrar) return setErroForm("Informe o valor recebido ou marque “Encerrar a obra”.");
    if (!/^\d{4}-\d{2}-\d{2}$/.test(acao.data)) return setErroForm("Informe a data do recebimento.");
    if (acao.data > hojeISO()) return setErroForm("A data não pode ser no futuro.");
    if (valor > o.aReceber + 0.005) {
      const segue = window.confirm(`O valor (${formatBRL(valor)}) é maior que o que falta receber (${formatBRL(o.aReceber)}). Lançar mesmo assim?`);
      if (!segue) return;
    }

    setSalvando(true);
    try {
      const descricao = acao.descricao.trim();
      const r =
        valor > 0
          ? await enviarJson("/api/recebimentos", "POST", {
              obraId: o.obraId,
              valor,
              data: acao.data,
              descricao: descricao || undefined,
              encerrar: acao.encerrar,
            })
          : await enviarJson(`/api/obras/${o.obraId}/paga`, "PUT", { data: acao.data });
      if (!r.ok) {
        setErroForm(await mensagemDeErro(r));
        return;
      }
      setAcao(null);
      setAviso(
        valor > 0
          ? `Recebido ${formatBRL(valor)} de “${o.nome}” em ${fmtData(acao.data)}${acao.encerrar ? " — obra encerrada" : ""}.`
          : `“${o.nome}” marcada como paga em ${fmtData(acao.data)}.`
      );
      await carregar();
    } catch {
      setErroForm("Sem conexão com o servidor. Tente de novo.");
    } finally {
      setSalvando(false);
    }
  }

  async function reabrir(o: ObraReceber) {
    if (!window.confirm(`Reabrir “${o.nome}”? Ela volta para o “A receber” (nenhum lançamento é apagado).`)) return;
    setErroAcao(null);
    setAviso(null);
    try {
      const r = await enviarJson(`/api/obras/${o.obraId}/paga`, "DELETE");
      if (!r.ok) {
        setErroAcao(await mensagemDeErro(r));
        return;
      }
      setAviso(`“${o.nome}” voltou para o “A receber”.`);
      await carregar();
    } catch {
      setErroAcao("Sem conexão com o servidor. Tente de novo.");
    }
  }

  const t = dados?.totais;
  const colunas = somenteLeitura ? 4 : 5;

  return (
    <div>
      {erro && <p className="mb-4 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">{erro}</p>}
      {!dados && !erro && <p className="text-sm text-neutral-500">Calculando…</p>}

      {dados && t && (
        <div className={`transition-opacity ${carregando ? "opacity-60" : ""}`}>
          <div className="mb-4 grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
            <Tile titulo="Caixa hoje" valor={dados.caixaAtual !== null ? formatBRL(dados.caixaAtual) : "—"} sub={subCaixa(dados)} />
            <Tile titulo="A receber das obras" valor={formatBRL(t.aReceber)} sub="contrato − medido, antes do desconto da nota" />
            <Tile
              titulo="Contas do mês"
              valor={formatBRL(dados.contasDoMes.total)}
              sub={`${rotuloMes(dados.mes)} · diárias, contratos e compras`}
            />
            <Tile titulo="Saldo possível" valor={t.saldo !== null ? formatBRL(t.saldo) : "—"} sub="caixa + a receber − contas do mês" />
          </div>

          {!somenteLeitura && (
            <div className="mb-4">
              <AtualizarCaixa onSalvo={carregar} />
            </div>
          )}

          {aviso && <p className="mb-4 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-800">{aviso}</p>}
          {erroAcao && <p className="mb-4 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">{erroAcao}</p>}

          <h2 className="mb-2 text-sm font-semibold text-fg">A receber por obra</h2>
          <div className="mb-6 overflow-x-auto card">
            <table className="w-full text-sm">
              <thead className="text-left text-neutral-600">
                <tr>
                  <th className="th-label">Obra</th>
                  <th className="th-label text-right">Contrato</th>
                  <th className="th-label text-right">Medido</th>
                  <th className="th-label text-right">A receber</th>
                  {!somenteLeitura && <th className="th-label"></th>}
                </tr>
              </thead>
              <tbody>
                {dados.obras.map((o) => {
                  const aberta = acao?.obraId === o.obraId;
                  return (
                    <Fragment key={o.obraId}>
                      <tr className="border-t border-ink-800">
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
                        {!somenteLeitura && (
                          <td className="whitespace-nowrap px-3 py-3 text-right text-xs">
                            <button type="button" onClick={() => abrir(o, true)} className="btn-secondary px-3 py-1.5 text-xs">
                              Encerrar
                            </button>
                            <button type="button" onClick={() => abrir(o, false)} className="ml-3 text-brand hover:underline">
                              Receber parte
                            </button>
                          </td>
                        )}
                      </tr>
                      {aberta && acao && (
                        <tr className="border-t border-ink-800 bg-ink-950/60">
                          <td colSpan={colunas} className="px-4 py-4">
                            <form onSubmit={(e) => void confirmar(e, o)}>
                              <h3 className="mb-3 text-sm font-semibold text-fg">
                                {acao.encerrar ? "Encerrar" : "Receber"} — {o.nome}
                              </h3>
                              <div className="flex flex-wrap items-end gap-3">
                                <label className="block">
                                  <span className="mb-1 block text-xs text-neutral-500">Valor recebido agora (R$)</span>
                                  <input
                                    type="number"
                                    step="0.01"
                                    min="0"
                                    inputMode="decimal"
                                    autoFocus
                                    value={acao.valor}
                                    onChange={(e) => setAcao({ ...acao, valor: e.target.value })}
                                    className="pill-field w-44 px-3 py-2 text-sm"
                                  />
                                </label>
                                <label className="block">
                                  <span className="mb-1 block text-xs text-neutral-500">Recebido em</span>
                                  <input
                                    type="date"
                                    max={hojeISO()}
                                    value={acao.data}
                                    onChange={(e) => setAcao({ ...acao, data: e.target.value })}
                                    className="pill-field px-3 py-2 text-sm"
                                  />
                                </label>
                                <label className="block min-w-[220px] flex-1">
                                  <span className="mb-1 block text-xs text-neutral-500">Descrição (opcional)</span>
                                  <input
                                    type="text"
                                    maxLength={200}
                                    value={acao.descricao}
                                    onChange={(e) => setAcao({ ...acao, descricao: e.target.value })}
                                    placeholder="ex.: Pix da última parcela"
                                    className="pill-field w-full px-3 py-2 text-sm"
                                  />
                                </label>
                              </div>
                              <label className="mt-3 flex cursor-pointer items-center gap-2 text-sm text-neutral-600">
                                <input type="checkbox" checked={acao.encerrar} onChange={(e) => setAcao({ ...acao, encerrar: e.target.checked })} />
                                Encerrar a obra (marcar como paga — ela sai do “A receber”)
                              </label>
                              <p className="mt-2 text-xs text-neutral-500">{explicacao(acao.valor, acao.encerrar)}</p>
                              <div className="mt-3 flex flex-wrap items-center gap-3">
                                <button type="submit" disabled={salvando} className="btn-primary px-5 py-2 text-sm disabled:opacity-60">
                                  {salvando ? "Salvando…" : "Confirmar"}
                                </button>
                                <button type="button" onClick={() => setAcao(null)} className="btn-ghost px-4 py-2 text-sm">
                                  Cancelar
                                </button>
                              </div>
                              {erroForm && <p className="mt-3 text-sm text-red-700">{erroForm}</p>}
                            </form>
                          </td>
                        </tr>
                      )}
                    </Fragment>
                  );
                })}
                {dados.obras.length === 0 && (
                  <tr>
                    <td colSpan={colunas} className="px-4 py-8 text-center text-neutral-500">
                      Nenhuma obra com valor a receber lançado.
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
                    {!somenteLeitura && <td></td>}
                  </tr>
                </tfoot>
              )}
            </table>
          </div>

          {dados.obrasPagas.length > 0 && (
            <>
              <h2 className="mb-2 text-sm font-semibold text-fg">Obras pagas (encerradas)</h2>
              <div className="mb-6 overflow-x-auto card">
                <table className="w-full text-sm">
                  <thead className="text-left text-neutral-600">
                    <tr>
                      <th className="th-label">Obra</th>
                      <th className="th-label text-right">Contrato</th>
                      <th className="th-label text-right">Medido</th>
                      <th className="th-label">Paga em</th>
                      {!somenteLeitura && <th className="th-label"></th>}
                    </tr>
                  </thead>
                  <tbody>
                    {dados.obrasPagas.map((o) => (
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
                        <td className="px-3 py-3 text-neutral-600">{o.pagaEm ? fmtData(o.pagaEm) : "—"}</td>
                        {!somenteLeitura && (
                          <td className="whitespace-nowrap px-3 py-3 text-right text-xs">
                            <button type="button" onClick={() => void reabrir(o)} className="text-brand hover:underline">
                              Reabrir
                            </button>
                          </td>
                        )}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </>
          )}

          <h2 className="mb-2 text-sm font-semibold text-fg">Saldos conferidos do caixa (histórico)</h2>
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
              <strong className="font-medium text-neutral-600">Caixa hoje</strong> = último saldo conferido + entradas − saídas lançadas depois dele na aba
              Controle de caixa.
            </p>
            <p>
              <strong className="font-medium text-neutral-600">A receber</strong> = valor do contrato − medições lançadas na obra, sem descontar imposto da
              nota. Obra com contrato zerado e sem medição não aparece. <strong className="font-medium text-neutral-600">Encerrar</strong> só marca a obra
              como paga: o status e o contrato dela não mudam, e dá para reabrir.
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
