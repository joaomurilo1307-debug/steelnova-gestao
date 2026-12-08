"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { formatBRL, obraStatusLabel } from "@/lib/format";
import type { ObraResultado, ResultadoObras } from "@/lib/resultadoObrasTipos";
import { BASE, COR_CUSTOS, COR_RECEITA, DicaBox, GRADE, Legenda, TINTA, TINTA_2, arredondadoDireita, escala, rotuloEixo, trunca } from "./graficos";
import type { Dica } from "./graficos";
import { Tile, fmtData, mesAtual, rotuloMes, somaMes, useLargura } from "./comum";

// Relatórios > Custos e receita por obra.
//  - Receita = o que já foi recebido (medições lançadas; obra encerrada conta o contrato inteiro).
//  - Custos = os mesmos da aba Contas a pagar (diárias, contratos e compras), somados mês a mês.
//  - Período: acumulado (tudo o que está lançado) ou um mês. "A receber" é sempre o de hoje.
// Gráfico em SVG puro, medindo a largura do cartão (o texto não encolhe em tela estreita).

function fmtPct(m: number | null): string {
  if (m === null) return "—";
  return `${(m * 100).toLocaleString("pt-BR", { maximumFractionDigits: 1 })}%`;
}

function detalheCustos(o: ObraResultado): string {
  const partes: string[] = [];
  if (o.custos.diarias > 0) partes.push(`diárias ${formatBRL(o.custos.diarias)}`);
  if (o.custos.contratos > 0) partes.push(`contratos ${formatBRL(o.custos.contratos)}`);
  if (o.custos.compras > 0) partes.push(`compras ${formatBRL(o.custos.compras)}`);
  return partes.join(" · ");
}

// ---------- gráfico: receita × custos por obra ----------

function BarrasReceitaCusto({ obras }: { obras: ObraResultado[] }) {
  const wrapRef = useRef<HTMLDivElement>(null);
  const L = useLargura(wrapRef);
  const [dica, setDica] = useState<Dica | null>(null);
  const [foco, setFoco] = useState<string | null>(null);

  const ESQ = Math.min(190, Math.max(96, Math.round(L * 0.34))); // área dos nomes das obras
  const DIR = 96; // área do valor escrito à direita da barra
  const TOPO = 6;
  const LINHA = 46;
  const ESPESSURA = 14;
  const VAO = 3;
  const EIXO = 30;
  const largBarra = Math.max(60, L - ESQ - DIR);
  const maxV = Math.max(...obras.map((o) => Math.max(o.receita, o.custos.total)), 0);
  const esc = escala(maxV, largBarra < 200 ? 2 : largBarra < 320 ? 3 : 4);
  const altura = TOPO + obras.length * LINHA + EIXO;
  const xv = (v: number) => ESQ + (v / esc.topo) * largBarra;
  const maxChars = Math.max(8, Math.floor((ESQ - 14) / 6.5));

  function abrir(cx: number, cy: number, o: ObraResultado) {
    const r = wrapRef.current?.getBoundingClientRect();
    if (!r) return;
    setDica({
      x: cx - r.left,
      y: cy - r.top,
      w: r.width,
      titulo: o.nome,
      linhas: [
        { cor: COR_RECEITA, nome: "Receita", valor: formatBRL(o.receita) },
        { cor: COR_CUSTOS, nome: "Custos", valor: formatBRL(o.custos.total) },
        { cor: null, nome: "Resultado", valor: formatBRL(o.resultado) },
      ],
    });
  }

  return (
    <div>
      <Legenda
        itens={[
          { nome: "Receita (recebido)", cor: COR_RECEITA },
          { nome: "Custos (diárias, contratos e compras)", cor: COR_CUSTOS },
        ]}
      />
      <div ref={wrapRef} className="relative">
        <svg
          width={L}
          height={altura}
          viewBox={`0 0 ${L} ${altura}`}
          className="block h-auto max-w-full"
          role="img"
          aria-label="Receita e custos por obra, em barras lado a lado. Os mesmos valores estão na tabela abaixo."
        >
          {esc.marcas.map((t) => (
            <g key={t}>
              <line x1={xv(t)} x2={xv(t)} y1={TOPO} y2={TOPO + obras.length * LINHA} stroke={t === 0 ? BASE : GRADE} strokeWidth={1} />
              <text x={xv(t)} y={altura - 10} textAnchor="middle" fontSize={11} fill={TINTA_2}>
                {rotuloEixo(t)}
              </text>
            </g>
          ))}
          {obras.map((o, i) => {
            const y0 = TOPO + i * LINHA;
            const yTopo = y0 + (LINHA - (2 * ESPESSURA + VAO)) / 2;
            const barras = [
              { chave: "receita", valor: o.receita, cor: COR_RECEITA, y: yTopo },
              { chave: "custos", valor: o.custos.total, cor: COR_CUSTOS, y: yTopo + ESPESSURA + VAO },
            ];
            return (
              <g key={o.obraId}>
                <text x={ESQ - 10} y={y0 + LINHA / 2} textAnchor="end" dominantBaseline="middle" fontSize={12} fill={TINTA}>
                  {trunca(o.nome, maxChars)}
                </text>
                {barras.map((b) => {
                  const larg = Math.max(0, xv(b.valor) - ESQ);
                  return (
                    <g key={b.chave}>
                      {larg > 0 && <path d={arredondadoDireita(ESQ, b.y, larg, ESPESSURA, 4)} fill={b.cor} />}
                      <text x={ESQ + larg + 6} y={b.y + ESPESSURA / 2} dominantBaseline="middle" fontSize={11} fill={TINTA}>
                        {formatBRL(b.valor)}
                      </text>
                    </g>
                  );
                })}
                {/* área sensível: a linha inteira da obra (maior que as barras) */}
                <rect
                  x={0}
                  y={y0}
                  width={L}
                  height={LINHA}
                  fill="transparent"
                  stroke={foco === o.obraId ? TINTA : "none"}
                  strokeWidth={foco === o.obraId ? 2 : 0}
                  tabIndex={0}
                  role="img"
                  aria-label={`${o.nome}: receita ${formatBRL(o.receita)}, custos ${formatBRL(o.custos.total)}, resultado ${formatBRL(o.resultado)}`}
                  style={{ outline: "none" }}
                  onMouseMove={(e) => abrir(e.clientX, e.clientY, o)}
                  onMouseLeave={() => setDica(null)}
                  onFocus={(e) => {
                    setFoco(o.obraId);
                    const r = e.currentTarget.getBoundingClientRect();
                    abrir(r.left + r.width / 2, r.top, o);
                  }}
                  onBlur={() => {
                    setFoco(null);
                    setDica(null);
                  }}
                />
              </g>
            );
          })}
        </svg>
        {dica && <DicaBox dica={dica} />}
      </div>
    </div>
  );
}

// ---------- tela ----------

export default function ResultadoObrasView() {
  const [modo, setModo] = useState<"tudo" | "mes">("tudo");
  const [mes, setMes] = useState("");
  const [descontaAlmoco, setDescontaAlmoco] = useState(true);
  const [dados, setDados] = useState<ResultadoObras | null>(null);
  const [carregando, setCarregando] = useState(true);
  const [erro, setErro] = useState<string | null>(null);

  // o mês inicial é definido no navegador (evita diferença entre servidor e cliente na virada do mês)
  useEffect(() => {
    setMes(mesAtual());
  }, []);

  useEffect(() => {
    if (modo === "mes" && !mes) return;
    let cancelado = false;
    setCarregando(true);
    setErro(null);
    fetch(`/api/resultado-obras?mes=${modo === "mes" ? mes : "tudo"}&almoco=${descontaAlmoco ? 1 : 0}`)
      .then(async (r) => {
        if (!r.ok) throw new Error(`Não foi possível carregar (erro ${r.status}).`);
        return (await r.json()) as ResultadoObras;
      })
      .then((j) => {
        if (!cancelado) setDados(j);
      })
      .catch((e: Error) => {
        if (!cancelado) setErro(e.message);
      })
      .finally(() => {
        if (!cancelado) setCarregando(false);
      });
    return () => {
      cancelado = true;
    };
  }, [modo, mes, descontaAlmoco]);

  const t = dados?.totais;
  const acumulado = dados?.periodo === "tudo";

  return (
    <div>
      {/* uma única linha de filtros, acima de tudo o que ela controla */}
      <div className="mb-6 flex flex-wrap items-center gap-3">
        <div className="flex items-center gap-1" role="group" aria-label="Período do relatório">
          <button
            type="button"
            onClick={() => setModo("tudo")}
            aria-pressed={modo === "tudo"}
            className={`${modo === "tudo" ? "btn-primary" : "btn-secondary"} px-4 py-2 text-sm`}
          >
            Acumulado
          </button>
          <button
            type="button"
            onClick={() => setModo("mes")}
            aria-pressed={modo === "mes"}
            className={`${modo === "mes" ? "btn-primary" : "btn-secondary"} px-4 py-2 text-sm`}
          >
            Um mês
          </button>
        </div>
        {modo === "mes" && (
          <>
            <div className="flex items-center gap-1">
              <button type="button" onClick={() => mes && setMes(somaMes(mes, -1))} className="btn-secondary px-3 py-2 text-sm" aria-label="Mês anterior">
                ‹
              </button>
              <input
                type="month"
                value={mes}
                onChange={(e) => e.target.value && setMes(e.target.value)}
                className="pill-field px-3 py-2 text-sm"
                aria-label="Mês do relatório"
              />
              <button type="button" onClick={() => mes && setMes(somaMes(mes, 1))} className="btn-secondary px-3 py-2 text-sm" aria-label="Próximo mês">
                ›
              </button>
            </div>
            <button type="button" onClick={() => setMes(mesAtual())} className="btn-ghost px-3 py-2 text-sm">
              Este mês
            </button>
          </>
        )}
        <label className="ml-auto flex cursor-pointer items-center gap-2 text-sm text-neutral-600">
          <input type="checkbox" checked={descontaAlmoco} onChange={(e) => setDescontaAlmoco(e.target.checked)} />
          Descontar 1 h de almoço (turno que cobre 12h–13h)
        </label>
      </div>

      {erro && <p className="mb-4 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">{erro}</p>}
      {!dados && !erro && <p className="text-sm text-neutral-500">Calculando…</p>}

      {dados && t && (
        <div className={`transition-opacity ${carregando ? "opacity-60" : ""}`}>
          <h2 className="mb-3 text-sm font-semibold text-fg">{acumulado ? "Acumulado — tudo o que está lançado" : rotuloMes(dados.periodo)}</h2>

          <div className="mb-6 grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
            <Tile titulo="Receita" valor={formatBRL(t.receita)} sub={acumulado ? "recebido das obras até hoje" : "recebido no mês"} cor={COR_RECEITA} />
            <Tile
              titulo="Custos"
              valor={formatBRL(t.custos.total)}
              sub={`${dados.obras.length} ${dados.obras.length === 1 ? "obra" : "obras"} · diárias, contratos e compras`}
              cor={COR_CUSTOS}
            />
            <Tile
              titulo="Resultado"
              valor={formatBRL(t.resultado)}
              sub={t.margem !== null ? `margem de ${fmtPct(t.margem)} sobre a receita` : "sem receita no período"}
            />
            <Tile
              titulo="A receber das obras"
              valor={formatBRL(t.aReceber)}
              sub={t.seReceberTudo !== null ? `se receber tudo, o resultado fica em ${formatBRL(t.seReceberTudo)}` : "hoje, contrato − medido"}
            />
          </div>

          {dados.obras.length === 0 ? (
            <div className="rounded-xl border border-dashed border-ink-700 p-10 text-center text-sm text-neutral-600">
              Nenhuma obra com receita ou custo {acumulado ? "lançados" : `em ${rotuloMes(dados.periodo)}`}. A receita vem das medições e dos recebimentos
              (Caixa e previsão e Controle de caixa); os custos, do ponto, dos custos e dos desembolsos da obra.
            </div>
          ) : (
            <>
              <div className="mb-6 card min-w-0 p-4">
                <h3 className="mb-3 text-sm font-semibold text-fg">Receita × custos por obra</h3>
                {dados.obras.length >= 2 ? (
                  <BarrasReceitaCusto obras={dados.obras} />
                ) : (
                  <p className="py-6 text-center text-sm text-neutral-500">
                    Só uma obra tem receita ou custo neste período ({dados.obras[0].nome}) — os valores estão nos cartões e na tabela abaixo.
                  </p>
                )}
              </div>

              <div className="overflow-x-auto card">
                <table className="w-full text-sm">
                  <thead className="text-left text-neutral-600">
                    <tr>
                      <th className="th-label">Obra</th>
                      <th className="th-label text-right">Contrato</th>
                      <th className="th-label text-right">Receita</th>
                      <th className="th-label text-right">A receber</th>
                      <th className="th-label text-right">Custos</th>
                      <th className="th-label text-right">Resultado</th>
                      <th className="th-label text-right">Margem</th>
                    </tr>
                  </thead>
                  <tbody>
                    {dados.obras.map((o) => {
                      const detalhe = detalheCustos(o);
                      return (
                        <tr key={o.obraId} className="border-t border-ink-800 align-top">
                          <td className="px-3 py-3">
                            <Link href={`/obras/${o.obraId}`} className="font-medium text-brand hover:underline">
                              {o.nome}
                            </Link>
                            <p className="text-xs text-neutral-500">
                              {o.cliente} · {obraStatusLabel(o.status)}
                              {o.pagaEm ? ` · paga em ${fmtData(o.pagaEm)}` : ""}
                            </p>
                          </td>
                          <td className="px-3 py-3 text-right text-neutral-600">{o.contrato > 0 ? formatBRL(o.contrato) : "—"}</td>
                          <td className="px-3 py-3 text-right text-neutral-600">{o.receita > 0 ? formatBRL(o.receita) : "—"}</td>
                          <td className="px-3 py-3 text-right text-neutral-600">{o.aReceber > 0 ? formatBRL(o.aReceber) : "—"}</td>
                          <td className="px-3 py-3 text-right">
                            <span className="text-neutral-600">{o.custos.total > 0 ? formatBRL(o.custos.total) : "—"}</span>
                            {detalhe && <p className="text-xs text-neutral-500">{detalhe}</p>}
                          </td>
                          <td className={`px-3 py-3 text-right font-semibold ${o.resultado < 0 ? "text-red-700" : "text-fg"}`}>
                            {formatBRL(o.resultado)}
                            {o.seReceberTudo !== null && (
                              <p className="text-xs font-normal text-neutral-500">se receber tudo: {formatBRL(o.seReceberTudo)}</p>
                            )}
                          </td>
                          <td className="px-3 py-3 text-right text-neutral-600">{fmtPct(o.margem)}</td>
                        </tr>
                      );
                    })}
                  </tbody>
                  <tfoot>
                    <tr className="border-t-2 border-ink-700 font-semibold">
                      <td className="px-3 py-3 text-fg">TOTAL</td>
                      <td className="px-3 py-3 text-right text-fg">{formatBRL(t.contrato)}</td>
                      <td className="px-3 py-3 text-right text-fg">{formatBRL(t.receita)}</td>
                      <td className="px-3 py-3 text-right text-fg">{formatBRL(t.aReceber)}</td>
                      <td className="px-3 py-3 text-right text-fg">{formatBRL(t.custos.total)}</td>
                      <td className={`px-3 py-3 text-right ${t.resultado < 0 ? "text-red-700" : "text-fg"}`}>{formatBRL(t.resultado)}</td>
                      <td className="px-3 py-3 text-right text-fg">{fmtPct(t.margem)}</td>
                    </tr>
                  </tfoot>
                </table>
              </div>
            </>
          )}

          <div className="mt-4 space-y-1 text-xs text-neutral-500">
            <p>
              <strong className="font-medium text-neutral-600">Receita</strong> = o que já foi recebido: medições lançadas na obra (o botão Receber e a entrada
              com obra criam a medição). Obra <em>encerrada</em> conta o contrato inteiro como recebido. <strong className="font-medium text-neutral-600">A receber</strong>{" "}
              = contrato − medido, de hoje (não muda com o período).
            </p>
            <p>
              <strong className="font-medium text-neutral-600">Custos</strong> = os mesmos da aba Contas a pagar: diárias do ponto (
              {dados?.descontaAlmoco ? "com 1 h de almoço descontada" : "sem desconto de almoço"}), contratos (terceiros e valor fixo) e compras e notas.
              Ficam de fora: materiais do estoque, custos indiretos, depreciação, imposto e despesas da empresa — o resultado completo está em Finanças &gt;
              Resultado por obra, que pode diferir daqui.
            </p>
            <p>
              <strong className="font-medium text-neutral-600">Resultado</strong> = receita − custos; <strong className="font-medium text-neutral-600">margem</strong>{" "}
              = resultado ÷ receita. No acumulado, &ldquo;se receber tudo&rdquo; soma o que ainda falta receber.
            </p>
          </div>
        </div>
      )}
    </div>
  );
}
