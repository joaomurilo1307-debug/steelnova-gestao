"use client";

// Peças de gráfico (SVG puro) usadas pelo relatório "Custos e receita por obra".
// A aba Contas a pagar ainda tem cópias destas funções dentro do próprio arquivo (não foi mexida de propósito: está no ar e funcionando).
// Cores: slots 1 e 2 da paleta categórica validada (azul e laranja) sobre fundo branco; o texto usa as tintas do app, nunca a cor da série.

export const COR_RECEITA = "#257de0";
export const COR_CUSTOS = "#f47230";
export const TINTA = "#211C16";
export const TINTA_2 = "#6B6459";
export const GRADE = "#e7e7e7";
export const BASE = "#c2c2c2";

export function trunca(s: string, n: number): string {
  return s.length > n ? `${s.slice(0, n - 1)}…` : s;
}

export function rotuloEixo(v: number): string {
  return v >= 10000 ? `R$ ${(v / 1000).toLocaleString("pt-BR")} mil` : `R$ ${v.toLocaleString("pt-BR")}`;
}

// escala "redonda" (1, 2, 5 × 10^k) com ~n marcas
export function escala(max: number, n: number): { topo: number; marcas: number[] } {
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
export function arredondadoDireita(x: number, y: number, w: number, h: number, r: number): string {
  const rr = Math.min(r, w, h / 2);
  return `M${x},${y} H${x + w - rr} Q${x + w},${y} ${x + w},${y + rr} V${y + h - rr} Q${x + w},${y + h} ${x + w - rr},${y + h} H${x} Z`;
}

export type Dica = {
  x: number;
  y: number;
  w: number; // largura do gráfico no momento (para não sair da tela)
  titulo: string;
  linhas: { cor: string | null; nome: string; valor: string }[];
};

export function DicaBox({ dica }: { dica: Dica }) {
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
            {l.cor && <span className="inline-block h-2.5 w-2.5 rounded-sm" style={{ backgroundColor: l.cor }} />}
            {l.nome}
          </span>
          <span className="font-semibold text-fg">{l.valor}</span>
        </p>
      ))}
    </div>
  );
}

export function Legenda({ itens }: { itens: { nome: string; cor: string }[] }) {
  return (
    <ul className="mb-2 flex flex-wrap gap-x-4 gap-y-1 text-xs text-neutral-600">
      {itens.map((i) => (
        <li key={i.nome} className="flex items-center gap-1.5">
          <span className="inline-block h-2.5 w-2.5 rounded-sm" style={{ backgroundColor: i.cor }} />
          {i.nome}
        </li>
      ))}
    </ul>
  );
}
