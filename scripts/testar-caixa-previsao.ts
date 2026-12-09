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

// ======================================================================================
// Fase 3 — controle de caixa (entradas e saídas), obras pagas (Encerrar) e "não contar duas vezes"
// ======================================================================================
const SEM_CONTAS = { total: 0, diarias: 0, contratos: 0, compras: 0 };

// sem nenhum movimento: tudo como antes (caixaAtual = saldo conferido; campos novos vazios)
assert.equal(r.caixaAtual, 3400, "sem movimentos o caixa de hoje é o saldo conferido");
assert.deepEqual(r.desdeSaldo, { entradas: 0, saidas: 0 });
assert.equal(r.movimentos.length, 0);
assert.equal(r.obrasPagas.length, 0, "sem obra encerrada a lista de pagas fica vazia");
assert.equal(r.mesMovimentos, "2026-12");
assert.deepEqual(r.resumoMes, { entradas: 0, saidas: 0, resultado: 0 });

const lanc2 = [
  { id: "a", descricao: "Saldo em caixa", valor: 8000, data: "2026-09-29", criadoEm: "2026-09-29T17:28:43.784Z", tipo: "ENTRADA" },
  { id: "b", descricao: "Saldo em caixa", valor: 3400, data: "2026-12-08", criadoEm: "2026-12-08T18:00:00.000Z", tipo: "ENTRADA" },
  // conta: depois do saldo conferido, data de hoje
  { id: "m1", descricao: "Recebimento — Santa Ruth", valor: 15000, data: "2026-12-08", criadoEm: "2026-12-08T19:00:00.000Z", tipo: "ENTRADA", pessoa: "Santa Ruth", obraId: "santa", medicaoId: "med1", encerrouObra: true },
  { id: "m2", descricao: "Contadora", valor: 449.24, data: "2026-12-08", criadoEm: "2026-12-08T19:05:00.000Z", tipo: "SAIDA", pessoa: "Contabilidade" },
  // NÃO conta: lançada ANTES do saldo conferido, no mesmo dia (já está no saldo)
  { id: "m3", descricao: "Pix antigo", valor: 777, data: "2026-12-08", criadoEm: "2026-12-08T17:00:00.000Z", tipo: "ENTRADA" },
  // NÃO conta: lançada depois, mas com data ANTERIOR à do saldo (o saldo já reflete aquele dia)
  { id: "m4", descricao: "Esquecida da semana passada", valor: 999, data: "2026-12-05", criadoEm: "2026-12-08T19:10:00.000Z", tipo: "ENTRADA" },
  // NÃO conta: data futura
  { id: "m5", descricao: "Futura", valor: 50, data: "2026-12-20", criadoEm: "2026-12-08T19:15:00.000Z", tipo: "SAIDA" },
  // ignorado: lançamento antigo de Finanças > Caixa (tipo diferente)
  { id: "m6", descricao: "Salário", valor: 300, data: "2026-12-08", criadoEm: "2026-12-08T19:20:00.000Z", tipo: "Salário" },
  // conta: tipo em minúsculas também vale
  { id: "m7", descricao: "em minúsculas", valor: 100, data: "2026-12-08", criadoEm: "2026-12-08T19:25:00.000Z", tipo: "saida" },
];
const obras2 = [
  { id: "santa", nome: "Cobertura Santa Ruth", cliente: "Santa Ruth", status: "EM_ANDAMENTO", valorContrato: 20000, medido: 20000, pagaEm: "2026-12-08" },
  { id: "lav", nome: "Lavatório", cliente: "A definir", status: "CONCLUIDA", valorContrato: 8000, medido: 0 },
  { id: "velha", nome: "Obra velha paga", cliente: "X", status: "CONCLUIDA", valorContrato: 5000, medido: 0, pagaEm: "2026-11-30" },
  { id: "parcial", nome: "Recebida em parte", cliente: "Y", status: "EM_ANDAMENTO", valorContrato: 20000, medido: 8000, pagaEm: null },
];
const f3 = calcularCaixaPrevisao({ hoje: "2026-12-08", lancamentos: lanc2, obras: obras2, contasDoMes: { total: 449.24, diarias: 415.94, contratos: 0, compras: 33.3 } });

perto(f3.caixa!.valor, 3400, "o saldo conferido continua sendo a base");
assert.equal(f3.caixa?.id, "b");
perto(f3.desdeSaldo.entradas, 15000, "só a entrada lançada depois do saldo, com data de hoje, conta");
perto(f3.desdeSaldo.saidas, 549.24, "saídas que contam: 449,24 + 100 (a futura não)");
perto(f3.caixaAtual!, 3400 + 15000 - 449.24 - 100, "caixa hoje = saldo + entradas − saídas desde o saldo");
assert.equal(f3.historico.length, 2, "movimentos não entram no histórico de saldos");

// lista do mês: 6 movimentos (o lançamento de tipo antigo e os saldos ficam de fora), do mais novo para o mais antigo
assert.equal(f3.mesMovimentos, "2026-12");
assert.deepEqual(f3.movimentos.map((m) => m.id), ["m5", "m7", "m2", "m1", "m3", "m4"]);
const porId = (id: string) => f3.movimentos.find((m) => m.id === id)!;
assert.equal(porId("m1").contaNoCaixa, true);
assert.equal(porId("m2").contaNoCaixa, true);
assert.equal(porId("m7").contaNoCaixa, true);
assert.equal(porId("m3").contaNoCaixa, false, "lançada antes do saldo: já está nele");
assert.equal(porId("m4").contaNoCaixa, false, "data anterior ao saldo: já está nele");
assert.equal(porId("m5").contaNoCaixa, false, "data futura não conta");
assert.equal(porId("m1").tipo, "ENTRADA");
assert.equal(porId("m7").tipo, "SAIDA", "tipo em minúsculas é aceito e normalizado");
assert.equal(porId("m1").recebimento, true, "tem medição ligada = veio de um recebimento de obra");
assert.equal(porId("m1").encerrouObra, true);
assert.equal(porId("m1").obraNome, "Cobertura Santa Ruth", "nome da obra do recebimento");
assert.equal(porId("m2").recebimento, false);
assert.equal(porId("m2").obraNome, null);
perto(f3.resumoMes.entradas, 15000 + 777 + 999, "resumo do mês soma tudo o que foi lançado no mês");
perto(f3.resumoMes.saidas, 449.24 + 50 + 100, "idem saídas");
perto(f3.resumoMes.resultado, 16776 - 599.24, "resultado do mês = entradas − saídas");

// outro mês e mês inválido
const f3nov = calcularCaixaPrevisao({ hoje: "2026-12-08", mesMovimentos: "2026-11", lancamentos: lanc2, obras: obras2, contasDoMes: SEM_CONTAS });
assert.equal(f3nov.mesMovimentos, "2026-11");
assert.equal(f3nov.movimentos.length, 0, "novembro não tem movimentos");
perto(f3nov.caixaAtual!, f3.caixaAtual!, "trocar o mês da lista não muda o caixa de hoje");
const f3ruim = calcularCaixaPrevisao({ hoje: "2026-12-08", mesMovimentos: "abc", lancamentos: lanc2, obras: obras2, contasDoMes: SEM_CONTAS });
assert.equal(f3ruim.mesMovimentos, "2026-12", "mês inválido volta para o mês de hoje");

// obras pagas (Encerrar): saem do "A receber" e vão para "Obras pagas"
assert.deepEqual(f3.obras.map((o) => o.obraId), ["parcial", "lav"], "a receber: só as não encerradas, maior valor primeiro");
perto(f3.obras[0].aReceber, 12000, "parcial: 20.000 − 8.000");
perto(f3.obras[1].aReceber, 8000, "lavatório: contrato inteiro");
assert.deepEqual(f3.obrasPagas.map((o) => o.obraId), ["santa", "velha"], "pagas: a encerrada mais recente primeiro");
assert.equal(f3.obrasPagas[0].pagaEm, "2026-12-08");
perto(f3.totais.aReceber, 20000, "total a receber ignora as obras pagas (a velha paga tinha 5.000 em aberto no contrato)");
perto(f3.totais.contrato, 28000, "total de contratos também só das não encerradas");
perto(f3.totais.saldo!, f3.caixaAtual! + 20000 - 449.24, "saldo possível usa o caixa de hoje com os movimentos");

// sem saldo conferido, mas com movimentos: não há base para somar
const semBase = calcularCaixaPrevisao({
  hoje: "2026-12-08",
  lancamentos: [{ id: "x", descricao: "Pix", valor: 100, data: "2026-12-08", criadoEm: "2026-12-08T10:00:00.000Z", tipo: "ENTRADA" }],
  obras: [],
  contasDoMes: SEM_CONTAS,
});
assert.equal(semBase.caixa, null);
assert.equal(semBase.caixaAtual, null, "sem saldo conferido não existe caixa de hoje");
assert.equal(semBase.totais.saldo, null);
assert.equal(semBase.movimentos.length, 1, "o movimento aparece na lista mesmo sem saldo");

// uma entrada chamada "Saldo em caixa" é tratada como saldo, nunca como movimento (a API bloqueia esse nome)
const chamadaSaldo = calcularCaixaPrevisao({
  hoje: "2026-12-08",
  lancamentos: [{ id: "s", descricao: " saldo em CAIXA ", valor: 500, data: "2026-12-08", criadoEm: "2026-12-08T10:00:00.000Z", tipo: "ENTRADA" }],
  obras: [],
  contasDoMes: SEM_CONTAS,
});
assert.equal(chamadaSaldo.movimentos.length, 0);
assert.equal(chamadaSaldo.caixa?.id, "s");

// centavos nos movimentos
const cent = calcularCaixaPrevisao({
  hoje: "2026-12-08",
  lancamentos: [
    { id: "s", descricao: "Saldo em caixa", valor: 100.1, data: "2026-12-08", criadoEm: "2026-12-08T10:00:00.000Z", tipo: "ENTRADA" },
    { id: "e", descricao: "Pix", valor: 0.2, data: "2026-12-08", criadoEm: "2026-12-08T11:00:00.000Z", tipo: "ENTRADA" },
    { id: "t", descricao: "Troco", valor: 0.1, data: "2026-12-08", criadoEm: "2026-12-08T12:00:00.000Z", tipo: "SAIDA" },
  ],
  obras: [],
  contasDoMes: SEM_CONTAS,
});
perto(cent.caixaAtual!, 100.2, "100,10 + 0,20 − 0,10 sem erro de ponto flutuante", 0.0001);

console.log("OK — todos os testes de Caixa e previsão e de datas passaram");
