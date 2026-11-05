import { accountTag } from '../config.js';

export type ToolResult = {
  content: Array<{ type: 'text'; text: string }>;
  isError?: boolean;
};

export type ToolHandlerFn = (args: Record<string, unknown>) => Promise<ToolResult>;

export function ok(text: string): ToolResult {
  return { content: [{ type: 'text', text }] };
}

/** Resposta de uma ação de escrita: sempre diz em qual conta aconteceu. */
export function okIn(text: string): ToolResult {
  return ok(`${text}\n  Conta: ${accountTag()}`);
}

export function err(e: unknown): ToolResult {
  const msg = e instanceof Error ? e.message : String(e);
  return { content: [{ type: 'text', text: `Erro: ${msg}` }], isError: true };
}
