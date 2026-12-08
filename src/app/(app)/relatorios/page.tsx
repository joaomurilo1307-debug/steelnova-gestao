"use client";

import { useState } from "react";
import TopBar from "@/components/TopBar";
import ContasAPagarView from "@/components/relatorios/ContasAPagarView";
import NotasComprasView from "@/components/relatorios/NotasComprasView";
import CaixaPrevisaoView from "@/components/relatorios/CaixaPrevisaoView";
import ControleCaixaView from "@/components/relatorios/ControleCaixaView";
import ResultadoObrasView from "@/components/relatorios/ResultadoObrasView";

const ABAS = [
  { key: "contas-a-pagar", label: "Contas a pagar" },
  { key: "notas", label: "Notas e compras" },
  { key: "caixa", label: "Caixa e previsão" },
  { key: "controle-caixa", label: "Controle de caixa" },
  { key: "resultado-obras", label: "Custos e receita por obra" },
];

export default function RelatoriosPage() {
  const [aba, setAba] = useState("contas-a-pagar");

  return (
    <div>
      <TopBar title="Relatórios" subtitle="Custos por obra, notas de compras, caixa e resultado" />

      <div className="flex gap-1 overflow-x-auto border-b border-ink-800 px-8">
        {ABAS.map((a) => (
          <button
            key={a.key}
            onClick={() => setAba(a.key)}
            className={`shrink-0 border-b-2 px-3 py-2.5 text-sm transition ${
              aba === a.key ? "border-brand font-medium text-brand" : "border-transparent text-neutral-600 hover:text-fg"
            }`}
          >
            {a.label}
          </button>
        ))}
      </div>

      <div className="p-8">
        {aba === "contas-a-pagar" && <ContasAPagarView />}
        {aba === "notas" && <NotasComprasView />}
        {aba === "caixa" && <CaixaPrevisaoView />}
        {aba === "controle-caixa" && <ControleCaixaView />}
        {aba === "resultado-obras" && <ResultadoObrasView />}
      </div>
    </div>
  );
}
