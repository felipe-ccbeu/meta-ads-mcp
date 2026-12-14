import * as account from './account.js';
import * as audiences from './audiences.js';
import * as campaigns from './campaigns.js';
import * as ads from './ads.js';
import * as adsets from './adsets.js';
import * as images from './images.js';
import * as videos from './videos.js';
import * as pixel from './pixel.js';
import * as creatives from './creatives.js';
import type { ToolHandlerFn, ToolResult } from './types.js';
import { err } from './types.js';
import { CONFIRM_PROP } from '../safety.js';

// Ferramentas que gastam dinheiro ou apagam: ganham a propriedade `confirm` no schema.
const CONFIRM_TOOLS = new Set(['toggle_ad', 'delete_ad', 'update_adset', 'create_adset', 'create_campaign', 'toggle_campaign', 'delete_adset', 'delete_campaign', 'delete_audience']);

function withConfirm<T extends { name: string; inputSchema: { properties: object } }>(def: T): T {
  if (!CONFIRM_TOOLS.has(def.name)) return def;
  return {
    ...def,
    inputSchema: { ...def.inputSchema, properties: { ...def.inputSchema.properties, confirm: CONFIRM_PROP } },
  } as T;
}

export const allDefinitions = [
  ...account.definitions,
  ...audiences.definitions,
  ...campaigns.definitions,
  ...ads.definitions,
  ...adsets.definitions,
  ...images.definitions,
  ...videos.definitions,
  ...pixel.definitions,
  ...creatives.definitions,
].map(withConfirm);

const allHandlers: Record<string, ToolHandlerFn> = {
  ...account.handlers,
  ...audiences.handlers,
  ...campaigns.handlers,
  ...ads.handlers,
  ...adsets.handlers,
  ...images.handlers,
  ...videos.handlers,
  ...pixel.handlers,
  ...creatives.handlers,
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
