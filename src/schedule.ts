// Prazo e orçamento total do conjunto de anúncios (spec F2). Funções puras, sem rede.
import { assertBudgetWithinCap } from './safety.js';

const DIA_MS = 24 * 3600 * 1000;
const MIN_DIARIO = 1500;

function lerData(raw: string, campo: string): number {
  const t = Date.parse(raw);
  if (Number.isNaN(t)) {
    throw new Error(`${campo} inválido ("${raw}"): use data/hora ISO-8601, ex.: 2026-12-31T23:59:00-03:00.`);
  }
  return t;
}

/** Valida a data de término: precisa ser válida, futura e (se houver início) depois do início. */
export function validateEndTime(endTime: string, startTime?: string, agora = Date.now()): number {
  const fim = lerData(endTime, 'end_time');
  if (fim <= agora) throw new Error(`end_time precisa estar no futuro. Recebido: ${endTime}`);
  if (startTime) {
    const inicio = lerData(startTime, 'start_time');
    if (fim <= inicio) throw new Error(`end_time (${endTime}) precisa ser depois de start_time (${startTime}).`);
  }
  return fim;
}

/**
 * Valida o orçamento: exatamente um entre diário e total. O total exige end_time e é comparado ao teto
 * (MAX_DAILY_BUDGET) e ao mínimo pelo equivalente diário. Devolve qual dos dois vale.
 * `exigirUm`: no create é obrigatório informar um; no update pode não informar nenhum.
 */
export function validateBudget(
  o: { dailyBudget?: number; lifetimeBudget?: number; endTime?: string; startTime?: string },
  exigirUm: boolean,
  agora = Date.now()
): 'daily' | 'lifetime' | undefined {
  const { dailyBudget, lifetimeBudget, endTime, startTime } = o;

  if (dailyBudget !== undefined && lifetimeBudget !== undefined) {
    throw new Error('Informe daily_budget ou lifetime_budget, não os dois ao mesmo tempo.');
  }
  if (dailyBudget === undefined && lifetimeBudget === undefined) {
    if (exigirUm) throw new Error('Informe daily_budget (diário) ou lifetime_budget (total, exige end_time).');
    if (endTime) validateEndTime(endTime, startTime, agora);
    return undefined;
  }

  if (endTime) validateEndTime(endTime, startTime, agora);

  if (dailyBudget !== undefined) {
    if (dailyBudget < MIN_DIARIO) {
      throw new Error(`Orçamento mínimo é R$15,00 (${MIN_DIARIO} centavos). Recebido: ${dailyBudget}`);
    }
    assertBudgetWithinCap(dailyBudget);
    return 'daily';
  }

  const total = lifetimeBudget as number;
  if (!Number.isInteger(total) || total <= 0) {
    throw new Error(`lifetime_budget inválido (${total}): use um inteiro positivo em centavos.`);
  }
  if (!endTime) throw new Error('lifetime_budget exige end_time (a Meta distribui o total até a data de término).');

  const fim = validateEndTime(endTime, startTime, agora);
  const inicio = startTime ? lerData(startTime, 'start_time') : agora;
  const dias = Math.max(1, Math.ceil((fim - Math.max(inicio, agora)) / DIA_MS));
  const porDia = Math.ceil(total / dias);
  if (porDia < MIN_DIARIO) {
    throw new Error(
      `lifetime_budget de ${total} centavos em ${dias} dia(s) dá ${porDia} centavos/dia, abaixo do mínimo de ${MIN_DIARIO} (R$15,00/dia).`
    );
  }
  assertBudgetWithinCap(porDia);
  return 'lifetime';
}
