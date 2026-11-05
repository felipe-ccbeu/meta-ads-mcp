// Travas de segurança do servidor: teto de orçamento e confirmação explícita.
import { parseMaxDailyBudget } from './config.js';

/** Propriedade `confirm` acrescentada ao schema das ferramentas que gastam dinheiro ou apagam. */
export const CONFIRM_PROP = {
  type: 'boolean',
  description:
    'Obrigatório (true) para ativar, apagar ou criar já ativo. Só envie true depois de confirmar com o usuário.',
};

/** Falha se o orçamento diário (em centavos) passar do MAX_DAILY_BUDGET do produto. Sem teto, não faz nada. */
export function assertBudgetWithinCap(dailyBudget: number, env: NodeJS.ProcessEnv = process.env): void {
  const cap = parseMaxDailyBudget(env.MAX_DAILY_BUDGET);
  if (cap !== undefined && dailyBudget > cap) {
    throw new Error(
      `Orçamento diário de ${dailyBudget} centavos acima do teto MAX_DAILY_BUDGET (${cap}) configurado para este produto.`
    );
  }
}

/** ID da Meta é numérico. Em ações destrutivas, recusa qualquer outra coisa para não montar uma rota diferente da pretendida. */
export function requireNumericId(valor: unknown, campo: string): string {
  if (typeof valor !== 'string' || !/^\d+$/.test(valor)) {
    throw new Error(`${campo} inválido ("${String(valor ?? '')}"): use o ID numérico.`);
  }
  return valor;
}

/** Exige `confirm: true` (booleano exato). */
export function requireConfirm(args: Record<string, unknown>, acao: string): void {
  if (args.confirm !== true) {
    throw new Error(
      `A ação "${acao}" exige confirmação explícita: confirme com o usuário e repita a chamada com confirm: true.`
    );
  }
}
