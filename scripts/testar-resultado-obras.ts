// Teste do cálculo puro de "Custos e receita por obra" — roda só no CI da branch de verificação (não vai para a main).
import assert from "node:assert/strict";
import { agregar } from "../src/lib/contasAPagarCalc";
import type { CustoEntrada, DesembolsoEntrada, PontoEntrada } from "../src/lib/contasAPagarCalc";
import { calcularResultadoObras } from "../src/lib/resultadoObrasCalc";
import type { EntradaResultadoObras } from "../src/lib/resultadoObrasCalc";

function perto(a: number, b: number, msg = "valor", eps = 0.005) {
  assert.ok(Math.abs(a - b) < eps, `${msg}: esperado ${b}, veio ${a}`);
}

const obra = (id: string, nome: string, valorContrato: number, extra: { pagaEm?: string | null; status?: string } = {}) => ({
  id,
  nome,
  cliente: `Cliente ${nome}`,
  status: extra.status ?? "EM_ANDAMENTO",
  valorContrato,
  diariaPadrao: 150,
  horasPorDiaria: 8,
  pagaEm: extra.pagaEm ?? null,
});

const ponto = (
  obraId: string,
  funcId: string,
  nome: string,
  dia: string,
  entrada: string,
  saida: string,
  extra: { regime?: string; diariaPadrao?: number | null; valorFixo?: number } = {}
): PontoEntrada => ({
  obraId,
  funcionarioId: funcId,
  nome,
  cargo: null,
  ativo: true,
  regime: extra.regime ?? "Diaria",
  diariaPadrao: extra.diariaPadrao === undefined ? 150 : extra.diariaPadrao,
  valorFixo: extra.valorFixo ?? 0,
  dia,
  entrada,
  saida,
});

const OBRAS = [
  obra("santa", "Santa Ruth", 20000),
  obra("portao", "Portão", 4000),
  obra("velha", "Velha paga", 5000, { pagaEm: "2026-11-30", status: "CONCLUIDA" }),
  obra("meio", "Meio paga", 10000, { pagaEm: "2026-12-20" }),
  obra("zerada", "Zerada", 0),
];

const PONTOS: PontoEntrada[] = [
  // Igor (150/dia): 9 h no ponto − 1 h de almoço = 8 h = R$ 150; 8 h − 1 h = 7 h = R$ 131,25
  ponto("santa", "f1", "Igor", "2026-11-20", "08:00", "17:00"),
  ponto("santa", "f1", "Igor", "2026-12-07", "08:00", "16:00"),
  // Diogo (120/dia): 9 h − 1 h = 8 h = R$ 120
  ponto("santa", "f2", "Diogo", "2026-12-07", "08:00", "17:00", { diariaPadrao: 120 }),
  // Portão: 4 h (08–12, não cobre o almoço) = 4 × 150 ÷ 8 = R$ 75
  ponto("portao", "f1", "Igor", "2026-12-02", "08:00", "12:00"),
  // funcionário de valor fixo: R$ 600 entram UMA vez, no mês do primeiro ponto dele na obra (novembro)
  ponto("santa", "f3", "Fulano", "2026-11-21", "08:00", "17:00", { regime: "Fixo", valorFixo: 600 }),
  ponto("santa", "f3", "Fulano", "2026-12-04", "08:00", "17:00", { regime: "Fixo", valorFixo: 600 }),
];

const CUSTOS: CustoEntrada[] = [
  { obraId: "santa", categoria: "Terceiros", tipo: "Direto", descricao: "Serralheiro", valorPrevisto: 900, valorRealizado: 1000, data: "2026-12-03" },
  { obraId: "santa", categoria: "Materiais", tipo: "Direto", descricao: "Parafusos", valorPrevisto: 200, valorRealizado: null, data: "2026-11-25" },
];

const DESEMBOLSOS: DesembolsoEntrada[] = [
  { obraId: "santa", pessoa: "Igor", item: "Almoço", categoria: "Alimentação", valor: 33.3, data: "2026-12-07" },
  { obraId: "santa", pessoa: "Igor", item: "Adiantamento", categoria: "Adiantamento", valor: 100, data: "2026-12-07" }, // já pago: não soma
];

const MEDICOES = [
  { obraId: "santa", data: "2026-11-10", valor: 5000 },
  { obraId: "meio", data: "2026-11-10", valor: 4000 },
];

const base: EntradaResultadoObras = {
  periodo: "tudo",
  descontaAlmoco: true,
  obras: OBRAS,
  medicoes: MEDICOES,
  pontos: PONTOS,
  custos: CUSTOS,
  desembolsos: DESEMBOLSOS,
};

const doObra = (r: ReturnType<typeof calcularResultadoObras>, id: string) => r.obras.find((o) => o.obraId === id);

// ---------- acumulado ----------
const t = calcularResultadoObras(base);
assert.equal(t.periodo, "tudo");
assert.ok(!doObra(t, "zerada"), "obra zerada, sem receita nem custo, não aparece");

const santa = doObra(t, "santa")!;
perto(santa.custos.diarias, 150 + 131.25 + 120, "diárias de Santa Ruth (nov + dez, almoço descontado)");
perto(santa.custos.contratos, 1000 + 600, "contratos: terceiro 1.000 + valor fixo 600 contado uma vez só");
perto(santa.custos.compras, 200 + 33.3, "compras: custo previsto 200 + almoço 33,30 (adiantamento não soma)");
perto(santa.custos.total, 401.25 + 1600 + 233.3, "total de custos");
perto(santa.receita, 5000, "receita = medições");
perto(santa.aReceber, 15000, "a receber = 20.000 − 5.000");
perto(santa.resultado, 5000 - 2234.55, "resultado = receita − custos");
perto(santa.margem!, (5000 - 2234.55) / 5000, "margem = resultado ÷ receita", 0.00001);
perto(santa.seReceberTudo!, 5000 + 15000 - 2234.55, "se receber tudo");
assert.equal(santa.diariasQtd, 3, "3 pessoas-dia de diária");
assert.equal(santa.pagaEm, null);

const portao = doObra(t, "portao")!;
perto(portao.custos.total, 75, "portão: 4 h × 150 ÷ 8");
perto(portao.receita, 0, "portão ainda sem receita");
assert.equal(portao.margem, null, "sem receita não há margem");
perto(portao.resultado, -75, "resultado negativo é mostrado, não escondido");
perto(portao.aReceber, 4000, "contrato inteiro a receber");
perto(portao.seReceberTudo!, 4000 - 75, "portão: se receber tudo");

const velha = doObra(t, "velha")!;
perto(velha.receita, 5000, "obra encerrada sem medição conta o contrato inteiro como recebido");
perto(velha.aReceber, 0, "encerrada não tem a receber");
assert.equal(velha.seReceberTudo, null, "sem a receber não há 'se receber tudo'");
perto(velha.margem!, 1, "sem custos a margem é 100%", 0.00001);
assert.equal(velha.pagaEm, "2026-11-30");

const meio = doObra(t, "meio")!;
perto(meio.receita, 10000, "encerrada com medição parcial: medição 4.000 + o resto do contrato 6.000");
perto(meio.aReceber, 0);

// ordem: quem movimenta mais dinheiro primeiro (empate: nome); Santa Ruth e Meio/Velha...
assert.deepEqual(t.obras.map((o) => o.obraId), ["meio", "santa", "velha", "portao"], "maior movimento primeiro; empate (5.000) por nome");

// totais
perto(t.totais.receita, 5000 + 5000 + 10000, "receita total");
perto(t.totais.custos.total, 2234.55 + 75, "custos totais");
perto(t.totais.custos.diarias, 401.25 + 75);
perto(t.totais.custos.contratos, 1600);
perto(t.totais.custos.compras, 233.3);
perto(t.totais.resultado, 20000 - 2309.55, "resultado total");
perto(t.totais.margem!, (20000 - 2309.55) / 20000, "margem total", 0.00001);
perto(t.totais.aReceber, 15000 + 4000, "a receber total (só obras não encerradas)");
perto(t.totais.contrato, 20000 + 4000 + 5000 + 10000, "contratos das obras que aparecem");
perto(t.totais.seReceberTudo!, t.totais.resultado + 19000, "'se receber tudo' total = resultado + a receber");

// ---------- os custos batem com a aba Contas a pagar (mesmo `agregar`) ----------
const primeiroFixo: Record<string, string> = { "santa|f3": "2026-11-21" };
const dez = agregar({
  ano: 2026,
  mes: 12,
  descontaAlmoco: true,
  obras: OBRAS,
  pontos: PONTOS.filter((p) => p.dia.startsWith("2026-12")),
  custos: CUSTOS.filter((c) => c.data.startsWith("2026-12")),
  desembolsos: DESEMBOLSOS.filter((d) => d.data.startsWith("2026-12")),
  primeiroPontoFixo: primeiroFixo,
});

// ---------- só dezembro ----------
const d = calcularResultadoObras({ ...base, periodo: "2026-12" });
assert.equal(d.periodo, "2026-12");
const santaD = doObra(d, "santa")!;
perto(santaD.custos.total, dez.obras.find((o) => o.obraId === "santa")!.total, "Santa Ruth em dezembro = Contas a pagar de dezembro");
perto(santaD.custos.diarias, 131.25 + 120);
perto(santaD.custos.contratos, 1000, "o valor fixo de 600 já foi contado em novembro");
perto(santaD.custos.compras, 33.3);
perto(santaD.receita, 0, "a medição de 5.000 foi em novembro");
assert.equal(santaD.margem, null);
perto(santaD.aReceber, 15000, "a receber é sempre o de hoje, não depende do período");
assert.equal(santaD.seReceberTudo, null, "'se receber tudo' só no acumulado");
perto(doObra(d, "portao")!.custos.total, 75);
assert.ok(!doObra(d, "velha"), "encerrada em novembro, sem custo em dezembro: não aparece");
perto(doObra(d, "meio")!.receita, 6000, "'Meio paga' encerrada em dezembro: o resto do contrato entra em dezembro");
perto(d.totais.custos.total, dez.totais.total, "custo total de dezembro = total da aba Contas a pagar");

// ---------- só novembro ----------
const n = calcularResultadoObras({ ...base, periodo: "2026-11" });
const santaN = doObra(n, "santa")!;
perto(santaN.custos.diarias, 150);
perto(santaN.custos.contratos, 600, "valor fixo conta no mês do primeiro ponto");
perto(santaN.custos.compras, 200);
perto(santaN.receita, 5000);
perto(santaN.resultado, 5000 - 950);
perto(santaN.margem!, 4050 / 5000, "margem de novembro", 0.00001);
perto(doObra(n, "velha")!.receita, 5000, "encerrada em novembro: receita em novembro");
perto(doObra(n, "meio")!.receita, 4000, "só a medição de novembro");
assert.ok(!doObra(n, "portao"), "portão não tem receita nem custo em novembro (e sem contrato no mês)");

// ---------- almoço não descontado ----------
const sem = calcularResultadoObras({ ...base, descontaAlmoco: false });
assert.equal(sem.descontaAlmoco, false);
perto(doObra(sem, "santa")!.custos.diarias, 168.75 + 150 + 135, "9 h × 150 ÷ 8 + 8 h × 150 ÷ 8 + 9 h × 120 ÷ 8");

// ---------- período inválido vira acumulado ----------
for (const ruim of ["xyz", "2026-13", "", "2026-1"]) {
  assert.equal(calcularResultadoObras({ ...base, periodo: ruim }).periodo, "tudo", `período inválido "${ruim}" vira acumulado`);
}

// ---------- vazio e casos de borda ----------
const vazio = calcularResultadoObras({ ...base, obras: [], medicoes: [], pontos: [], custos: [], desembolsos: [] });
assert.equal(vazio.obras.length, 0);
assert.equal(vazio.totais.margem, null);
assert.equal(vazio.totais.seReceberTudo, null);
perto(vazio.totais.receita, 0);

const soContrato = calcularResultadoObras({ ...base, medicoes: [], pontos: [], custos: [], desembolsos: [] });
assert.deepEqual(soContrato.obras.map((o) => o.obraId).sort(), ["meio", "portao", "santa", "velha"].sort(), "no acumulado entra obra com contrato mesmo sem movimento");
const soContratoMes = calcularResultadoObras({ ...base, periodo: "2026-12", medicoes: [], pontos: [], custos: [], desembolsos: [] });
assert.deepEqual(soContratoMes.obras.map((o) => o.obraId), ["meio"], "num mês só entra obra com receita ou custo (a 'Meio paga' recebe o resto do contrato em dezembro)");

// medido acima do contrato: a receber nunca fica negativo
const excedida = calcularResultadoObras({
  ...base,
  obras: [obra("x", "Medida a mais", 1000)],
  medicoes: [{ obraId: "x", data: "2026-12-01", valor: 1200 }],
  pontos: [],
  custos: [],
  desembolsos: [],
});
perto(excedida.obras[0].aReceber, 0, "medido acima do contrato não gera a receber negativo");
perto(excedida.obras[0].receita, 1200);

// obra encerrada com medição maior que o contrato: receita = medições (não soma o resto)
const encerradaAcima = calcularResultadoObras({
  ...base,
  obras: [obra("y", "Encerrada acima", 1000, { pagaEm: "2026-12-05" })],
  medicoes: [{ obraId: "y", data: "2026-12-01", valor: 1200 }],
  pontos: [],
  custos: [],
  desembolsos: [],
});
perto(encerradaAcima.obras[0].receita, 1200, "encerrada com medição acima do contrato não ganha receita extra");

// centavos
const cent = calcularResultadoObras({
  ...base,
  obras: [obra("c", "Centavos", 1000.1)],
  medicoes: [{ obraId: "c", data: "2026-12-01", valor: 333.33 }],
  pontos: [],
  custos: [],
  desembolsos: [],
});
perto(cent.obras[0].aReceber, 666.77, "a receber em centavos", 0.0001);

console.log("OK — todos os testes de Custos e receita por obra passaram");
