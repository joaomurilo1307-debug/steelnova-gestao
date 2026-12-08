// Teste do cálculo puro de "Caixa e previsão" e das datas de Brasília — roda só no CI da branch de verificação (não vai para a main).
import assert from "node:assert/strict";
import { calcularCaixaPrevisao, ehSaldoDeCaixa } from "../src/lib/caixaPrevisaoCalc";
import { diaUTC, hojeSP } from "../src/lib/datas";

function perto(a: number, b: number, msg: string, eps = 0.005) {
  assert.ok(Math.abs(a - b) < eps, `${msg}: esperado ${b}, veio ${a}`);
}

// ---------- datas (Brasília = UTC−3) ----------
assert.equal(hojeSP(new Date("2026-12-08T15:00:00Z")), "2026-12-08", "tarde de 08/12");
assert.equal(hojeSP(new Date("2026-12-09T02:30:00Z")), "2026-12-08", "23h30 em Brasília ainda é dia 08");
assert.equal(hojeSP(new Date("2026-12-09T03:00:00Z")), "2026-12-09", "meia-noite em Brasília vira o dia");
assert.equal(hojeSP(new Date("2027-01-01T01:00:00Z")), "2026-12-31", "virada de ano");
assert.equal(diaUTC("2026-12-08").toISOString(), "2026-12-08T00:00:00.000Z");

// ---------- o que conta como "saldo em caixa" ----------
assert.ok(ehSaldoDeCaixa("Saldo em caixa"));
assert.ok(ehSaldoDeCaixa("  saldo EM caixa "));
assert.ok(!ehSaldoDeCaixa("Saldo em caixa da obra"));
assert.ok(!ehSaldoDeCaixa("Nota fiscal"));

// ---------- cenário de 08/12/2026 ----------
const lancamentos = [
  { id: "a", descricao: "Saldo em caixa", valor: 8000, data: "2026-09-29", criadoEm: "2026-09-29T17:28:43.784Z" },
  { id: "b", descricao: "Saldo em caixa", valor: 3400, data: "2026-12-08", criadoEm: "2026-12-08T18:00:00.000Z" },
  { id: "c", descricao: "Nota fiscal", valor: 999, data: "2026-12-08", criadoEm: "2026-12-08T18:05:00.000Z" },
];
const obras = [
  { id: "santa", nome: "Cobertura Santa Ruth ", cliente: "Santa Ruth", status: "EM_ANDAMENTO", valorContrato: 20000, medido: 5000 },
  { id: "zerada", nome: "Posto Pires", cliente: "Família Pires", status: "PLANEJAMENTO", valorContrato: 0, medido: 0 },
  { id: "ronan", nome: "Ronan", cliente: "Ronan", status: "CONCLUIDA", valorContrato: 2300, medido: 0 },
  { id: "excedida", nome: "Medida a mais", cliente: "X", status: "CONCLUIDA", valorContrato: 1000, medido: 1200 },
];
const contas = { total: 449.24, diarias: 415.94, contratos: 0, compras: 33.3 };

const r = calcularCaixaPrevisao({ hoje: "2026-12-08", lancamentos, obras, contasDoMes: contas });
assert.equal(r.mes, "2026-12");
assert.equal(r.caixa?.id, "b", "vale o saldo mais recente");
perto(r.caixa!.valor, 3400, "caixa hoje");
assert.equal(r.historico.length, 2, "só os saldos de caixa entram no histórico (a nota fiscal não)");
assert.equal(r.historico[0].id, "b");
assert.equal(r.historico[1].id, "a", "o saldo antigo continua guardado");
assert.equal(r.obras.length, 3, "obra zerada e sem medição não aparece");
assert.equal(r.obras[0].nome, "Cobertura Santa Ruth", "nome sem espaço sobrando, maior a receber primeiro");
perto(r.obras[0].aReceber, 15000, "Santa Ruth: 20.000 − 5.000");
assert.equal(r.obras[1].nome, "Ronan");
perto(r.obras[1].aReceber, 2300, "Ronan a receber");
perto(r.obras.find((o) => o.obraId === "excedida")!.aReceber, 0, "medido acima do contrato não gera a receber negativo");
perto(r.totais.aReceber, 17300, "total a receber");
perto(r.totais.contrato, 23300, "total de contratos");
perto(r.totais.medido, 6200, "total medido");
perto(r.totais.saldo!, 3400 + 17300 - 449.24, "saldo = caixa + a receber − contas do mês");
perto(r.contasDoMes.total, 449.24, "contas do mês repassadas");

// ---------- sem nenhum saldo lançado ----------
const vazio = calcularCaixaPrevisao({ hoje: "2026-12-08", lancamentos: [], obras, contasDoMes: contas });
assert.equal(vazio.caixa, null);
assert.equal(vazio.totais.saldo, null, "sem caixa não há saldo");
assert.equal(vazio.historico.length, 0);

// ---------- saldo com data futura (digitado errado) não vira o "caixa de hoje" ----------
const futuro = calcularCaixaPrevisao({
  hoje: "2026-12-08",
  lancamentos: [
    { id: "x", descricao: "Saldo em caixa", valor: 100, data: "2026-12-20", criadoEm: "2026-12-08T10:00:00.000Z" },
    { id: "y", descricao: "Saldo em caixa", valor: 3400, data: "2026-12-08", criadoEm: "2026-12-08T09:00:00.000Z" },
  ],
  obras: [],
  contasDoMes: { total: 0, diarias: 0, contratos: 0, compras: 0 },
});
assert.equal(futuro.caixa?.id, "y");
const soFuturo = calcularCaixaPrevisao({
  hoje: "2026-12-08",
  lancamentos: [{ id: "x", descricao: "Saldo em caixa", valor: 100, data: "2026-12-20", criadoEm: "2026-12-08T10:00:00.000Z" }],
  obras: [],
  contasDoMes: { total: 0, diarias: 0, contratos: 0, compras: 0 },
});
assert.equal(soFuturo.caixa?.id, "x", "só existe um saldo e ele é futuro: melhor mostrar do que ficar sem caixa");

// ---------- dois saldos no mesmo dia: vale o lançado por último ----------
const mesmoDia = calcularCaixaPrevisao({
  hoje: "2026-12-08",
  lancamentos: [
    { id: "m1", descricao: "Saldo em caixa", valor: 3000, data: "2026-12-08", criadoEm: "2026-12-08T09:00:00.000Z" },
    { id: "m2", descricao: "Saldo em caixa", valor: 3400, data: "2026-12-08", criadoEm: "2026-12-08T17:00:00.000Z" },
  ],
  obras: [],
  contasDoMes: { total: 0, diarias: 0, contratos: 0, compras: 0 },
});
assert.equal(mesmoDia.caixa?.id, "m2");
perto(mesmoDia.caixa!.valor, 3400, "o último lançado no dia");

// ---------- centavos ----------
const centavos = calcularCaixaPrevisao({
  hoje: "2026-12-08",
  lancamentos: [{ id: "k", descricao: "Saldo em caixa", valor: 100.005, data: "2026-12-08", criadoEm: "2026-12-08T09:00:00.000Z" }],
  obras: [{ id: "o", nome: "Obra", cliente: "C", status: "EM_ANDAMENTO", valorContrato: 1000.1, medido: 333.33 }],
  contasDoMes: { total: 10.015, diarias: 10.015, contratos: 0, compras: 0 },
});
perto(centavos.obras[0].aReceber, 666.77, "a receber arredondado em centavos", 0.0001);

console.log("OK — todos os testes de Caixa e previsão e de datas passaram");
