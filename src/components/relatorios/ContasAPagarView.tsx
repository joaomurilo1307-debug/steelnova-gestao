"use client";

import { Fragment, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { formatBRL, obraStatusLabel } from "@/lib/format";
import type { ContasAPagar, DiaConta, ItemConta, ObraConta } from "@/lib/contasAPagarTipos";

// Relatórios > Contas a pagar — custos do mês por obra: diárias, contratos (terceiros) e compras/notas.
// Gráficos em SVG puro (o projeto não tem biblioteca de gráfico). Cores: slots 1–3 da paleta categórica
// validada (azul, laranja, verde-água), sobre fundo branco; o texto usa as tintas do app, nunca a cor da série.

const COR_DIARIAS = "#257de0";
const COR_CONTRATOS = "#f47230";
const COR_COMPRAS = "#00b894";
const TINTA = "#211C16";
const TINTA_2 = "#6B6459";
const GRADE = "#e7e7e7";
const BASE = "#c2c2c2";

type SerieChave = "diarias" | "contratos" | "compras";
const SERIES: { chave: SerieChave; nome: string; cor: string }[] = [
  { chave: "diarias", nome: "Diárias", cor: COR_DIARIAS },
  { chave: "contratos", nome: "Contratos (terceiros e fixos)", cor: COR_CONTRATOS },
  { chave: "compras", nome: "Compras e notas", cor: COR_COMPRAS },
];

// ---------- utilidades ----------

function mesAtual(): string {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
}

function somaMes(mes: string, delta: number): string {
  const [a, m] = mes.split("-").map(Number);
  const d = new Date(Date.UTC(a, m - 1 + delta, 1));
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, "0")}`;
}

function rotuloMes(mes: string): string {
  const [a, m] = mes.split("-").map(Number);
  const s = new Date(Date.UTC(a, m - 1, 1)).toLocaleDateString("pt-BR", { month: "long", year: "numeric", timeZone: "UTC" });
  return s.charAt(0).toUpperCase() + s.slice(1);
}

function fmtDiaMes(iso: string): string {
  return `${iso.slice(8, 10)}/${iso.slice(5, 7)}`;
}

function fmtDiaSemana(iso: string): string {
  return new Date(`${iso}T00:00:00Z`).toLocaleDateString("pt-BR", { weekday: "short", day: "2-digit", month: "2-digit", timeZone: "UTC" });
}

// ["2026-12-07","2026-12-09"] → "07 e 09/12"
function listaDias(dias: string[]): string {
  if (dias.length === 0) return "—";
  const nums = dias.map((d) => d.slice(8, 10));
  const lista = nums.length === 1 ? nums[0] : `${nums.slice(0, -1).join(", ")} e ${nums[nums.length - 1]}`;
  return `${lista}/${dias[0].slice(5, 7)}`;
}

function fmtHoras(h: number): string {
  return `${h.toLocaleString("pt-BR", { maximumFractionDigits: 2 })} h`;
}

function trunca(s: string, n: number): string {
  return s.length > n ? `${s.slice(0, n - 1)}…` : s;
}

function rotuloEixo(v: number): string {
  return v >= 10000 ? `R$ ${(v / 1000).toLocaleString("pt-BR")} mil` : `R$ ${v.toLocaleString("pt-BR")}`;
}

// escala "redonda" (1, 2, 5 × 10^k) com ~n marcas
function escala(max: number, n: number): { topo: number; marcas: number[] } {
  if (!(max > 0)) return { topo: 1, marcas: [0, 1] };
  const bruto = max / n;
  const pot = Math.pow(10, Math.floor(Math.log10(bruto)));
  const f = bruto / pot;
  const base = f <= 1 ? 1 : f <= 2 ? 2 : f <= 5 ? 5 : 10;
  const passo = base * pot;
  const topo = Math.ceil(max / passo - 1e-9) * passo;
  const marcas: number[] = [];
  for (let v = 0; v <= topo + passo / 2; v += passo) marcas.push(Math.round(v * 100) / 100);
  return { topo, marcas };
}

// barra com os cantos da DIREITA arredondados (a esquerda, no eixo, fica reta)
function arredondadoDireita(x: number, y: number, w: number, h: number, r: number): string {
  const rr = Math.min(r, w, h / 2);
  return `M${x},${y} H${x + w - rr} Q${x + w},${y} ${x + w},${y + rr} V${y + h - rr} Q${x + w},${y + h} ${x + w - rr},${y + h} H${x} Z`;
}

// ---------- peças ----------

type Dica = {
  x: number;
  y: number;
  w: number; // largura do gráfico no momento (para não sair da tela)
  titulo: string;
  linhas: { cor: string | null; nome: string; valor: string }[];
};

function DicaBox({ dica }: { dica: Dica }) {
  const abaixo = dica.y < 90;
  const esq = Math.min(Math.max(dica.x, 100), Math.max(dica.w - 100, 100));
  return (
    <div
      className="pointer-events-none absolute z-10 min-w-[170px] rounded-lg border border-ink-700 bg-white px-3 py-2 text-xs shadow-lg"
      style={{ left: esq, top: dica.y, transform: abaixo ? "translate(-50%, 14px)" : "translate(-50%, calc(-100% - 12px))" }}
      role="status"
    >
      <p className="mb-1 font-medium text-neutral-600">{dica.titulo}</p>
      {dica.linhas.map((l) => (
        <p key={l.nome} className="flex items-center justify-between gap-4 leading-5">
          <span className="flex items-center gap-1.5 text-neutral-600">
            {l.cor && <span className="inline-block h-0.5 w-3" style={{ backgroundColor: l.cor }} />}
            {l.nome}
          </span>
          <span className="font-semibold text-fg">{l.valor}</span>
        </p>
      ))}
    </div>
  );
}

function Legenda({ itens }: { itens: { nome: string; cor: string; linha?: boolean }[] }) {
  return (
    <ul className="mb-2 flex flex-wrap gap-x-4 gap-y-1 text-xs text-neutral-600">
      {itens.map((i) => (
        <li key={i.nome} className="flex items-center gap-1.5">
          <span className={i.linha ? "inline-block h-0.5 w-4" : "inline-block h-2.5 w-2.5 rounded-sm"} style={{ backgroundColor: i.cor }} />
          {i.nome}
        </li>
      ))}
    </ul>
  );
}

function Tile({ titulo, valor, sub, cor }: { titulo: string; valor: string; sub?: string; cor?: string }) {
  return (
    <div className="card p-4">
      <p className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wide text-neutral-500">
        {cor && <span className="inline-block h-2.5 w-2.5 rounded-sm" style={{ backgroundColor: cor }} />}
        {titulo}
      </p>
      <p className="mt-1 text-2xl font-bold text-fg">{valor}</p>
      {sub && <p className="mt-0.5 text-xs text-neutral-500">{sub}</p>}
    </div>
  );
}

// ---------- gráfico 1: custo do mês por obra (barras empilhadas) ----------

function BarrasPorObra({ obras }: { obras: ObraConta[] }) {
  const wrapRef = useRef<HTMLDivElement>(null);
  const [dica, setDica] = useState<Dica | null>(null);
  const [foco, setFoco] = useState<string | null>(null);

  const L = 720;
  const ESQ = 190;
  const DIR = 104;
  const TOPO = 6;
  const LINHA = 36;
  const ESPESSURA = 20;
  const EIXO = 30;
  const largBarra = L - ESQ - DIR;
  const maxTotal = Math.max(...obras.map((o) => o.total), 0);
  const esc = escala(maxTotal, 4);
  const altura = TOPO + obras.length * LINHA + EIXO;
  const xv = (v: number) => ESQ + (v / esc.topo) * largBarra;

  function abrir(cx: number, cy: number, o: ObraConta, nome: string, cor: string, valor: number) {
    const r = wrapRef.current?.getBoundingClientRect();
    if (!r) return;
    setDica({
      x: cx - r.left,
      y: cy - r.top,
      w: r.width,
      titulo: o.nome,
      linhas: [
        { cor, nome, valor: formatBRL(valor) },
        { cor: null, nome: "Total da obra no mês", valor: formatBRL(o.total) },
      ],
    });
  }

  return (
    <div>
      <Legenda itens={SERIES.map((s) => ({ nome: s.nome, cor: s.cor }))} />
      <div ref={wrapRef} className="relative">
        <svg viewBox={`0 0 ${L} ${altura}`} className="w-full" role="img" aria-label="Custo do mês por obra, em barras empilhadas por categoria. Os mesmos valores estão na tabela abaixo.">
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
            const yb = y0 + (LINHA - ESPESSURA) / 2;
            const valores: Record<SerieChave, number> = { diarias: o.diarias.valor, contratos: o.contratos.valor, compras: o.compras.valor };
            const ativos = SERIES.filter((s) => valores[s.chave] > 0);
            let acumulado = 0;
            const segmentos = ativos.map((s, k) => {
              const v = valores[s.chave];
              const x0 = xv(acumulado);
              const x1 = xv(acumulado + v);
              acumulado += v;
              return { s, v, x0, x1, ultimo: k === ativos.length - 1 };
            });
            return (
              <g key={o.obraId}>
                <text x={ESQ - 10} y={y0 + LINHA / 2} textAnchor="end" dominantBaseline="middle" fontSize={12} fill={TINTA}>
                  {trunca(o.nome, 28)}
                </text>
                {segmentos.map(({ s, v, x0, x1, ultimo }) => {
                  const chave = `${o.obraId}:${s.chave}`;
                  const larg = Math.max(0, x1 - x0 - (ultimo ? 0 : 2)); // 2 px de vão entre segmentos
                  return (
                    <g key={s.chave}>
                      {larg > 0 &&
                        (ultimo ? (
                          <path d={arredondadoDireita(x0, yb, larg, ESPESSURA, 4)} fill={s.cor} />
                        ) : (
                          <rect x={x0} y={yb} width={larg} height={ESPESSURA} fill={s.cor} />
                        ))}
                      <rect
                        x={x0}
                        y={y0}
                        width={Math.max(x1 - x0, 14)}
                        height={LINHA}
                        fill="transparent"
                        stroke={foco === chave ? TINTA : "none"}
                        strokeWidth={foco === chave ? 2 : 0}
                        tabIndex={0}
                        role="img"
                        aria-label={`${o.nome}: ${s.nome} ${formatBRL(v)}`}
                        style={{ outline: "none" }}
                        onMouseMove={(e) => abrir(e.clientX, e.clientY, o, s.nome, s.cor, v)}
                        onMouseLeave={() => setDica(null)}
                        onFocus={(e) => {
                          setFoco(chave);
                          const r = e.currentTarget.getBoundingClientRect();
                          abrir(r.left + r.width / 2, r.top, o, s.nome, s.cor, v);
                        }}
                        onBlur={() => {
                          setFoco(null);
                          setDica(null);
                        }}
                      />
                    </g>
                  );
                })}
                <text x={xv(o.total) + 8} y={y0 + LINHA / 2} dominantBaseline="middle" fontSize={12} fontWeight={600} fill={TINTA}>
                  {formatBRL(o.total)}
                </text>
              </g>
            );
          })}
        </svg>
        {dica && <DicaBox dica={dica} />}
      </div>
    </div>
  );
}

// ---------- gráfico 2: acumulado no mês (diárias e total) ----------

function AcumuladoNoMes({ porDia, mes }: { porDia: DiaConta[]; mes: string }) {
  const wrapRef = useRef<HTMLDivElement>(null);
  const [pos, setPos] = useState<{ i: number; w: number } | null>(null);

  // mês corrente: só até hoje; mês passado: o mês inteiro
  const limite = mes === mesAtual() ? Math.min(new Date().getDate(), porDia.length) : porDia.length;
  const dias = porDia.slice(0, Math.max(1, limite));
  let acumDiarias = 0;
  let acumTotal = 0;
  const pts = dias.map((d) => {
    const doDia = d.diarias + d.contratos + d.compras;
    acumDiarias += d.diarias;
    acumTotal += doDia;
    return { dia: d.dia, diarias: acumDiarias, total: acumTotal, doDia };
  });
  const n = pts.length;
  const maxY = n > 0 ? pts[n - 1].total : 0;

  if (!(maxY > 0)) {
    return <p className="py-6 text-center text-sm text-neutral-500">Nenhum lançamento neste mês até agora.</p>;
  }

  const W = 720;
  const H = 250;
  const ML = 70;
  const MR = 92;
  const MT = 14;
  const MB = 30;
  const plotW = W - ML - MR;
  const plotH = H - MT - MB;
  const esc = escala(maxY, 4);
  const px = (i: number) => (n === 1 ? ML + plotW / 2 : ML + (i / (n - 1)) * plotW);
  const py = (v: number) => MT + plotH - (v / esc.topo) * plotH;
  const pontosLinha = (campo: "diarias" | "total") => pts.map((p, i) => `${px(i).toFixed(1)},${py(p[campo]).toFixed(1)}`).join(" ");

  const passoX = n <= 10 ? 1 : n <= 20 ? 2 : 5;
  const marcasX = pts.map((_, i) => i).filter((i) => i % passoX === 0 || i === n - 1);

  const yTotal = py(pts[n - 1].total);
  const yDiarias = py(pts[n - 1].diarias);
  const yRotuloTotal = Math.min(yTotal, yDiarias - 14); // evita o rótulo "Total" cair em cima do "Diárias"

  function larguraAtual(): number {
    return wrapRef.current?.getBoundingClientRect().width ?? W;
  }

  function indiceDe(clientX: number): number {
    const r = wrapRef.current?.getBoundingClientRect();
    if (!r || n === 1) return 0;
    const sx = ((clientX - r.left) / r.width) * W;
    return Math.max(0, Math.min(n - 1, Math.round(((sx - ML) / plotW) * (n - 1))));
  }

  function aoTeclar(e: React.KeyboardEvent<HTMLDivElement>) {
    const atual = pos ? Math.min(pos.i, n - 1) : n - 1;
    const w = larguraAtual();
    if (e.key === "ArrowLeft") {
      e.preventDefault();
      setPos({ i: Math.max(0, atual - 1), w });
    } else if (e.key === "ArrowRight") {
      e.preventDefault();
      setPos({ i: Math.min(n - 1, atual + 1), w });
    } else if (e.key === "Home") {
      e.preventDefault();
      setPos({ i: 0, w });
    } else if (e.key === "End") {
      e.preventDefault();
      setPos({ i: n - 1, w });
    } else if (e.key === "Escape") {
      setPos(null);
    }
  }

  const sel = pos ? Math.min(pos.i, n - 1) : null;
  const pSel = sel !== null ? pts[sel] : null;
  const dica: Dica | null =
    pos && pSel && sel !== null
      ? {
          x: (px(sel) / W) * pos.w,
          y: (py(pSel.total) / H) * ((pos.w * H) / W),
          w: pos.w,
          titulo: fmtDiaSemana(pSel.dia),
          linhas: [
            { cor: COR_DIARIAS, nome: "Diárias acumuladas", valor: formatBRL(pSel.diarias) },
            { cor: TINTA, nome: "Total acumulado", valor: formatBRL(pSel.total) },
            { cor: null, nome: "Lançado no dia", valor: formatBRL(pSel.doDia) },
          ],
        }
      : null;

  return (
    <div>
      <Legenda
        itens={[
          { nome: "Diárias acumuladas", cor: COR_DIARIAS, linha: true },
          { nome: "Total acumulado (diárias + contratos + compras)", cor: TINTA, linha: true },
        ]}
      />
      <div
        ref={wrapRef}
        className="relative outline-none"
        tabIndex={0}
        role="group"
        aria-label="Acumulado no mês. Use as setas para percorrer os dias. Os valores do mês estão na tabela abaixo."
        onKeyDown={aoTeclar}
        onFocus={() => setPos({ i: n - 1, w: larguraAtual() })}
        onBlur={() => setPos(null)}
      >
        <svg viewBox={`0 0 ${W} ${H}`} className="w-full">
          {esc.marcas.map((t) => (
            <g key={t}>
              <line x1={ML} x2={ML + plotW} y1={py(t)} y2={py(t)} stroke={t === 0 ? BASE : GRADE} strokeWidth={1} />
              <text x={ML - 8} y={py(t)} textAnchor="end" dominantBaseline="middle" fontSize={11} fill={TINTA_2}>
                {rotuloEixo(t)}
              </text>
            </g>
          ))}
          {marcasX.map((i) => (
            <text key={i} x={px(i)} y={H - 10} textAnchor="middle" fontSize={11} fill={TINTA_2}>
              {Number(pts[i].dia.slice(8, 10))}
            </text>
          ))}

          {sel !== null && <line x1={px(sel)} x2={px(sel)} y1={MT} y2={MT + plotH} stroke={BASE} strokeWidth={1} />}

          <polyline points={pontosLinha("total")} fill="none" stroke={TINTA} strokeWidth={2} strokeLinejoin="round" strokeLinecap="round" />
          <polyline points={pontosLinha("diarias")} fill="none" stroke={COR_DIARIAS} strokeWidth={2} strokeLinejoin="round" strokeLinecap="round" />

          {/* pontas das linhas: marcador de 8 px com anel de 2 px na cor da superfície */}
          <circle cx={px(n - 1)} cy={yTotal} r={6} fill="#ffffff" />
          <circle cx={px(n - 1)} cy={yTotal} r={4} fill={TINTA} />
          <circle cx={px(n - 1)} cy={yDiarias} r={6} fill="#ffffff" />
          <circle cx={px(n - 1)} cy={yDiarias} r={4} fill={COR_DIARIAS} />
          <text x={px(n - 1) + 12} y={yRotuloTotal} dominantBaseline="middle" fontSize={12} fill={TINTA_2}>
            Total
          </text>
          <text x={px(n - 1) + 12} y={yDiarias} dominantBaseline="middle" fontSize={12} fill={TINTA_2}>
            Diárias
          </text>

          {sel !== null && pSel && (
            <g>
              <circle cx={px(sel)} cy={py(pSel.total)} r={6} fill="#ffffff" />
              <circle cx={px(sel)} cy={py(pSel.total)} r={4} fill={TINTA} />
              <circle cx={px(sel)} cy={py(pSel.diarias)} r={6} fill="#ffffff" />
              <circle cx={px(sel)} cy={py(pSel.diarias)} r={4} fill={COR_DIARIAS} />
            </g>
          )}

          {/* área sensível ao ponteiro: pega o dia mais próximo */}
          <rect
            x={ML}
            y={MT}
            width={plotW}
            height={plotH}
            fill="transparent"
            onPointerMove={(e) => setPos({ i: indiceDe(e.clientX), w: larguraAtual() })}
            onPointerDown={(e) => setPos({ i: indiceDe(e.clientX), w: larguraAtual() })}
            onPointerLeave={() => setPos(null)}
          />
        </svg>
        {dica && <DicaBox dica={dica} />}
      </div>
    </div>
  );
}

// ---------- listas do detalhe ----------

function ListaItens({ itens, vazio }: { itens: ItemConta[]; vazio: string }) {
  if (itens.length === 0) return <p className="text-xs text-neutral-500">{vazio}</p>;
  return (
    <ul className="divide-y divide-ink-800 text-xs">
      {itens.map((it, k) => (
        <li key={`${it.data}-${k}`} className="flex items-start justify-between gap-3 py-1.5">
          <span className="min-w-0">
            <span className="text-neutral-500">{fmtDiaMes(it.data)}</span> <span className="text-fg">{it.descricao}</span>
            <span className="block text-neutral-500">
              {[it.categoria, it.pessoa, it.previsto ? "previsto" : null, it.abate ? "adiantamento já pago — abater das diárias" : null]
                .filter(Boolean)
                .join(" · ")}
            </span>
          </span>
          <span className={`shrink-0 font-medium ${it.abate ? "text-neutral-400" : "text-fg"}`}>{formatBRL(it.valor)}</span>
        </li>
      ))}
    </ul>
  );
}

// ---------- tela ----------

export default function ContasAPagarView() {
  const [mes, setMes] = useState<string>("");
  const [descontaAlmoco, setDescontaAlmoco] = useState(true);
  const [dados, setDados] = useState<ContasAPagar | null>(null);
  const [carregando, setCarregando] = useState(true);
  const [erro, setErro] = useState<string | null>(null);
  const [abertas, setAbertas] = useState<Record<string, boolean>>({});

  // o mês inicial é definido no navegador (evita diferença entre servidor e cliente na virada do mês)
  useEffect(() => {
    setMes(mesAtual());
  }, []);

  useEffect(() => {
    if (!mes) return;
    let cancelado = false;
    setCarregando(true);
    setErro(null);
    fetch(`/api/contas-a-pagar?mes=${mes}&almoco=${descontaAlmoco ? 1 : 0}`)
      .then(async (r) => {
        if (!r.ok) throw new Error(`Não foi possível carregar (erro ${r.status}).`);
        return (await r.json()) as ContasAPagar;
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
  }, [mes, descontaAlmoco]);

  const t = dados?.totais;

  return (
    <div>
      {/* uma única linha de filtros, acima de tudo o que ela controla */}
      <div className="mb-6 flex flex-wrap items-center gap-3">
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
        <label className="ml-auto flex cursor-pointer items-center gap-2 text-sm text-neutral-600">
          <input type="checkbox" checked={descontaAlmoco} onChange={(e) => setDescontaAlmoco(e.target.checked)} />
          Descontar 1 h de almoço (turno que cobre 12h–13h)
        </label>
      </div>

      {erro && <p className="mb-4 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">{erro}</p>}

      {!dados && !erro && <p className="text-sm text-neutral-500">Calculando…</p>}

      {dados && t && (
        <div className={`transition-opacity ${carregando ? "opacity-60" : ""}`}>
          <h2 className="mb-3 text-sm font-semibold text-fg">{rotuloMes(dados.mes)}</h2>

          <div className="mb-6 grid grid-cols-2 gap-4 lg:grid-cols-4">
            <Tile titulo="Total do mês" valor={formatBRL(t.total)} sub={`${dados.obras.length} ${dados.obras.length === 1 ? "obra" : "obras"} com custo`} />
            <Tile
              titulo="Diárias acumuladas"
              valor={formatBRL(t.diarias)}
              sub={`${t.diasTrabalhados} ${t.diasTrabalhados === 1 ? "dia" : "dias"} · ${t.quantidadeDiarias} ${t.quantidadeDiarias === 1 ? "diária" : "diárias"} · ${fmtHoras(t.horasLiquidas)}`}
              cor={COR_DIARIAS}
            />
            <Tile titulo="Contratos (terceiros e fixos)" valor={formatBRL(t.contratos)} cor={COR_CONTRATOS} />
            <Tile titulo="Compras e notas" valor={formatBRL(t.compras)} cor={COR_COMPRAS} />
          </div>

          {dados.obras.length === 0 ? (
            <div className="rounded-xl border border-dashed border-ink-700 p-10 text-center text-sm text-neutral-600">
              Nenhum custo lançado em {rotuloMes(dados.mes)}. As diárias vêm do ponto (Obras → Diárias ou RDO finalizado), os contratos e as notas dos
              Custos e dos Desembolsos da obra.
            </div>
          ) : (
            <>
              <div className="mb-6 grid gap-6 lg:grid-cols-2">
                <div className="card p-4">
                  <h3 className="mb-3 text-sm font-semibold text-fg">Acumulado no mês</h3>
                  <AcumuladoNoMes porDia={dados.porDia} mes={dados.mes} />
                </div>
                <div className="card p-4">
                  <h3 className="mb-3 text-sm font-semibold text-fg">Custo do mês por obra</h3>
                  {dados.obras.length >= 2 ? (
                    <BarrasPorObra obras={dados.obras} />
                  ) : (
                    <p className="py-6 text-center text-sm text-neutral-500">
                      Só uma obra tem custo neste mês ({dados.obras[0].nome}) — o valor está nos cartões e na tabela abaixo.
                    </p>
                  )}
                </div>
              </div>

              <div className="overflow-x-auto card">
                <table className="w-full text-sm">
                  <thead className="text-left text-neutral-600">
                    <tr>
                      <th className="th-label">Obra / contrato</th>
                      <th className="th-label">Diárias — dias e valor acumulado</th>
                      <th className="th-label text-right">Contratos</th>
                      <th className="th-label text-right">Compras e notas</th>
                      <th className="th-label text-right">Total do mês</th>
                      <th className="th-label"></th>
                    </tr>
                  </thead>
                  <tbody>
                    {dados.obras.map((o) => {
                      const aberta = !!abertas[o.obraId];
                      const nDias = o.diarias.dias.length;
                      return (
                        <Fragment key={o.obraId}>
                          <tr className="border-t border-ink-800 align-top">
                            <td className="px-3 py-3">
                              <Link href={`/obras/${o.obraId}`} className="font-medium text-brand hover:underline">
                                {o.nome}
                              </Link>
                              <p className="text-xs text-neutral-500">
                                {o.cliente} · {obraStatusLabel(o.status)} · contrato {formatBRL(o.valorContrato)}
                              </p>
                            </td>
                            <td className="px-3 py-3">
                              {o.diarias.quantidade > 0 ? (
                                <span className="flex flex-wrap items-baseline gap-x-2">
                                  <span className="text-neutral-600">{listaDias(o.diarias.dias)}</span>
                                  <span className="text-neutral-500">
                                    · {nDias} {nDias === 1 ? "dia" : "dias"} · {o.diarias.quantidade} {o.diarias.quantidade === 1 ? "diária" : "diárias"}
                                  </span>
                                  <span className="font-semibold text-fg">{formatBRL(o.diarias.valor)}</span>
                                </span>
                              ) : (
                                <span className="text-neutral-400">—</span>
                              )}
                            </td>
                            <td className="px-3 py-3 text-right text-neutral-600">{o.contratos.valor > 0 ? formatBRL(o.contratos.valor) : "—"}</td>
                            <td className="px-3 py-3 text-right text-neutral-600">{o.compras.valor > 0 ? formatBRL(o.compras.valor) : "—"}</td>
                            <td className="px-3 py-3 text-right font-semibold text-fg">{formatBRL(o.total)}</td>
                            <td className="whitespace-nowrap px-3 py-3 text-right text-xs">
                              <button type="button" onClick={() => setAbertas({ ...abertas, [o.obraId]: !aberta })} className="text-brand hover:underline">
                                {aberta ? "Ocultar" : "Detalhes"}
                              </button>
                              <span className="px-1 text-neutral-300">|</span>
                              <Link href={`/obras/${o.obraId}/diarias`} className="text-brand hover:underline">
                                Ver no contrato →
                              </Link>
                            </td>
                          </tr>
                          {aberta && (
                            <tr className="border-t border-ink-800 bg-ink-950/60">
                              <td colSpan={6} className="px-4 py-4">
                                <p className="mb-2 text-xs font-semibold uppercase tracking-wide text-neutral-500">Diárias por pessoa</p>
                                {o.diarias.pessoas.length === 0 ? (
                                  <p className="mb-4 text-xs text-neutral-500">Sem ponto lançado neste mês.</p>
                                ) : (
                                  <div className="mb-4 overflow-x-auto">
                                    <table className="w-full text-xs">
                                      <thead className="text-left text-neutral-500">
                                        <tr>
                                          <th className="py-1 pr-3 font-medium">Pessoa</th>
                                          <th className="py-1 pr-3 text-right font-medium">Dias</th>
                                          <th className="py-1 pr-3 text-right font-medium">Horas no ponto</th>
                                          <th className="py-1 pr-3 text-right font-medium">Almoço</th>
                                          <th className="py-1 pr-3 text-right font-medium">Horas pagas</th>
                                          <th className="py-1 pr-3 text-right font-medium">Diária</th>
                                          <th className="py-1 text-right font-medium">Valor</th>
                                        </tr>
                                      </thead>
                                      <tbody>
                                        {o.diarias.pessoas.map((p) => (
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
                                    </table>
                                  </div>
                                )}
                                <div className="grid gap-6 lg:grid-cols-2">
                                  <div>
                                    <p className="mb-2 text-xs font-semibold uppercase tracking-wide text-neutral-500">Contratos (terceiros e valor fixo)</p>
                                    <ListaItens itens={o.contratos.itens} vazio="Nenhum contrato lançado neste mês." />
                                  </div>
                                  <div>
                                    <p className="mb-2 text-xs font-semibold uppercase tracking-wide text-neutral-500">Compras e notas</p>
                                    <ListaItens itens={o.compras.itens} vazio="Nenhuma compra ou nota com data neste mês." />
                                    {o.compras.adiantado > 0 && (
                                      <p className="mt-2 text-xs text-neutral-500">
                                        Adiantado a funcionários no mês: {formatBRL(o.compras.adiantado)} (já pago; não soma no total).
                                      </p>
                                    )}
                                  </div>
                                </div>
                              </td>
                            </tr>
                          )}
                        </Fragment>
                      );
                    })}
                  </tbody>
                  <tfoot>
                    <tr className="border-t-2 border-ink-700 font-semibold">
                      <td className="px-3 py-3 text-fg">TOTAL DO MÊS</td>
                      <td className="px-3 py-3 text-fg">
                        {t.diasTrabalhados} {t.diasTrabalhados === 1 ? "dia" : "dias"} · {t.quantidadeDiarias} {t.quantidadeDiarias === 1 ? "diária" : "diárias"} ·{" "}
                        {formatBRL(t.diarias)}
                      </td>
                      <td className="px-3 py-3 text-right text-fg">{formatBRL(t.contratos)}</td>
                      <td className="px-3 py-3 text-right text-fg">{formatBRL(t.compras)}</td>
                      <td className="px-3 py-3 text-right text-fg">{formatBRL(t.total)}</td>
                      <td></td>
                    </tr>
                  </tfoot>
                </table>
              </div>
            </>
          )}

          <div className="mt-4 space-y-1 text-xs text-neutral-500">
            <p>
              <strong className="font-medium text-neutral-600">Diárias</strong> = horas do ponto × diária ÷ 8 h, sem hora extra.{" "}
              {dados.descontaAlmoco
                ? `Com 1 h de almoço descontada em todo turno que cobre 12h–13h (${fmtHoras(t.horasAlmoco)} descontadas neste mês).`
                : "Sem desconto de almoço (marque a caixa acima para descontar)."}{" "}
              A aba Diárias de cada obra ainda soma as horas inteiras do ponto, por isso os valores podem diferir.
            </p>
            <p>
              <strong className="font-medium text-neutral-600">Contratos</strong> = custos avulsos da categoria Terceiros + funcionário de valor fixo (no mês do
              primeiro ponto dele na obra). <strong className="font-medium text-neutral-600">Compras e notas</strong> = desembolsos que têm data + demais custos
              avulsos do mês.
            </p>
            <p>
              Ficam de fora: materiais da aba Materiais (não têm data de compra), custos indiretos e despesas da empresa (imposto, contabilidade, folha).
            </p>
          </div>
        </div>
      )}
    </div>
  );
}
