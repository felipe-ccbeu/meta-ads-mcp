import { metaGet } from '../meta.js';
import type { ToolHandlerFn } from './types.js';
import { ok } from './types.js';

const AD_ACCOUNT = () => {
  const id = process.env.META_AD_ACCOUNT_ID;
  if (!id) throw new Error('META_AD_ACCOUNT_ID not set');
  return id;
};

export const definitions = [
  {
    name: 'get_campaigns',
    description: 'Lista todas as campanhas da conta de Ads com status e objetivo.',
    inputSchema: { type: 'object', properties: {}, required: [] },
  },
  {
    name: 'get_campaign_insights',
    description:
      'Retorna métricas de performance (impressões, cliques, gasto, CTR, CPC, alcance) de uma campanha.',
    inputSchema: {
      type: 'object',
      properties: {
        campaign_id: { type: 'string', description: 'ID da campanha' },
        date_range: {
          type: 'string',
          description:
            'Preset do período: last_7d | last_14d | last_30d | last_90d | this_month | last_month. Padrão: last_30d',
        },
        since: { type: 'string', description: 'Data início YYYY-MM-DD (ignora date_range)' },
        until: { type: 'string', description: 'Data fim YYYY-MM-DD (ignora date_range)' },
      },
      required: ['campaign_id'],
    },
  },
];

export const handlers: Record<string, ToolHandlerFn> = {
  async get_campaigns() {
    const data = await metaGet<{ data: unknown[] }>(
      `/${AD_ACCOUNT()}/campaigns`,
      { fields: 'id,name,status,objective,created_time,daily_budget,lifetime_budget' }
    );
    return ok(JSON.stringify(data.data, null, 2));
  },

  async get_campaign_insights(args) {
    const { campaign_id, date_range, since, until } = args as {
      campaign_id: string;
      date_range?: string;
      since?: string;
      until?: string;
    };

    const params: Record<string, string> = {
      fields: 'impressions,clicks,spend,ctr,cpc,reach,actions,cost_per_action_type',
    };

    if (since && until) {
      params['time_range'] = JSON.stringify({ since, until });
    } else {
      params['date_preset'] = date_range ?? 'last_30d';
    }

    const data = await metaGet(`/${campaign_id}/insights`, params);
    return ok(JSON.stringify(data, null, 2));
  },
};
