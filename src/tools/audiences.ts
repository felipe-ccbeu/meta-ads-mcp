import { metaGet } from '../meta.js';
import { loadConfig } from '../config.js';
import type { ToolHandlerFn } from './types.js';
import { ok } from './types.js';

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
    const data = await metaGet<{ data: unknown[] }>(`/${cfg.accountId}/customaudiences`, {
      fields: 'id,name,subtype,approximate_count_lower_bound,approximate_count_upper_bound,delivery_status',
      limit: '100',
    });
    return ok(JSON.stringify(data.data, null, 2));
  },
};
