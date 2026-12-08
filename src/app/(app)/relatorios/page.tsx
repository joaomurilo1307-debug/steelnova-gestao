"use client";

import { useState } from "react";
import TopBar from "@/components/TopBar";
import ContasAPagarView from "@/components/relatorios/ContasAPagarView";

const ABAS = [{ key: "contas-a-pagar", label: "Contas a pagar" }];

export default function RelatoriosPage() {
  const [aba, setAba] = useState("contas-a-pagar");

  return (
    <div>
      <TopBar title="Relatórios" subtitle="Custos do mês por obra: diárias, contratos e compras" />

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

      <div className="p-8">{aba === "contas-a-pagar" && <ContasAPagarView />}</div>
    </div>
  );
}
