export type ToolResult = {
  content: Array<{ type: 'text'; text: string }>;
  isError?: boolean;
};

export type ToolHandlerFn = (args: Record<string, unknown>) => Promise<ToolResult>;

export function ok(text: string): ToolResult {
  return { content: [{ type: 'text', text }] };
}

export function err(e: unknown): ToolResult {
  const msg = e instanceof Error ? e.message : String(e);
  return { content: [{ type: 'text', text: `Erro: ${msg}` }], isError: true };
}
