import { metaGet, metaGetAll, metaPostFieldsWithToken, metaDelete } from '../meta.js';
import type { ToolHandlerFn } from './types.js';
import { ok, okIn } from './types.js';
import { defaultCountries } from '../config.js';
import { requireConfirm, requireNumericId } from '../safety.js';
import { validateBudget } from '../schedule.js';
import { parseTargetingArgs, applyPatch, mergeTargeting, TARGETING_PROPERTIES } from '../targeting.js';

const AD_ACCOUNT = () => {
  const id = process.env.META_AD_ACCOUNT_ID;
  if (!id) throw new Error('META_AD_ACCOUNT_ID not set');
  return id;
};

const PLACEMENT_MAP: Record<string, object> = {
  feed:   { publisher_platforms: ['instagram'], instagram_positions: ['stream'] },
  story:  { publisher_platforms: ['instagram'], instagram_positions: ['story'] },
  reels:  { publisher_platforms: ['instagram'], instagram_positions: ['reels'] },
  all:    {},
};

const EVENT_RE = /^[A-Za-z_]+$/;

/**
 * Monta o promoted_object (pixel + evento de conversão) do conjunto, validando as combinações.
 * Devolve undefined quando não há pixel. `exigirNaConversao`: OFFSITE_CONVERSIONS precisa de pixel e evento.
 */
function buildPromotedObject(
  pixelId: string | undefined,
  conversionEvent: string | undefined,
  goal: string | undefined,
  exigirNaConversao: boolean
): string | undefined {
  let event: string | undefined;
  if (conversionEvent) {
    if (!EVENT_RE.test(conversionEvent)) {
      throw new Error(
        `conversion_event inválido ("${conversionEvent}"): use só letras e "_", em maiúsculas, ex.: PURCHASE, LEAD, COMPLETE_REGISTRATION.`
      );
    }
    event = conversionEvent.toUpperCase();
  }
  if (event && !pixelId) {
    throw new Error('conversion_event exige pixel_id (use list_pixels para achar o ID do pixel).');
  }
  if (exigirNaConversao && goal === 'OFFSITE_CONVERSIONS' && (!pixelId || !event)) {
    throw new Error(
      'A meta OFFSITE_CONVERSIONS exige pixel_id e conversion_event (use list_pixels para achar o pixel).'
    );
  }
  if (!pixelId) return undefined;
  return JSON.stringify(event ? { pixel_id: pixelId, custom_event_type: event } : { pixel_id: pixelId });
}

export const definitions = [
  {
    name: 'delete_adset',
    description:
      'Apaga permanentemente um conjunto de anúncios E todos os anúncios dentro dele. Ação irreversível; exige confirm: true.',
    inputSchema: {
      type: 'object',
      properties: {
        adset_id: { type: 'string', description: 'ID do conjunto a apagar' },
      },
      required: ['adset_id'],
    },
  },
  {
    name: 'update_adset',
    description: 'Atualiza configurações de um Ad Set existente: objetivo, evento de conversão, pixel, placement, orçamento, targeting ou status.',
    inputSchema: {
      type: 'object',
      properties: {
        adset_id: { type: 'string', description: 'ID do Ad Set a atualizar' },
        name: { type: 'string', description: 'Novo nome do Ad Set' },
        status: { type: 'string', enum: ['ACTIVE', 'PAUSED'], description: 'Novo status' },
        daily_budget: { type: 'number', description: 'Novo orçamento diário em centavos' },
        lifetime_budget: {
          type: 'number',
          description: 'Orçamento TOTAL em centavos, distribuído até end_time. Exige end_time na mesma chamada; não use junto com daily_budget.',
        },
        end_time: {
          type: 'string',
          description: 'Data/hora de término ISO-8601 (ex.: 2026-12-31T23:59:00-03:00). Precisa estar no futuro.',
        },
        optimization_goal: {
          type: 'string',
          enum: ['LINK_CLICKS', 'LANDING_PAGE_VIEWS', 'REACH', 'IMPRESSIONS', 'APP_INSTALLS', 'LEAD_GENERATION', 'OFFSITE_CONVERSIONS'],
          description: 'Nova meta de otimização',
        },
        billing_event: {
          type: 'string',
          enum: ['IMPRESSIONS', 'LINK_CLICKS'],
          description: 'Evento de cobrança. Padrão: IMPRESSIONS',
        },
        pixel_id: { type: 'string', description: 'ID do pixel Meta para conversão (pixel da conta de anúncios)' },
        conversion_event: {
          type: 'string',
          description: 'Evento de conversão do pixel, em MAIÚSCULAS (ex.: PURCHASE, LEAD, COMPLETE_REGISTRATION). Exige pixel_id.',
        },
        placement: {
          type: 'string',
          enum: ['feed', 'story', 'reels', 'all'],
          description: 'Placement do Instagram',
        },
        countries: { type: 'array', items: { type: 'string' }, description: 'Países ISO-2' },
        age_min: { type: 'number', description: 'Idade mínima' },
        age_max: { type: 'number', description: 'Idade máxima' },
        ...TARGETING_PROPERTIES,
      },
      required: ['adset_id'],
    },
  },
  {
    name: 'get_adsets',
    description: 'Lista Ad Sets de uma campanha ou da conta inteira, com status, orçamento, placement e promoted_object (pixel e evento de conversão, Página, etc.).',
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
          description: 'Orçamento diário em centavos (mínimo: 1500 = R$15,00). Informe este OU lifetime_budget.',
        },
        lifetime_budget: {
          type: 'number',
          description:
            'Orçamento TOTAL em centavos, distribuído até end_time (o equivalente por dia não pode ser menor que 1500 nem passar de MAX_DAILY_BUDGET). Exige end_time; não use junto com daily_budget.',
        },
        end_time: {
          type: 'string',
          description: 'Data/hora de término ISO-8601 (ex.: 2026-12-31T23:59:00-03:00). Precisa estar no futuro e depois de start_time.',
        },
        placement: {
          type: 'string',
          enum: ['feed', 'story', 'reels', 'all'],
          description: 'Placement do Instagram. Padrão: feed',
        },
        optimization_goal: {
          type: 'string',
          enum: ['LINK_CLICKS', 'LANDING_PAGE_VIEWS', 'REACH', 'IMPRESSIONS', 'APP_INSTALLS', 'OFFSITE_CONVERSIONS'],
          description: 'Meta de otimização. Padrão: LINK_CLICKS. OFFSITE_CONVERSIONS exige pixel_id e conversion_event.',
        },
        pixel_id: { type: 'string', description: 'ID do pixel da conta (veja list_pixels). Necessário para metas de conversão.' },
        conversion_event: {
          type: 'string',
          description: 'Evento de conversão do pixel, em MAIÚSCULAS (ex.: PURCHASE, LEAD, COMPLETE_REGISTRATION). Exige pixel_id.',
        },
        countries: {
          type: 'array',
          items: { type: 'string' },
          description: 'Códigos de país ISO-2. Padrão: DEFAULT_COUNTRIES da configuração do produto (ou ["BR"]).',
        },
        age_min: { type: 'number', description: 'Idade mínima. Se omitida, vale o padrão da Meta.' },
        age_max: { type: 'number', description: 'Idade máxima. Se omitida, vale o padrão da Meta.' },
        ...TARGETING_PROPERTIES,
        start_time: { type: 'string', description: 'Data/hora de início ISO-8601. Padrão: agora' },
        status: {
          type: 'string',
          enum: ['ACTIVE', 'PAUSED'],
          description: 'Status inicial. Padrão: PAUSED',
        },
      },
      required: ['campaign_id', 'name'],
    },
  },
];

export const handlers: Record<string, ToolHandlerFn> = {
  async delete_adset(args) {
    const adsetId = requireNumericId(args.adset_id, 'adset_id');
    requireConfirm(args, 'apagar conjunto e seus anúncios (irreversível)');
    const result = await metaDelete<{ success: boolean }>(`/${adsetId}`);
    return okIn(`✓ Conjunto ${adsetId} apagado. success=${result.success}`);
  },

  async update_adset(args) {
    const {
      adset_id,
      name,
      status,
      daily_budget,
      lifetime_budget,
      end_time,
      optimization_goal,
      billing_event,
      pixel_id,
      conversion_event,
      placement,
      countries,
      age_min,
      age_max,
    } = args as {
      adset_id: string;
      name?: string;
      status?: string;
      daily_budget?: number;
      lifetime_budget?: number;
      end_time?: string;
      optimization_goal?: string;
      billing_event?: string;
      pixel_id?: string;
      conversion_event?: string;
      placement?: string;
      countries?: string[];
      age_min?: number;
      age_max?: number;
    };

    const patch = parseTargetingArgs(args);
    const fields: Record<string, string> = {};

    if (name) fields['name'] = name;
    if (status === 'ACTIVE') requireConfirm(args, 'ativar conjunto de anúncios');
    if (status) fields['status'] = status;
    validateBudget({ dailyBudget: daily_budget, lifetimeBudget: lifetime_budget, endTime: end_time }, false);
    if (daily_budget !== undefined) fields['daily_budget'] = String(daily_budget);
    if (lifetime_budget !== undefined) fields['lifetime_budget'] = String(lifetime_budget);
    if (end_time) fields['end_time'] = end_time;
    if (optimization_goal) fields['optimization_goal'] = optimization_goal;
    if (billing_event) fields['billing_event'] = billing_event;

    const promoted = buildPromotedObject(pixel_id, conversion_event, optimization_goal, false);
    if (promoted) fields['promoted_object'] = promoted;

    const mexeNaSegmentacao =
      placement || countries || age_min !== undefined || age_max !== undefined ||
      patch.flexible !== undefined || patch.custom !== undefined || patch.excluded !== undefined;
    if (mexeNaSegmentacao) {
      // A Meta SUBSTITUI a segmentação inteira no update; por isso lê a atual e mescla só o que foi pedido.
      const atual = await metaGet<{ targeting?: Record<string, unknown> }>(`/${adset_id}`, { fields: 'targeting' });
      if (!atual.targeting) {
        throw new Error('Não consegui ler a segmentação atual deste conjunto; nada foi alterado.');
      }
      fields['targeting'] = JSON.stringify(
        mergeTargeting(atual.targeting, {
          placement: placement ? (PLACEMENT_MAP[placement] ?? {}) : undefined,
          countries,
          age_min,
          age_max,
          patch,
        })
      );
    }

    if (Object.keys(fields).length === 0) {
      throw new Error('Nenhum campo para atualizar foi fornecido.');
    }

    await metaPostFieldsWithToken<{ success: boolean }>(`/${adset_id}`, fields);

    const updated = Object.keys(fields).join(', ');
    return okIn(`✓ Ad Set ${adset_id} atualizado.\n  Campos alterados: ${updated}`);
  },

  async get_adsets(args) {
    const { campaign_id } = args as { campaign_id?: string };
    const path = campaign_id ? `/${campaign_id}/adsets` : `/${AD_ACCOUNT()}/adsets`;
    const data = await metaGetAll<unknown>(path, {
      fields: 'id,name,status,daily_budget,lifetime_budget,budget_remaining,start_time,end_time,optimization_goal,billing_event,promoted_object,attribution_spec,targeting',
    });
    return ok(JSON.stringify(data, null, 2));
  },

  async create_adset(args) {
    const {
      campaign_id,
      name,
      daily_budget,
      lifetime_budget,
      end_time,
      placement = 'feed',
      optimization_goal = 'LINK_CLICKS',
      countries = defaultCountries(),
      age_min,
      age_max,
      start_time,
      status = 'PAUSED',
      pixel_id,
      conversion_event,
    } = args as {
      campaign_id: string;
      name: string;
      daily_budget?: number;
      lifetime_budget?: number;
      end_time?: string;
      placement?: string;
      optimization_goal?: string;
      countries?: string[];
      age_min?: number;
      age_max?: number;
      start_time?: string;
      status?: string;
      pixel_id?: string;
      conversion_event?: string;
    };

    validateBudget(
      { dailyBudget: daily_budget, lifetimeBudget: lifetime_budget, endTime: end_time, startTime: start_time },
      true
    );
    if (status === 'ACTIVE') requireConfirm(args, 'criar conjunto de anúncios já ativo');

    const promoted = buildPromotedObject(pixel_id, conversion_event, optimization_goal, true);
    const patch = parseTargetingArgs(args);
    const placementTargeting = PLACEMENT_MAP[placement] ?? {};
    const targeting: Record<string, unknown> = {
      geo_locations: { countries },
      age_min,
      age_max,
      targeting_automation: { advantage_audience: 0 },
      ...placementTargeting,
    };
    applyPatch(targeting, patch);

    const fields: Record<string, string> = {
      name,
      campaign_id,
      billing_event: 'IMPRESSIONS',
      optimization_goal,
      bid_strategy: 'LOWEST_COST_WITHOUT_CAP',
      targeting: JSON.stringify(targeting),
      status,
    };

    if (daily_budget !== undefined) fields['daily_budget'] = String(daily_budget);
    if (lifetime_budget !== undefined) fields['lifetime_budget'] = String(lifetime_budget);
    if (end_time) fields['end_time'] = end_time;
    if (promoted) fields['promoted_object'] = promoted;
    if (start_time) fields['start_time'] = start_time;

    const adset = await metaPostFieldsWithToken<{ id: string }>(`/${AD_ACCOUNT()}/adsets`, fields);

    const linhas = [
      `✓ Ad Set criado: ${adset.id}`,
      `  Nome: ${name}`,
      `  Placement: ${placement}`,
      `  Status: ${status}`,
      daily_budget !== undefined
        ? `  Orçamento diário: R$${(daily_budget / 100).toFixed(2)}`
        : `  Orçamento total: R$${((lifetime_budget as number) / 100).toFixed(2)}`,
    ];
    if (end_time) linhas.push(`  Término: ${end_time}`);
    return okIn(linhas.join('\n'));
  },
};
