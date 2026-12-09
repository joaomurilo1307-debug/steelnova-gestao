"use client";

import { Fragment, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { formatBRL, obraStatusLabel } from "@/lib/format";
import type { ItemConta } from "@/lib/contasAPagarTipos";
import type { ObraResultado, ResultadoObras } from "@/lib/resultadoObrasTipos";
import { BASE, COR_CUSTOS, COR_RECEITA, DicaBox, GRADE, Legenda, TINTA, TINTA_2, arredondadoDireita, escala, rotuloEixo, trunca } from "./graficos";
import type { Dica } from "./graficos";
import { Tile, fmtDiaMes, fmtData, mesAtual, rotuloMes, somaMes, useLargura } from "./comum";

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

function fmtHoras(h: number): string {
  return `${h.toLocaleString("pt-BR", { maximumFractionDigits: 2 })} h`;
}

// "2026-12-07" → "seg 07/12"
function fmtDiaSemana(iso: string): string {
  const s = new Date(`${iso}T00:00:00Z`).toLocaleDateString("pt-BR", { weekday: "short", timeZone: "UTC" }).replace(".", "");
  return `${s} ${fmtDiaMes(iso)}`;
}

// ["2026-12-07","2026-12-09"] → "07 e 09/12"; em mais de um mês: "28/11, 02/12 e 07/12"
function listaDias(dias: string[]): string {
  if (dias.length === 0) return "—";
  const mesmoMes = dias.every((d) => d.slice(0, 7) === dias[0].slice(0, 7));
  if (mesmoMes) {
    const nums = dias.map((d) => d.slice(8, 10));
    const lista = nums.length === 1 ? nums[0] : `${nums.slice(0, -1).join(", ")} e ${nums[nums.length - 1]}`;
    return `${lista}/${dias[0].slice(5, 7)}`;
  }
  const todos = dias.map((d) => fmtDiaMes(d));
  return todos.length === 1 ? todos[0] : `${todos.slice(0, -1).join(", ")} e ${todos[todos.length - 1]}`;
}

// ---------- o cálculo por trás dos custos de uma obra ----------

function ListaItens({ itens, vazio }: { itens: ItemConta[]; vazio: string }) {
  if (itens.length === 0) return <p className="text-xs text-neutral-500">{vazio}</p>;
  return (
    <ul className="divide-y divide-ink-800 text-xs">
      {itens.map((it, k) => (
        <li key={`${it.data}-${k}`} className="flex items-start justify-between gap-3 py-1.5">
          <span className="min-w-0">
            <span className="text-neutral-500">{fmtData(it.data)}</span> <span className="text-fg">{it.descricao}</span>
            <span className="block text-neutral-500">
              {[it.categoria, it.local ? `em ${it.local}` : null, it.pessoa, it.previsto ? "valor previsto (sem realizado)" : null, it.abate ? "adiantamento já pago — não soma" : null]
                .filter(Boolean)
                .join(" · ")}
            </span>
          </span>
          <span className={`shrink-0 font-medium ${it.abate ? "text-neutral-400 line-through" : "text-fg"}`}>{formatBRL(it.valor)}</span>
        </li>
      ))}
    </ul>
  );
}

function Titulo({ children }: { children: string }) {
  return <p className="mb-2 text-xs font-semibold uppercase tracking-wide text-neutral-500">{children}</p>;
}

function DetalheCustosObra({ o, descontaAlmoco }: { o: ObraResultado; descontaAlmoco: boolean }) {
  const d = o.detalhe;
  const semCusto = o.custos.total === 0 && d.adiantado === 0;
  const soma = (xs: { valor: number }[]) => xs.reduce((s, x) => s + x.valor, 0);
  return (
    <div className="space-y-5 text-xs">
      <p className="text-neutral-600">
        <span className="font-semibold text-fg">Custos da obra</span> = diárias {formatBRL(o.custos.diarias)} + contratos {formatBRL(o.custos.contratos)} + compras e notas{" "}
        {formatBRL(o.custos.compras)} = <span className="font-semibold text-fg">{formatBRL(o.custos.total)}</span>
      </p>

      {semCusto && <p className="text-neutral-500">Nenhum custo lançado nesta obra no período.</p>}

      {d.diarias.pessoas.length > 0 && (
        <div>
          <Titulo>{`Diárias por pessoa — ${formatBRL(o.custos.diarias)}`}</Titulo>
          <div className="overflow-x-auto">
            <table className="w-full text-xs">
              <thead className="text-left text-neutral-500">
                <tr>
                  <th className="py-1 pr-3 font-medium">Pessoa</th>
                  <th className="py-1 pr-3 text-right font-medium">Dias</th>
                  <th className="py-1 pr-3 text-right font-medium">Horas no ponto</th>
                  <th className="py-1 pr-3 text-right font-medium">Almoço</th>
                  <th className="py-1 pr-3 text-right font-medium">Horas pagas</th>
                  <th className="py-1 pr-3 text-right font-medium">Diária (8 h)</th>
                  <th className="py-1 text-right font-medium">Valor</th>
                </tr>
              </thead>
              <tbody>
                {d.diarias.pessoas.map((p) => (
                  <tr key={p.funcionarioId} className="border-t border-ink-800">
                    <td className="py-1.5 pr-3 text-fg">
                      {p.nome}
                      {p.cargo ? <span className="text-neutral-500"> · {p.cargo}</span> : null}
                      {!p.ativo ? <span className="ml-1 rounded-full bg-neutral-200 px-1.5 py-0.5 text-[10px] text-neutral-600">inativo</span> : null}
                    </td>
                    <td className="py-1.5 pr-3 text-right text-neutral-600">{p.diarias}</td>
                    <td className="py-1.5 pr-3 text-right text-neutral-600">{fmtHoras(p.horasBrutas)}</td>
                    <td className="py-1.5 pr-3 text-right text-neutral-600">{p.horasAlmoco > 0 ? `− ${fmtHoras(p.horasAlmoco)}` : "—"}</td>
                    <td className="py-1.5 pr-3 text-right text-neutral-600">{fmtHoras(p.horasLiquidas)}</td>
                    <td className="py-1.5 pr-3 text-right text-neutral-600">{formatBRL(p.taxaDiaria)}</td>
                    <td className="py-1.5 text-right font-medium text-fg">{formatBRL(p.valor)}</td>
                  </tr>
                ))}
              </tbody>
              <tfoot>
                <tr className="border-t border-ink-700 font-semibold">
                  <td className="py-1.5 pr-3 text-fg">Total</td>
                  <td className="py-1.5 pr-3 text-right text-fg">{o.diariasQtd}</td>
                  <td className="py-1.5 pr-3 text-right text-fg">{fmtHoras(d.diarias.horasBrutas)}</td>
                  <td className="py-1.5 pr-3 text-right text-fg">{d.diarias.horasAlmoco > 0 ? `− ${fmtHoras(d.diarias.horasAlmoco)}` : "—"}</td>
                  <td className="py-1.5 pr-3 text-right text-fg">{fmtHoras(d.diarias.horasLiquidas)}</td>
                  <td className="py-1.5 pr-3"></td>
                  <td className="py-1.5 text-right text-fg">{formatBRL(soma(d.diarias.pessoas))}</td>
                </tr>
              </tfoot>
            </table>
          </div>
          <p className="mt-1 text-neutral-500">
            Valor = horas pagas × diária ÷ 8 h, sem hora extra. {descontaAlmoco ? "Em todo turno que cobre 12h–13h, 1 h de almoço é descontada." : "Sem desconto de almoço."} Dias com
            ponto: {listaDias(d.diarias.dias)}.
          </p>

          <details className="mt-2">
            <summary className="cursor-pointer text-brand hover:underline">
              Ver dia a dia ({d.diarias.linhas.length} {d.diarias.linhas.length === 1 ? "lançamento de ponto" : "lançamentos de ponto"})
            </summary>
            <div className="mt-2 overflow-x-auto">
              <table className="w-full text-xs">
                <thead className="text-left text-neutral-500">
                  <tr>
                    <th className="py-1 pr-3 font-medium">Dia</th>
                    <th className="py-1 pr-3 font-medium">Pessoa</th>
                    <th className="py-1 pr-3 font-medium">Ponto</th>
                    <th className="py-1 pr-3 text-right font-medium">No ponto</th>
                    <th className="py-1 pr-3 text-right font-medium">Almoço</th>
                    <th className="py-1 pr-3 text-right font-medium">Pagas</th>
                    <th className="py-1 pr-3 text-right font-medium">Diária (8 h)</th>
                    <th className="py-1 text-right font-medium">Valor do dia</th>
                  </tr>
                </thead>
                <tbody>
                  {d.diarias.linhas.map((l, k) => (
                    <tr key={`${l.dia}-${l.funcionarioId}-${l.entrada}-${k}`} className="border-t border-ink-800">
                      <td className="whitespace-nowrap py-1.5 pr-3 text-neutral-600">{fmtDiaSemana(l.dia)}</td>
                      <td className="py-1.5 pr-3 text-fg">{l.nome}</td>
                      <td className="whitespace-nowrap py-1.5 pr-3 text-neutral-600">
                        {l.entrada}–{l.saida}
                      </td>
                      <td className="py-1.5 pr-3 text-right text-neutral-600">{fmtHoras(l.horasBrutas)}</td>
                      <td className="py-1.5 pr-3 text-right text-neutral-600">{l.horasAlmoco > 0 ? `− ${fmtHoras(l.horasAlmoco)}` : "—"}</td>
                      <td className="py-1.5 pr-3 text-right text-neutral-600">{fmtHoras(l.horasLiquidas)}</td>
                      <td className="py-1.5 pr-3 text-right text-neutral-600">{formatBRL(l.taxaDiaria)}</td>
                      <td className="py-1.5 text-right font-medium text-fg">{formatBRL(l.valor)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <p className="mt-1 text-neutral-500">
              O total de cada pessoa é somado antes de arredondar; por isso a soma dos dias pode diferir dele em 1 ou 2 centavos.
            </p>
          </details>
        </div>
      )}

      <div className="grid gap-6 lg:grid-cols-2">
        <div>
          <Titulo>{`Contratos (terceiros e valor fixo) — ${formatBRL(o.custos.contratos)}`}</Titulo>
          <ListaItens itens={d.contratos} vazio="Nenhum contrato lançado no período." />
        </div>
        <div>
          <Titulo>{`Compras e notas — ${formatBRL(o.custos.compras)}`}</Titulo>
          {d.categorias.length > 0 && (
            <table className="mb-3 w-full text-xs">
              <thead className="text-left text-neutral-500">
                <tr>
                  <th className="py-1 pr-3 font-medium">Categoria</th>
                  <th className="py-1 pr-3 text-right font-medium">Itens</th>
                  <th className="py-1 text-right font-medium">Valor</th>
                </tr>
              </thead>
              <tbody>
                {d.categorias.map((k) => (
                  <tr key={k.categoria} className="border-t border-ink-800">
                    <td className="py-1.5 pr-3 text-fg">{k.categoria}</td>
                    <td className="py-1.5 pr-3 text-right text-neutral-600">{k.qtd}</td>
                    <td className="py-1.5 text-right font-medium text-fg">{formatBRL(k.valor)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
          <ListaItens itens={d.compras} vazio="Nenhuma compra ou nota com data no período." />
          {d.adiantado > 0 && <p className="mt-2 text-neutral-500">Adiantado a funcionários no período: {formatBRL(d.adiantado)} (já pago; não soma nos custos).</p>}
        </div>
      </div>
    </div>
  );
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
  const [abertas, setAbertas] = useState<Record<string, boolean>>({});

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
                      <th className="th-label"></th>
                    </tr>
                  </thead>
                  <tbody>
                    {dados.obras.map((o) => {
                      const detalhe = detalheCustos(o);
                      const aberta = !!abertas[o.obraId];
                      return (
                        <Fragment key={o.obraId}>
                        <tr className="border-t border-ink-800 align-top">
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
                          <td className="whitespace-nowrap px-3 py-3 text-right text-xs">
                            <button
                              type="button"
                              onClick={() => setAbertas({ ...abertas, [o.obraId]: !aberta })}
                              aria-expanded={aberta}
                              className="text-brand hover:underline"
                            >
                              {aberta ? "Ocultar cálculo" : "Ver o cálculo"}
                            </button>
                          </td>
                        </tr>
                        {aberta && (
                          <tr className="border-t border-ink-800 bg-ink-950/60">
                            <td colSpan={8} className="px-4 py-4">
                              <DetalheCustosObra o={o} descontaAlmoco={dados.descontaAlmoco} />
                              <p className="mt-3 text-xs">
                                <Link href={`/obras/${o.obraId}/diarias`} className="text-brand hover:underline">
                                  Ver no contrato →
                                </Link>
                              </p>
                            </td>
                          </tr>
                        )}
                        </Fragment>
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
                      <td></td>
                    </tr>
                  </tfoot>
                </table>
              </div>

              {acumulado && dados.porMes.length >= 2 && (
                <div className="mt-6 overflow-x-auto card">
                  <h3 className="px-4 pt-4 text-sm font-semibold text-fg">Custos mês a mês</h3>
                  <p className="px-4 pb-2 text-xs text-neutral-500">
                    Cada linha é o total da aba Contas a pagar daquele mês (todas as obras); a soma das linhas é o custo do acumulado.
                  </p>
                  <table className="w-full text-sm">
                    <thead className="text-left text-neutral-600">
                      <tr>
                        <th className="th-label">Mês</th>
                        <th className="th-label text-right">Diárias</th>
                        <th className="th-label text-right">Contratos</th>
                        <th className="th-label text-right">Compras e notas</th>
                        <th className="th-label text-right">Total</th>
                      </tr>
                    </thead>
                    <tbody>
                      {dados.porMes.map((m) => (
                        <tr key={m.mes} className="border-t border-ink-800 align-top">
                          <td className="px-3 py-2.5 text-fg">{rotuloMes(m.mes)}</td>
                          <td className="px-3 py-2.5 text-right text-neutral-600">
                            {m.diarias > 0 ? formatBRL(m.diarias) : "—"}
                            {m.quantidadeDiarias > 0 && (
                              <p className="text-xs text-neutral-500">
                                {m.diasTrabalhados} {m.diasTrabalhados === 1 ? "dia" : "dias"} · {m.quantidadeDiarias} {m.quantidadeDiarias === 1 ? "diária" : "diárias"}
                              </p>
                            )}
                          </td>
                          <td className="px-3 py-2.5 text-right text-neutral-600">{m.contratos > 0 ? formatBRL(m.contratos) : "—"}</td>
                          <td className="px-3 py-2.5 text-right text-neutral-600">{m.compras > 0 ? formatBRL(m.compras) : "—"}</td>
                          <td className="px-3 py-2.5 text-right font-semibold text-fg">{formatBRL(m.total)}</td>
                        </tr>
                      ))}
                    </tbody>
                    <tfoot>
                      <tr className="border-t-2 border-ink-700 font-semibold">
                        <td className="px-3 py-3 text-fg">TOTAL</td>
                        <td className="px-3 py-3 text-right text-fg">{formatBRL(t.custos.diarias)}</td>
                        <td className="px-3 py-3 text-right text-fg">{formatBRL(t.custos.contratos)}</td>
                        <td className="px-3 py-3 text-right text-fg">{formatBRL(t.custos.compras)}</td>
                        <td className="px-3 py-3 text-right text-fg">{formatBRL(t.custos.total)}</td>
                      </tr>
                    </tfoot>
                  </table>
                </div>
              )}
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
              Resultado por obra, que pode diferir daqui. Em cada obra, <em>Ver o cálculo</em> mostra como o custo foi feito: diárias por pessoa e dia a dia,
              contratos e compras item a item.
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
