import { metaGet, metaGetAll, metaPostFields, metaDelete } from '../meta.js';
import { loadConfig } from '../config.js';
import type { ToolHandlerFn } from './types.js';
import { ok, okIn } from './types.js';
import { requireConfirm, requireNumericId } from '../safety.js';

const DIA = 86400;
const MAX_DIAS = 180; // limite da Meta para públicos de site
const ID_NUM = /^\d+$/;

// Eventos do pixel que a Meta aceita no filtro de `event` de um público de site.
const OPERADORES_URL = ['i_contains', 'i_not_contains', 'contains', 'not_contains', 'eq', 'neq'] as const;

function inteiro(valor: unknown, campo: string, min: number, max: number, padrao: number): number {
  if (valor === undefined || valor === null) return padrao;
  const n = Number(valor);
  if (!Number.isInteger(n) || n < min || n > max) throw new Error(`${campo} deve ser um inteiro entre ${min} e ${max}.`);
  return n;
}

/** Monta a regra de um público de visitantes do site (pixel), validando antes de falar com a Meta. */
export function buildWebsiteRule(a: {
  pixel_id?: unknown;
  retention_days?: unknown;
  event?: unknown;
  url_contains?: unknown;
  url_operator?: unknown;
}): string {
  const pixel = String(a.pixel_id ?? '');
  if (!ID_NUM.test(pixel)) throw new Error('pixel_id obrigatório e numérico (use list_pixels).');
  const dias = inteiro(a.retention_days, 'retention_days', 1, MAX_DIAS, 30);
  const filtros: Array<Record<string, unknown>> = [];
  if (a.event !== undefined && a.event !== '') {
    const ev = String(a.event);
    if (!/^[A-Za-z][A-Za-z0-9_]*$/.test(ev)) throw new Error('event inválido: use o nome do evento do pixel (ex.: PageView, ViewContent, Lead).');
    filtros.push({ field: 'event', operator: 'eq', value: ev });
  }
  if (a.url_contains !== undefined && a.url_contains !== '') {
    const op = String(a.url_operator ?? 'i_contains');
    if (!(OPERADORES_URL as readonly string[]).includes(op)) throw new Error(`url_operator inválido: use ${OPERADORES_URL.join(', ')}.`);
    filtros.push({ field: 'url', operator: op, value: String(a.url_contains) });
  }
  const regra: Record<string, unknown> = {
    event_sources: [{ id: pixel, type: 'pixel' }],
    retention_seconds: dias * DIA,
  };
  if (filtros.length > 0) regra.filter = { operator: 'and', filters: filtros };
  return JSON.stringify({ inclusions: { operator: 'or', rules: [regra] } });
}

/** Monta o lookalike_spec de um público semelhante. `ratio` é a fração do país (0.01 = 1%). */
export function buildLookalikeSpec(a: { country?: unknown; ratio?: unknown }): string {
  const country = String(a.country ?? '').toUpperCase();
  if (!/^[A-Z]{2}$/.test(country)) throw new Error('country obrigatório: código de 2 letras (ex.: BR).');
  const pct = inteiro(a.ratio === undefined ? undefined : Number(a.ratio) * 100, 'ratio (0.01 a 0.10)', 1, 10, 1);
  return JSON.stringify({ type: 'custom_ratio', ratio: pct / 100, country });
}

// Tipos de busca da Meta. `behavior` não tem busca por texto: a Meta devolve a lista toda e o MCP filtra.
const TIPOS = {
  interest: { type: 'adinterest' },
  job_title: { type: 'adworkposition' },
  employer: { type: 'adworkemployer' },
  behavior: { type: 'adTargetingCategory', class: 'behaviors' },
} as const;

type TipoBusca = keyof typeof TIPOS;

interface ResultadoBusca {
  id: string;
  name: string;
  audience_size_lower_bound?: number;
  audience_size_upper_bound?: number;
  path?: string[];
  topic?: string;
}

export const definitions = [
  {
    name: 'search_targeting',
    description:
      'Busca IDs de interesses, cargos, empregadores ou comportamentos para a segmentação do conjunto de anúncios. Só lê.',
    inputSchema: {
      type: 'object',
      properties: {
        type: { type: 'string', enum: ['interest', 'job_title', 'employer', 'behavior'], description: 'O que buscar' },
        query: { type: 'string', description: 'Texto da busca. Obrigatório, exceto para behavior (filtra pelo nome se informado).' },
        limit: { type: 'number', description: 'Quantidade de resultados. Padrão 10, máximo 50.' },
        locale: { type: 'string', description: 'Idioma dos nomes, ex.: pt_BR (opcional).' },
      },
      required: ['type'],
    },
  },
  {
    name: 'list_audiences',
    description:
      'Lista os públicos personalizados da conta (visitantes do site, engajamento, semelhantes) com ID e tamanho aproximado. Só lê.',
    inputSchema: { type: 'object', properties: {}, required: [] },
  },
  {
    name: 'create_audience',
    description:
      'Cria um público personalizado para remarketing. kind=website: visitantes do site pelo pixel (retenção em dias, evento e/ou trecho da URL). kind=lookalike: público semelhante a um público existente. Não gasta, mas fica disponível para usar em create_adset (custom_audiences).',
    inputSchema: {
      type: 'object',
      properties: {
        kind: { type: 'string', enum: ['website', 'lookalike'], description: 'Tipo do público.' },
        name: { type: 'string', description: 'Nome do público.' },
        description: { type: 'string', description: 'Descrição (opcional).' },
        pixel_id: { type: 'string', description: 'website: ID do pixel (list_pixels).' },
        retention_days: { type: 'number', description: `website: por quantos dias a pessoa fica no público (1 a ${MAX_DIAS}). Padrão 30.` },
        event: { type: 'string', description: 'website: evento do pixel, ex.: PageView, ViewContent, InitiateCheckout, Lead. Sem isso, qualquer visitante.' },
        url_contains: { type: 'string', description: 'website: só quem visitou URLs que contenham este trecho (ex.: /planos).' },
        url_operator: { type: 'string', enum: [...OPERADORES_URL], description: 'website: como comparar a URL. Padrão i_contains (sem diferenciar maiúsculas).' },
        origin_audience_id: { type: 'string', description: 'lookalike: ID do público de origem (list_audiences).' },
        country: { type: 'string', description: 'lookalike: país do público semelhante, ex.: BR.' },
        ratio: { type: 'number', description: 'lookalike: tamanho como fração do país, 0.01 (1%, mais parecido) a 0.10 (10%). Padrão 0.01.' },
      },
      required: ['kind', 'name'],
    },
  },
  {
    name: 'delete_audience',
    description: 'Apaga um público personalizado. Conjuntos que usam o público perdem esse alvo. Ação irreversível; exige confirm: true.',
    inputSchema: {
      type: 'object',
      properties: { audience_id: { type: 'string', description: 'ID do público (list_audiences).' } },
      required: ['audience_id'],
    },
  },
];

export const handlers: Record<string, ToolHandlerFn> = {
  async search_targeting(args) {
    const { type, query, limit, locale } = args as { type?: string; query?: string; limit?: number; locale?: string };

    const tipo = TIPOS[type as TipoBusca];
    if (!tipo) throw new Error(`type inválido ("${type}"): use interest, job_title, employer ou behavior.`);
    const q = query?.trim();
    if (type !== 'behavior' && !q) throw new Error(`query é obrigatório para type=${type}.`);

    const max = Math.min(50, Math.max(1, Math.floor(Number(limit) || 10)));
    const params: Record<string, string> = { type: tipo.type, limit: String(max) };
    if ('class' in tipo) params['class'] = tipo.class;
    if (type !== 'behavior' && q) params['q'] = q;
    if (locale) params['locale'] = locale;

    const data = await metaGet<{ data?: ResultadoBusca[] }>('/search', params);
    let itens = data.data ?? [];
    if (type === 'behavior' && q) {
      const alvo = q.toLowerCase();
      itens = itens.filter((i) => i.name?.toLowerCase().includes(alvo));
    }

    return ok(
      JSON.stringify(
        itens.slice(0, max).map((i) => ({
          id: i.id,
          name: i.name,
          audience_size_lower_bound: i.audience_size_lower_bound,
          audience_size_upper_bound: i.audience_size_upper_bound,
          path: i.path,
          topic: i.topic,
        })),
        null,
        2
      )
    );
  },

  async list_audiences() {
    const cfg = loadConfig();
    const data = await metaGetAll<unknown>(`/${cfg.accountId}/customaudiences`, {
      fields: 'id,name,subtype,approximate_count_lower_bound,approximate_count_upper_bound,delivery_status',
    });
    return ok(JSON.stringify(data, null, 2));
  },

  async create_audience(args) {
    const cfg = loadConfig();
    const kind = String(args.kind ?? '');
    const name = String(args.name ?? '').trim();
    if (!name) throw new Error('name é obrigatório.');

    const campos: Record<string, string> = { name };
    if (args.description) campos['description'] = String(args.description);

    if (kind === 'website') {
      campos['subtype'] = 'WEBSITE';
      campos['rule'] = buildWebsiteRule(args);
      campos['prefill'] = '1'; // já inclui quem visitou nos últimos dias, não só daqui para frente
    } else if (kind === 'lookalike') {
      const origem = String(args.origin_audience_id ?? '');
      if (!ID_NUM.test(origem)) throw new Error('origin_audience_id obrigatório e numérico (use list_audiences).');
      campos['subtype'] = 'LOOKALIKE';
      campos['origin_audience_id'] = origem;
      campos['lookalike_spec'] = buildLookalikeSpec(args);
    } else {
      throw new Error(`kind inválido ("${kind}"): use website ou lookalike.`);
    }

    const r = await metaPostFields<{ id: string }>(`/${cfg.accountId}/customaudiences`, campos);
    return okIn(`✓ Público ${kind} criado: ${r.id} ("${name}"). Use em create_adset com custom_audiences: [{"id":"${r.id}"}].`);
  },

  async delete_audience(args) {
    const id = requireNumericId(args.audience_id, 'audience_id');
    requireConfirm(args, 'apagar público personalizado (irreversível)');
    const r = await metaDelete<{ success: boolean }>(`/${id}`);
    return okIn(`✓ Público ${id} apagado. success=${r.success}`);
  },
};
