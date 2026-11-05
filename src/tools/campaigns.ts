import { metaGet, metaPost, metaPostFields, metaDelete } from '../meta.js';
import type { ToolHandlerFn } from './types.js';
import { ok, okIn } from './types.js';
import { requireConfirm, requireNumericId } from '../safety.js';

const AD_ACCOUNT = () => {
  const id = process.env.META_AD_ACCOUNT_ID;
  if (!id) throw new Error('META_AD_ACCOUNT_ID not set');
  return id;
};

export const definitions = [
  {
    name: 'create_campaign',
    description: 'Cria uma nova campanha na conta de Ads do Facebook.',
    inputSchema: {
      type: 'object',
      properties: {
        name: { type: 'string', description: 'Nome da campanha' },
        objective: {
          type: 'string',
          description: 'Objetivo da campanha: OUTCOME_AWARENESS | OUTCOME_TRAFFIC | OUTCOME_ENGAGEMENT | OUTCOME_LEADS | OUTCOME_APP_PROMOTION | OUTCOME_SALES. Padrão: OUTCOME_AWARENESS',
        },
        status: {
          type: 'string',
          description: 'Status inicial: ACTIVE | PAUSED. Padrão: PAUSED',
        },
        special_ad_categories: {
          type: 'array',
          items: { type: 'string' },
          description: 'Categorias especiais (ex: CREDIT, EMPLOYMENT, HOUSING). Padrão: [] (nenhuma)',
        },
      },
      required: ['name'],
    },
  },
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
  {
    name: 'get_ad_insights',
    description:
      'Resultados POR ANÚNCIO (uma linha por anúncio): impressões, cliques, gasto, CTR, CPC, alcance e ações. Informe campaign_id, adset_id ou ad_id para filtrar; sem nenhum, traz todos os anúncios da conta.',
    inputSchema: {
      type: 'object',
      properties: {
        campaign_id: { type: 'string', description: 'ID da campanha (traz todos os anúncios dela)' },
        adset_id: { type: 'string', description: 'ID do conjunto (traz todos os anúncios dele)' },
        ad_id: { type: 'string', description: 'ID de um anúncio específico' },
        date_range: {
          type: 'string',
          description:
            'Preset do período: last_7d | last_14d | last_30d | last_90d | this_month | last_month. Padrão: last_30d',
        },
        since: { type: 'string', description: 'Data início YYYY-MM-DD (use junto com until; ignora date_range)' },
        until: { type: 'string', description: 'Data fim YYYY-MM-DD (use junto com since; ignora date_range)' },
      },
      required: [],
    },
  },
  {
    name: 'delete_campaign',
    description:
      'Apaga permanentemente uma campanha E todos os conjuntos e anúncios dentro dela. Ação irreversível; exige confirm: true.',
    inputSchema: {
      type: 'object',
      properties: {
        campaign_id: { type: 'string', description: 'ID da campanha a apagar' },
      },
      required: ['campaign_id'],
    },
  },
  {
    name: 'toggle_campaign',
    description: 'Pausa ou ativa uma campanha inteira. Ativar exige confirm: true.',
    inputSchema: {
      type: 'object',
      properties: {
        campaign_id: { type: 'string', description: 'ID da campanha' },
        action: {
          type: 'string',
          enum: ['pause', 'enable'],
          description: 'pause → PAUSED | enable → ACTIVE',
        },
      },
      required: ['campaign_id', 'action'],
    },
  },
  {
    name: 'get_account_balance',
    description:
      'Retorna saldo/faturamento da conta de Ads: saldo devedor atual, limite de gasto, total já gasto, moeda e status da conta.',
    inputSchema: { type: 'object', properties: {}, required: [] },
  },
];

export const handlers: Record<string, ToolHandlerFn> = {
  async create_campaign(args) {
    const { name, objective, status, special_ad_categories } = args as {
      name: string;
      objective?: string;
      status?: string;
      special_ad_categories?: string[];
    };

    const fields: Record<string, string> = {
      name,
      objective: objective ?? 'OUTCOME_AWARENESS',
      status: status ?? 'PAUSED',
      special_ad_categories: JSON.stringify(special_ad_categories ?? []),
      is_adset_budget_sharing_enabled: 'false',
    };

    if (status === 'ACTIVE') requireConfirm(args, 'criar campanha já ativa');

    const data = await metaPostFields<{ id: string }>(
      `/${AD_ACCOUNT()}/campaigns`,
      fields
    );
    return okIn(`✓ Campanha criada: ${data.id}\n  Nome: ${name}\n  Status: ${fields['status']}`);
  },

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

  async get_ad_insights(args) {
    const { campaign_id, adset_id, ad_id, date_range, since, until } = args as {
      campaign_id?: string;
      adset_id?: string;
      ad_id?: string;
      date_range?: string;
      since?: string;
      until?: string;
    };

    const alvos = [campaign_id, adset_id, ad_id].filter((v) => v !== undefined);
    if (alvos.length > 1) {
      throw new Error('Informe apenas um entre ad_id, adset_id e campaign_id (ou nenhum, para a conta toda).');
    }
    if ((since && !until) || (!since && until)) {
      throw new Error('since e until precisam vir juntos (YYYY-MM-DD).');
    }

    const params: Record<string, string> = {
      level: 'ad',
      fields: 'ad_id,ad_name,adset_name,campaign_name,impressions,clicks,spend,ctr,cpc,reach,actions,cost_per_action_type',
    };
    if (since && until) {
      params['time_range'] = JSON.stringify({ since, until });
    } else {
      params['date_preset'] = date_range ?? 'last_30d';
    }

    const alvo = ad_id ?? adset_id ?? campaign_id ?? AD_ACCOUNT();
    const data = await metaGet<{ data: unknown[] }>(`/${alvo}/insights`, params);
    if (!data.data || data.data.length === 0) return ok('Sem dados no período.');
    return ok(JSON.stringify(data.data, null, 2));
  },

  async delete_campaign(args) {
    const campaignId = requireNumericId(args.campaign_id, 'campaign_id');
    requireConfirm(args, 'apagar campanha, conjuntos e anúncios (irreversível)');
    const result = await metaDelete<{ success: boolean }>(`/${campaignId}`);
    return okIn(`✓ Campanha ${campaignId} apagada. success=${result.success}`);
  },

  async toggle_campaign(args) {
    const { campaign_id, action } = args as { campaign_id: string; action: string };
    if (action !== 'pause' && action !== 'enable') {
      throw new Error(`action inválida ("${action}"): use "pause" ou "enable".`);
    }
    if (action === 'enable') requireConfirm(args, 'ativar campanha');
    const novoStatus = action === 'pause' ? 'PAUSED' : 'ACTIVE';
    await metaPost(`/${campaign_id}`, { status: novoStatus });
    return okIn(`Campanha ${campaign_id} → ${novoStatus}`);
  },

  async get_account_balance() {
    const data = await metaGet<Record<string, unknown>>(`/${AD_ACCOUNT()}`, {
      fields:
        'name,account_status,currency,balance,amount_spent,spend_cap,funding_source_details',
    });
    return ok(JSON.stringify(data, null, 2));
  },
};
