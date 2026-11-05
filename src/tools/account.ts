import { metaGet } from '../meta.js';
import { loadConfig } from '../config.js';
import type { ToolHandlerFn } from './types.js';
import { ok } from './types.js';

export const definitions = [
  {
    name: 'whoami',
    description:
      'Mostra em qual produto e conta de anúncios este servidor está operando (produto, conta, Página). Só lê; use antes de criar ou alterar algo.',
    inputSchema: { type: 'object', properties: {}, required: [] },
  },
  {
    name: 'list_pixels',
    description:
      'Lista os pixels da conta de anúncios (ID, nome, último disparo). Só lê; use para achar o pixel_id de campanhas de conversão.',
    inputSchema: { type: 'object', properties: {}, required: [] },
  },
];

export const handlers: Record<string, ToolHandlerFn> = {
  async list_pixels() {
    const cfg = loadConfig();
    const data = await metaGet<{ data: unknown[] }>(`/${cfg.accountId}/adspixels`, {
      fields: 'id,name,last_fired_time,is_unavailable',
    });
    return ok(JSON.stringify(data.data, null, 2));
  },

  async whoami() {
    const cfg = loadConfig();
    const account = await metaGet<{ name?: string; account_status?: number }>(`/${cfg.accountId}`, {
      fields: 'name,account_status',
    });
    return ok(
      JSON.stringify(
        {
          product: cfg.productLabel ?? null,
          account_id: cfg.accountId,
          account_name: account.name ?? null,
          account_status: account.account_status === 1 ? 'ATIVA' : `status=${account.account_status ?? '?'}`,
          page_id: cfg.pageId,
        },
        null,
        2
      )
    );
  },
};
