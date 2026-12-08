"use client";

import { useEffect, useState } from "react";
import type { ReactNode, RefObject } from "react";

// Peças compartilhadas pelas abas de Relatórios (Contas a pagar, Notas e compras, Caixa e previsão).

const pad = (n: number): string => String(n).padStart(2, "0");

// "yyyy-mm" do mês de hoje, no relógio do navegador do usuário
export function mesAtual(): string {
  const d = new Date();
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}`;
}

// "yyyy-mm-dd" de hoje, no relógio do navegador do usuário
export function hojeISO(): string {
  const d = new Date();
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

export function somaMes(mes: string, delta: number): string {
  const [a, m] = mes.split("-").map(Number);
  const d = new Date(Date.UTC(a, m - 1 + delta, 1));
  return `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}`;
}

export function rotuloMes(mes: string): string {
  const [a, m] = mes.split("-").map(Number);
  const s = new Date(Date.UTC(a, m - 1, 1)).toLocaleDateString("pt-BR", { month: "long", year: "numeric", timeZone: "UTC" });
  return s.charAt(0).toUpperCase() + s.slice(1);
}

// "2026-12-07" → "07/12"
export function fmtDiaMes(iso: string): string {
  return `${iso.slice(8, 10)}/${iso.slice(5, 7)}`;
}

// "2026-12-07" → "07/12/2026"
export function fmtData(iso: string): string {
  return `${iso.slice(8, 10)}/${iso.slice(5, 7)}/${iso.slice(0, 4)}`;
}

export function Tile({ titulo, valor, sub, cor }: { titulo: string; valor: string; sub?: string; cor?: string }) {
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

// Uma única linha de filtro de mês (‹ mês ›, "Este mês") acima do que ela controla. `children` entra à direita.
export function FiltroMes({ mes, onChange, children }: { mes: string; onChange: (m: string) => void; children?: ReactNode }) {
  return (
    <div className="mb-6 flex flex-wrap items-center gap-3">
      <div className="flex items-center gap-1">
        <button type="button" onClick={() => mes && onChange(somaMes(mes, -1))} className="btn-secondary px-3 py-2 text-sm" aria-label="Mês anterior">
          ‹
        </button>
        <input
          type="month"
          value={mes}
          onChange={(e) => e.target.value && onChange(e.target.value)}
          className="pill-field px-3 py-2 text-sm"
          aria-label="Mês do relatório"
        />
        <button type="button" onClick={() => mes && onChange(somaMes(mes, 1))} className="btn-secondary px-3 py-2 text-sm" aria-label="Próximo mês">
          ›
        </button>
      </div>
      <button type="button" onClick={() => onChange(mesAtual())} className="btn-ghost px-3 py-2 text-sm">
        Este mês
      </button>
      {children}
    </div>
  );
}

// Largura (em pixels) do elemento, atualizada quando a janela ou o cartão muda de tamanho.
// Os gráficos usam isso para desenhar em pixels reais: com viewBox fixo o texto encolhia em cartão estreito.
export function useLargura(ref: RefObject<HTMLElement>, minimo = 260): number {
  const [largura, setLargura] = useState(640);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const medir = () => setLargura(Math.max(minimo, Math.floor(el.getBoundingClientRect().width)));
    medir();
    if (typeof ResizeObserver === "undefined") return;
    const ro = new ResizeObserver(medir);
    ro.observe(el);
    return () => ro.disconnect();
  }, [ref, minimo]);

  return largura;
}
