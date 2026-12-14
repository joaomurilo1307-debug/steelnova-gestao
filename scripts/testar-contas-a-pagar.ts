// Teste do cálculo puro de "Contas a pagar" — roda só no CI da branch de verificação (não vai para a main).
import assert from "node:assert/strict";
import { agregar, turno } from "../src/lib/contasAPagarCalc";

function perto(a: number, b: number, msg: string, eps = 0.0001) {
  assert.ok(Math.abs(a - b) < eps, `${msg}: esperado ${b}, veio ${a}`);
}

// ---------- turno: regra do almoço ----------
perto(turno("07:00", "17:00", true).liquidas, 9, "07–17 com almoço");
perto(turno("07:00", "17:00", true).almoco, 1, "07–17 almoço");
perto(turno("07:00", "17:00", false).liquidas, 10, "07–17 sem desconto");
perto(turno("07:00", "12:00", true).almoco, 0, "termina às 12:00 não perde");
perto(turno("13:00", "17:00", true).almoco, 0, "começa às 13:00 não perde");
perto(turno("12:00", "17:00", true).almoco, 1, "começa às 12:00 e passa das 13:00 perde 1 h");
perto(turno("18:00", "20:45", true).brutas, 2.75, "turno da noite");
perto(turno("18:00", "20:45", true).almoco, 0, "turno da noite não perde almoço");
perto(turno("22:00", "02:00", true).brutas, 4, "vira a meia-noite");
perto(turno("19:29", "19:29", true).brutas, 0, "entrada = saída");

// ---------- cenário de dezembro/2026 ----------
const obras = [
  { id: "santa", nome: "Cobertura Santa Ruth ", cliente: "Santa Ruth", status: "EM_ANDAMENTO", valorContrato: 20000, diariaPadrao: 150, horasPorDiaria: 8 },
  { id: "postim", nome: "Postim Energy", cliente: "MD", status: "EM_ANDAMENTO", valorContrato: 18000, diariaPadrao: 150, horasPorDiaria: 8 },
  { id: "vazia", nome: "Sem custo", cliente: "X", status: "PLANEJAMENTO", valorContrato: 0, diariaPadrao: 150, horasPorDiaria: 8 },
];

const pessoa = (id: string, nome: string, diaria: number | null) => ({
  funcionarioId: id,
  nome,
  cargo: "Ajudante",
  ativo: true,
  regime: "Diaria",
  diariaPadrao: diaria,
  valorFixo: 0,
});

// 07/12 na Santa Ruth: o mesmo cálculo feito à mão no fluxo de caixa (R$ 415,94 com almoço; R$ 464,69 sem)
const pontos = [
  { obraId: "santa", ...pessoa("igor", "Igor", 150), dia: "2026-12-07", entrada: "07:24", saida: "17:07" },
  { obraId: "santa", ...pessoa("diogo", "Diogo", 120), dia: "2026-12-07", entrada: "07:24", saida: "17:07" },
  { obraId: "santa", ...pessoa("wash", "Washington", 120), dia: "2026-12-07", entrada: "08:00", saida: "17:07" },
  // batida sem horas: não conta como dia trabalhado
  { obraId: "santa", ...pessoa("davi", "Davi", 150), dia: "2026-12-07", entrada: "19:29", saida: "19:29" },
];

const base = { ano: 2026, mes: 12, obras, custos: [], desembolsos: [], primeiroPontoFixo: {} };

let r = agregar({ ...base, descontaAlmoco: true, pontos });
assert.equal(r.mes, "2026-12");
assert.equal(r.obras.length, 1, "só a Santa Ruth tem custo");
const santa = r.obras[0];
assert.equal(santa.nome, "Cobertura Santa Ruth", "nome sem espaço sobrando");
assert.equal(santa.diarias.quantidade, 3, "3 diárias (a batida zerada não conta)");
assert.deepEqual(santa.diarias.dias, ["2026-12-07"]);
perto(santa.diarias.valor, 415.94, "valor das diárias com almoço");
perto(santa.diarias.pessoas.find((p) => p.nome === "Igor")!.valor, 163.44, "Igor");
perto(santa.diarias.pessoas.find((p) => p.nome === "Diogo")!.valor, 130.75, "Diogo");
perto(santa.diarias.pessoas.find((p) => p.nome === "Washington")!.valor, 121.75, "Washington");
perto(santa.diarias.horasAlmoco, 3, "3 h de almoço descontadas");
perto(r.totais.total, 415.94, "total do mês");
assert.equal(r.porDia.length, 31, "dezembro tem 31 dias");
perto(r.porDia[6].diarias, 415.94, "dia 07 na série diária");
perto(r.porDia.reduce((s, d) => s + d.diarias, 0), 415.94, "série diária soma o total");

r = agregar({ ...base, descontaAlmoco: false, pontos });
perto(r.obras[0].diarias.valor, 464.69, "valor das diárias sem desconto de almoço");

// ---------- contratos, compras e notas, adiantamento ----------
const custos = [
  { id: "k-cafe", obraId: "santa", categoria: "Outros", tipo: "Direto", descricao: "Café", valorPrevisto: 16.3, valorRealizado: 16.3, data: "2026-12-08", pessoa: "Gustavo " },
  { obraId: "santa", categoria: "Outros", tipo: "Direto", descricao: "Impressão", valorPrevisto: 17, valorRealizado: 17, data: "2026-12-07", pessoa: "Lucas" },
  { obraId: "postim", categoria: "Terceiros", tipo: "Direto", descricao: "Pintura terceirizada", valorPrevisto: 1000, valorRealizado: null, data: "2026-12-10" },
];
const desembolsos = [
  { id: "d-parafuso", local: "Casa do Parafuso", obraId: "postim", pessoa: "Gustavo", item: "Parafuso", categoria: "Material", valor: 238, data: "2026-12-03" },
  { id: "d-adiant", obraId: "postim", pessoa: "Igor", item: "Adiantamento Igor", categoria: "Adiantamento", valor: 300, data: "2026-12-04" },
];
r = agregar({ ...base, descontaAlmoco: true, pontos, custos, desembolsos });
assert.equal(r.obras.length, 2, "obra sem custo não aparece");
assert.equal(r.obras[0].nome, "Postim Energy", "ordenado pelo maior total");
perto(r.obras[0].contratos.valor, 1000, "terceiros (previsto) entra em contratos");
assert.equal(r.obras[0].contratos.itens[0].previsto, true);
perto(r.obras[0].compras.valor, 238, "adiantamento NÃO soma em compras");
perto(r.obras[0].compras.adiantado, 300, "adiantado à parte");
perto(r.obras[0].total, 1238, "total Postim");
perto(r.obras[1].compras.valor, 33.3, "Santa Ruth: café + impressão");
perto(r.obras[1].total, 449.24, "Santa Ruth: diárias + compras");
perto(r.totais.total, 1238 + 449.24, "total geral");
perto(r.porDia.reduce((s, d) => s + d.diarias + d.contratos + d.compras, 0), r.totais.total, "série diária soma o total geral", 0.02);

// cada nota carrega id, origem e local (a tela "Notas e compras" usa isso para listar e excluir)
const parafuso = r.obras[0].compras.itens.find((i) => i.descricao === "Parafuso")!;
assert.equal(parafuso.id, "d-parafuso");
assert.equal(parafuso.origem, "desembolso");
assert.equal(parafuso.local, "Casa do Parafuso");
const adiant = r.obras[0].compras.itens.find((i) => i.descricao === "Adiantamento Igor")!;
assert.equal(adiant.origem, "desembolso");
assert.equal(adiant.local, null, "desembolso sem local vem com local nulo");
assert.equal(adiant.abate, true);
const cafe = r.obras[1].compras.itens.find((i) => i.descricao === "Café")!;
assert.equal(cafe.origem, "custo");
assert.equal(cafe.id, "k-cafe");

// custo avulso com dono (quem pagou do bolso): a tela de Notas e compras mostra o "pago por"
assert.equal(cafe.pessoa, "Gustavo", "dono do custo vem sem espaço sobrando");
const impressao = r.obras[1].compras.itens.find((i) => i.descricao === "Impressão")!;
assert.equal(impressao.pessoa, "Lucas");
assert.equal(r.obras[0].contratos.itens[0].pessoa, null, "custo sem dono continua sem dono");
assert.equal(parafuso.pessoa, "Gustavo", "o dono dos desembolsos segue como antes");

// ---------- valor fixo: conta uma vez só, no mês do 1º ponto ----------
const gerson = { obraId: "santa", ...pessoa("gerson", "Gerson", null), regime: "Fixo", valorFixo: 5000, dia: "2026-12-07", entrada: "07:00", saida: "17:00" };
r = agregar({ ...base, descontaAlmoco: true, pontos: [gerson], primeiroPontoFixo: { "santa|gerson": "2026-11-20" } });
assert.equal(r.obras.length, 0, "fixo cujo 1º ponto foi em novembro não entra em dezembro");
r = agregar({ ...base, descontaAlmoco: true, pontos: [gerson], primeiroPontoFixo: { "santa|gerson": "2026-12-07" } });
assert.equal(r.obras.length, 1);
perto(r.obras[0].contratos.valor, 5000, "fixo no mês do 1º ponto");
assert.equal(r.obras[0].contratos.itens[0].origem, "fixo");
assert.equal(r.obras[0].diarias.quantidade, 0, "fixo não vira diária");

// ---------- custo com dono em branco, nulo ou ausente: vira "sem dono" ----------
r = agregar({
  ...base,
  descontaAlmoco: true,
  pontos: [],
  custos: [
    { obraId: "santa", categoria: "Outros", tipo: "Direto", descricao: "A", valorPrevisto: 5, valorRealizado: 5, data: "2026-12-02", pessoa: "   " },
    { obraId: "santa", categoria: "Outros", tipo: "Direto", descricao: "B", valorPrevisto: 7, valorRealizado: 7, data: "2026-12-02", pessoa: null },
    { obraId: "santa", categoria: "Outros", tipo: "Direto", descricao: "C", valorPrevisto: 9, valorRealizado: 9, data: "2026-12-02" },
  ],
});
assert.deepEqual(
  r.obras[0].compras.itens.map((i) => i.pessoa),
  [null, null, null],
  "dono em branco, nulo ou ausente = sem dono"
);
perto(r.obras[0].compras.valor, 21, "o dono não muda o valor");

// ---------- mês sem nada ----------
r = agregar({ ...base, mes: 2, descontaAlmoco: true, pontos: [] });
assert.equal(r.obras.length, 0);
assert.equal(r.porDia.length, 28, "fevereiro/2026 tem 28 dias");
perto(r.totais.total, 0, "mês vazio");

console.log("OK — todos os testes de Contas a pagar passaram");
