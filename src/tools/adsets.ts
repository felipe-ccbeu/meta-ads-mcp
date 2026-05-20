import { metaGet, metaPostFieldsWithToken } from '../meta.js';
import type { ToolHandlerFn } from './types.js';
import { ok } from './types.js';

const AD_ACCOUNT = () => {
  const id = process.env.META_AD_ACCOUNT_ID;
  if (!id) throw new Error('META_AD_ACCOUNT_ID not set');
  return id;
};

const PLACEMENT_MAP: Record<string, object> = {
  feed:   { publisher_platforms: ['instagram'], instagram_positions: ['feed'] },
  story:  { publisher_platforms: ['instagram'], instagram_positions: ['story'] },
  reels:  { publisher_platforms: ['instagram'], instagram_positions: ['reels'] },
  all:    {},
};

export const definitions = [
  {
    name: 'get_adsets',
    description: 'Lista Ad Sets de uma campanha ou da conta inteira, com status, orçamento e placement.',
    inputSchema: {
      type: 'object',
      properties: {
        campaign_id: { type: 'string', description: 'ID da campanha (opcional — se omitido lista todos da conta)' },
      },
      required: [],
    },
  },
  {
    name: 'create_adset',
    description: 'Cria um Ad Set dentro de uma campanha existente com targeting, orçamento e placement.',
    inputSchema: {
      type: 'object',
      properties: {
        campaign_id: { type: 'string', description: 'ID da campanha onde o Ad Set será criado' },
        name: { type: 'string', description: 'Nome do Ad Set' },
        daily_budget: {
          type: 'number',
          description: 'Orçamento diário em centavos (mínimo: 1500 = R$15,00)',
        },
        placement: {
          type: 'string',
          enum: ['feed', 'story', 'reels', 'all'],
          description: 'Placement do Instagram. Padrão: feed',
        },
        optimization_goal: {
          type: 'string',
          enum: ['LINK_CLICKS', 'LANDING_PAGE_VIEWS', 'REACH', 'IMPRESSIONS', 'APP_INSTALLS'],
          description: 'Meta de otimização. Padrão: LINK_CLICKS',
        },
        countries: {
          type: 'array',
          items: { type: 'string' },
          description: 'Códigos de país ISO-2. Padrão: ["BR"]',
        },
        age_min: { type: 'number', description: 'Idade mínima. Padrão: 22' },
        age_max: { type: 'number', description: 'Idade máxima. Padrão: 38' },
        start_time: { type: 'string', description: 'Data/hora de início ISO-8601. Padrão: agora' },
        status: {
          type: 'string',
          enum: ['ACTIVE', 'PAUSED'],
          description: 'Status inicial. Padrão: PAUSED',
        },
      },
      required: ['campaign_id', 'name', 'daily_budget'],
    },
  },
];

export const handlers: Record<string, ToolHandlerFn> = {
  async get_adsets(args) {
    const { campaign_id } = args as { campaign_id?: string };
    const path = campaign_id ? `/${campaign_id}/adsets` : `/${AD_ACCOUNT()}/adsets`;
    const data = await metaGet<{ data: unknown[] }>(path, {
      fields: 'id,name,status,daily_budget,optimization_goal,billing_event,targeting',
    });
    return ok(JSON.stringify(data.data, null, 2));
  },

  async create_adset(args) {
    const {
      campaign_id,
      name,
      daily_budget,
      placement = 'feed',
      optimization_goal = 'LINK_CLICKS',
      countries = ['BR'],
      age_min = 22,
      age_max = 38,
      start_time,
      status = 'PAUSED',
    } = args as {
      campaign_id: string;
      name: string;
      daily_budget: number;
      placement?: string;
      optimization_goal?: string;
      countries?: string[];
      age_min?: number;
      age_max?: number;
      start_time?: string;
      status?: string;
    };

    if (daily_budget < 1500) {
      throw new Error(`Orçamento mínimo é R$15,00 (1500 centavos). Recebido: ${daily_budget}`);
    }

    const placementTargeting = PLACEMENT_MAP[placement] ?? {};

    const fields: Record<string, string> = {
      name,
      campaign_id,
      daily_budget: String(daily_budget),
      billing_event: 'IMPRESSIONS',
      optimization_goal,
      bid_strategy: 'LOWEST_COST_WITHOUT_CAP',
      targeting: JSON.stringify({
        geo_locations: { countries },
        age_min,
        age_max,
        targeting_automation: { advantage_audience: 0 },
        ...placementTargeting,
      }),
      status,
    };

    if (start_time) fields['start_time'] = start_time;

    const adset = await metaPostFieldsWithToken<{ id: string }>(`/${AD_ACCOUNT()}/adsets`, fields);

    return ok(
      `✓ Ad Set criado: ${adset.id}\n  Nome: ${name}\n  Placement: ${placement}\n  Status: ${status}\n  Orçamento diário: R$${(daily_budget / 100).toFixed(2)}`
    );
  },
};
