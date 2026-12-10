// Leitura de pixel, qualidade de sinais e domínio. Spec: docs/specs/H-pixel-qualidade-e-dominio.md
// Tudo aqui é GET: nenhuma ferramenta deste arquivo escreve na conta.
import { metaGet } from '../meta.js';
import { loadConfig } from '../config.js';
import type { ToolHandlerFn } from './types.js';
import { ok } from './types.js';

export const AGGREGATIONS = [
  'event',
  'browser_type',
  'custom_data_field',
  'device_os',
  'device_type',
  'host',
  'match_keys',
  'had_pii',
  'pixel_fire',
  'event_detection_method',
  'url',
  'event_value_count',
  'url_by_rule',
  'event_total_counts',
  'event_source',
  'event_processing_results',
];

/** Campos pedidos ao /dataset_quality por padrão (o nó `web` é o do pixel de site). */
export const DEFAULT_QUALITY_FIELDS =
  'web{event_name,event_match_quality,event_coverage,dedupe_key_feedback,data_freshness}';

const PIXEL_PROP = { type: 'string', description: 'ID do pixel (veja list_pixels). Só dígitos.' };

export const definitions = [
  {
    name: 'get_pixel_stats',
    description:
      'Estatísticas do pixel: quantos eventos chegaram, por tipo de evento (padrão), página, origem (navegador ou servidor) etc. Só lê. Os dados cobrem no máximo os últimos 7 dias.',
    inputSchema: {
      type: 'object',
      properties: {
        pixel_id: PIXEL_PROP,
        aggregation: {
          type: 'string',
          description: `Como agrupar. Padrão: event (eventos por hora). Valores: ${AGGREGATIONS.join(', ')}.`,
        },
        start_time: { type: 'string', description: 'Início (Unix ou ISO 8601). Opcional.' },
        end_time: { type: 'string', description: 'Fim (Unix ou ISO 8601). Opcional; padrão: agora.' },
        event: { type: 'string', description: 'Nome do evento. Usado com aggregation=custom_data_field.' },
        event_source: { type: 'string', description: 'WEB_ONLY (navegador) ou SERVER_ONLY (Conversions API).' },
      },
      required: ['pixel_id'],
    },
  },
  {
    name: 'get_dataset_quality',
    description:
      'Qualidade dos eventos do pixel segundo a Meta: Event Match Quality (nota por evento), cobertura, deduplicação e frescor. Só lê. Pode exigir permissões extras do token.',
    inputSchema: {
      type: 'object',
      properties: {
        pixel_id: PIXEL_PROP,
        agent_name: {
          type: 'string',
          description: 'Opcional: só eventos enviados por este parceiro (partner_agent). Sem ele, entram todos os eventos.',
        },
        fields: {
          type: 'string',
          description: `Opcional: campos da Meta. Padrão: ${DEFAULT_QUALITY_FIELDS}`,
        },
      },
      required: ['pixel_id'],
    },
  },
  {
    name: 'get_pixel_integration_quality',
    description:
      'Qualidade da integração da Conversions API (CAPI, envio de eventos pelo servidor) do pixel. Só lê.',
    inputSchema: {
      type: 'object',
      properties: {
        pixel_id: PIXEL_PROP,
        agent_name: { type: 'string', description: 'Opcional: parceiro que envia os eventos.' },
        time_range: { type: 'string', description: 'Opcional: janela de tempo aceita pela Meta.' },
      },
      required: ['pixel_id'],
    },
  },
  {
    name: 'get_pixel_setup_quality',
    description:
      'Feedback da Meta sobre a configuração da CAPI do pixel, calculado a partir de eventos enviados por um parceiro. Só lê. Pode não estar disponível sem acesso especial da Meta.',
    inputSchema: {
      type: 'object',
      properties: {
        pixel_id: PIXEL_PROP,
        agent_name: { type: 'string', description: 'Opcional: identificador da plataforma que envia os eventos.' },
      },
      required: ['pixel_id'],
    },
  },
  {
    name: 'get_owned_domains',
    description:
      'Domínios do Business Manager (para conferir se o domínio do site está verificado). Só lê. Sem business_id, descobre o Business dono da conta de anúncios.',
    inputSchema: {
      type: 'object',
      properties: {
        business_id: { type: 'string', description: 'ID do Business Manager. Opcional; só dígitos.' },
      },
      required: [],
    },
  },
];

function idOf(args: Record<string, unknown>, key: string, label: string): string {
  const v = String(args[key] ?? '').trim();
  if (!/^\d+$/.test(v)) throw new Error(`${key} inválido ("${v}"): informe só dígitos (${label}).`);
  return v;
}

function optional(args: Record<string, unknown>, keys: string[]): Record<string, string> {
  const out: Record<string, string> = {};
  for (const k of keys) {
    const v = args[k];
    if (v !== undefined && v !== null && String(v).trim() !== '') out[k] = String(v).trim();
  }
  return out;
}

export const handlers: Record<string, ToolHandlerFn> = {
  async get_pixel_stats(args) {
    const pixel = idOf(args, 'pixel_id', 'veja list_pixels');
    const aggregation = args.aggregation === undefined ? undefined : String(args.aggregation).trim();
    if (aggregation && !AGGREGATIONS.includes(aggregation)) {
      throw new Error(`aggregation inválido ("${aggregation}"): use um de ${AGGREGATIONS.join(', ')}.`);
    }
    const source = args.event_source === undefined ? undefined : String(args.event_source).trim().toUpperCase();
    if (source && source !== 'WEB_ONLY' && source !== 'SERVER_ONLY') {
      throw new Error(`event_source inválido ("${source}"): use WEB_ONLY ou SERVER_ONLY.`);
    }
    const params = optional(args, ['start_time', 'end_time', 'event']);
    if (aggregation) params.aggregation = aggregation;
    if (source) params.event_source = source;
    const data = await metaGet<{ data: unknown[] }>(`/${pixel}/stats`, params);
    return ok(JSON.stringify(data.data, null, 2));
  },

  async get_dataset_quality(args) {
    const pixel = idOf(args, 'pixel_id', 'veja list_pixels');
    const params: Record<string, string> = {
      dataset_id: pixel,
      fields: String(args.fields ?? '').trim() || DEFAULT_QUALITY_FIELDS,
      ...optional(args, ['agent_name']),
    };
    const data = await metaGet<unknown>('/dataset_quality', params);
    return ok(JSON.stringify(data, null, 2));
  },

  async get_pixel_integration_quality(args) {
    const pixel = idOf(args, 'pixel_id', 'veja list_pixels');
    const data = await metaGet<{ data: unknown[] }>(
      `/${pixel}/integration_quality`,
      optional(args, ['agent_name', 'time_range'])
    );
    return ok(JSON.stringify(data.data, null, 2));
  },

  async get_pixel_setup_quality(args) {
    const pixel = idOf(args, 'pixel_id', 'veja list_pixels');
    const data = await metaGet<{ data: unknown[] }>(`/${pixel}/setup_quality`, optional(args, ['agent_name']));
    return ok(JSON.stringify(data.data, null, 2));
  },

  async get_owned_domains(args) {
    let business: string;
    if (args.business_id !== undefined && String(args.business_id).trim() !== '') {
      business = idOf(args, 'business_id', 'Business Manager');
    } else {
      const cfg = loadConfig();
      const acc = await metaGet<{ business?: { id?: string } }>(`/${cfg.accountId}`, { fields: 'business' });
      const found = acc.business?.id;
      if (!found) {
        throw new Error(
          'Não achei o Business dono desta conta de anúncios (a conta pode não estar em um Business Manager, ou o token não enxerga). Informe business_id.'
        );
      }
      business = found;
    }
    const data = await metaGet<{ data: unknown[] }>(`/${business}/owned_domains`);
    return ok(JSON.stringify(data.data, null, 2));
  },
};
