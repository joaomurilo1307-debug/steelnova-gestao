// Datas no fuso do Brasil. Itabira/MG fica em UTC−3 e o país não tem horário de verão desde 2019.
// O servidor roda em UTC; "hoje" para o usuário tem de ser o dia de Brasília (às 22h de 08/12 em Brasília
// já são 01h de 09/12 em UTC, e o relatório não pode virar de dia sozinho).
const DESLOCAMENTO_BRASILIA_MS = 3 * 60 * 60 * 1000;

// "yyyy-mm-dd" do dia de hoje em Brasília.
export function hojeSP(agora: Date = new Date()): string {
  return new Date(agora.getTime() - DESLOCAMENTO_BRASILIA_MS).toISOString().slice(0, 10);
}

// Meia-noite UTC do dia informado ("yyyy-mm-dd") — é assim que o sistema grava datas "só dia".
export function diaUTC(iso: string): Date {
  return new Date(`${iso}T00:00:00.000Z`);
}
