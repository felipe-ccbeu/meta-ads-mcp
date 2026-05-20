import * as campaigns from './campaigns.js';
import * as ads from './ads.js';
import * as adsets from './adsets.js';
import * as images from './images.js';
import type { ToolHandlerFn, ToolResult } from './types.js';
import { err } from './types.js';

export const allDefinitions = [
  ...campaigns.definitions,
  ...ads.definitions,
  ...adsets.definitions,
  ...images.definitions,
];

const allHandlers: Record<string, ToolHandlerFn> = {
  ...campaigns.handlers,
  ...ads.handlers,
  ...adsets.handlers,
  ...images.handlers,
};

export async function dispatch(name: string, args: Record<string, unknown>): Promise<ToolResult> {
  const handler = allHandlers[name];
  if (!handler) throw new Error(`Tool desconhecida: ${name}`);
  try {
    return await handler(args);
  } catch (e) {
    return err(e);
  }
}
