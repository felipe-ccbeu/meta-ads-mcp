// Segmentação do conjunto de anúncios: interesses, cargos, públicos e a mesclagem com o que já existe.
//
// `flexible_spec` é uma lista de BLOCOS. Dentro de um bloco os itens são combinados com OU
// (interesse OU cargo); blocos diferentes são combinados com E (refinar o público).

export interface TargetItem {
  id: string;
  name?: string;
}

/** O que o usuário pediu para mudar. `undefined` = não mexer; lista vazia = remover. */
export interface TargetingPatch {
  flexible?: Record<string, unknown>[];
  custom?: TargetItem[];
  excluded?: TargetItem[];
}

const PLACEMENT_KEYS = [
  'publisher_platforms',
  'facebook_positions',
  'instagram_positions',
  'messenger_positions',
  'audience_network_positions',
];

function toItems(value: unknown, nome: string): TargetItem[] | undefined {
  if (value === undefined || value === null) return undefined;
  if (!Array.isArray(value)) throw new Error(`${nome} deve ser uma lista de IDs ou de objetos {id, name}.`);
  return value.map((raw, i) => {
    const obj = typeof raw === 'string' || typeof raw === 'number' ? { id: raw } : (raw as { id?: unknown; name?: unknown });
    const id = obj && typeof obj === 'object' && obj.id !== undefined ? String(obj.id) : '';
    if (!/^\d+$/.test(id)) {
      throw new Error(
        `${nome}[${i}]: ID inválido ("${id}"). Use o ID numérico devolvido por search_targeting ou list_audiences.`
      );
    }
    const item: TargetItem = { id };
    if (obj.name) item.name = String(obj.name);
    return item;
  });
}

/** Lê e valida os parâmetros de segmentação de create_adset/update_adset. Falha antes de qualquer chamada à Meta. */
export function parseTargetingArgs(args: Record<string, unknown>): TargetingPatch {
  const blocks: Array<[string, TargetItem[] | undefined]> = [
    ['interests', toItems(args.interests, 'interests')],
    ['work_positions', toItems(args.job_titles, 'job_titles')],
    ['employers', toItems(args.employers, 'employers')],
    ['behaviors', toItems(args.behaviors, 'behaviors')],
  ];
  const usouAtalhos = blocks.some(([, v]) => v !== undefined);
  const raw = args.flexible_spec;

  let flexible: Record<string, unknown>[] | undefined;
  if (raw !== undefined && raw !== null) {
    if (usouAtalhos) {
      throw new Error('Use flexible_spec OU interests/job_titles/employers/behaviors, não os dois juntos.');
    }
    if (!Array.isArray(raw) || raw.some((b) => typeof b !== 'object' || b === null || Array.isArray(b))) {
      throw new Error('flexible_spec deve ser uma lista de blocos (objetos), ex.: [{"interests":[{"id":"123"}]}].');
    }
    flexible = raw as Record<string, unknown>[];
  } else if (usouAtalhos) {
    const bloco: Record<string, unknown> = {};
    for (const [chave, lista] of blocks) if (lista && lista.length > 0) bloco[chave] = lista;
    flexible = Object.keys(bloco).length > 0 ? [bloco] : [];
  }

  return {
    flexible,
    custom: toItems(args.custom_audiences, 'custom_audiences'),
    excluded: toItems(args.excluded_custom_audiences, 'excluded_custom_audiences'),
  };
}

function setOrRemove(target: Record<string, unknown>, key: string, value: unknown[] | undefined): void {
  if (value === undefined) return;
  if (value.length > 0) target[key] = value;
  else delete target[key];
}

/** Aplica o patch na segmentação (muda o objeto recebido). Lista vazia remove a chave. */
export function applyPatch(target: Record<string, unknown>, patch: TargetingPatch): void {
  setOrRemove(target, 'flexible_spec', patch.flexible);
  setOrRemove(target, 'custom_audiences', patch.custom);
  setOrRemove(target, 'excluded_custom_audiences', patch.excluded);
}

/**
 * Mescla o pedido com a segmentação ATUAL do conjunto, sem apagar o que não foi pedido.
 * `placement`: chaves de posicionamento novas (`{}` = todos os posicionamentos).
 */
export function mergeTargeting(
  current: Record<string, unknown>,
  o: { placement?: object; countries?: string[]; age_min?: number; age_max?: number; patch: TargetingPatch }
): Record<string, unknown> {
  const t: Record<string, unknown> = { ...current };
  if (o.placement) {
    for (const k of PLACEMENT_KEYS) delete t[k];
    Object.assign(t, o.placement);
  }
  if (o.countries) {
    const geo = (current.geo_locations ?? {}) as Record<string, unknown>;
    t.geo_locations = { ...geo, countries: o.countries };
  }
  if (o.age_min !== undefined) t.age_min = o.age_min;
  if (o.age_max !== undefined) t.age_max = o.age_max;
  applyPatch(t, o.patch);
  return t;
}

const itemList = (descricao: string) => ({
  type: 'array',
  items: {
    type: 'object',
    properties: { id: { type: 'string' }, name: { type: 'string' } },
    required: ['id'],
  },
  description: descricao,
});

/** Propriedades de segmentação compartilhadas pelos schemas de create_adset e update_adset. */
export const TARGETING_PROPERTIES = {
  interests: itemList('Interesses (IDs de search_targeting). Junto com job_titles/employers/behaviors forma um bloco: OU entre eles.'),
  job_titles: itemList('Cargos (IDs de search_targeting, type=job_title).'),
  employers: itemList('Empregadores (IDs de search_targeting, type=employer).'),
  behaviors: itemList('Comportamentos (IDs de search_targeting, type=behavior).'),
  flexible_spec: {
    type: 'array',
    items: { type: 'object' },
    description:
      'Avançado: lista de blocos de segmentação detalhada, combinados com E. Não use junto com interests/job_titles/employers/behaviors. No update substitui o atual; [] remove.',
  },
  custom_audiences: itemList('Públicos personalizados a incluir (IDs de list_audiences), ex.: visitantes do site, engajados. No update substitui a lista atual; [] remove.'),
  excluded_custom_audiences: itemList('Públicos personalizados a EXCLUIR (IDs de list_audiences). No update substitui a lista atual; [] remove.'),
};
