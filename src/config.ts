// Configuração do servidor. Nada aqui conhece um produto: tudo vem de variáveis de ambiente
// definidas no .mcp.json de cada produto. Não existe leitura de .env nem conta "de reserva".

export const SERVER_NAME = 'meta-ads-mcp';

export interface Config {
  token: string;
  accountId: string;
  pageId: string;
  productLabel?: string;
  defaultLinkUrl?: string;
  defaultCountries: string[];
  /** Teto do orçamento diário, em centavos (MAX_DAILY_BUDGET). Sem valor, não há teto. */
  maxDailyBudget?: number;
  /** Tipo do botão do anúncio (DEFAULT_CTA). Padrão: LEARN_MORE. */
  defaultCta: string;
  /** Parâmetros de rastreio acrescentados ao link (DEFAULT_UTM), ex.: "utm_source=meta&utm_medium=paid". */
  defaultUtm?: string;
  /** Parâmetros de URL do criativo (DEFAULT_URL_TAGS), aceitam variáveis da Meta como {{ad.name}}. */
  defaultUrlTags?: string;
  /** Tamanho máximo de vídeo enviado por arquivo, em MB (MAX_VIDEO_MB). Padrão: 500. */
  maxVideoMb: number;
}

/** MAX_VIDEO_MB: número positivo em megabytes (aceita decimal). Vazio = 500. */
export function parseMaxVideoMb(raw: string | undefined): number {
  const v = raw?.trim();
  if (!v) return 500;
  const n = Number(v);
  if (!Number.isFinite(n) || n <= 0) {
    throw new Error(`MAX_VIDEO_MB inválido ("${v}"): use um número positivo em megabytes, ex.: 500.`);
  }
  return n;
}

/**
 * Parâmetros de URL (`url_tags`): pares chave=valor separados por "&". Aceita variáveis da Meta, como
 * utm_content={{ad.name}}, que NÃO são alteradas. `nome` entra na mensagem de erro (variável ou parâmetro).
 */
export function parseUrlTags(raw: string | undefined, nome = 'DEFAULT_URL_TAGS'): string | undefined {
  const v = raw?.trim();
  if (!v) return undefined;
  if (!/^[^=&\s]+=[^&\s]*(&[^=&\s]+=[^&\s]*)*$/.test(v)) {
    throw new Error(
      `${nome} inválido ("${v}"): use chave=valor separados por &, sem espaços, ex.: utm_source=meta&utm_content={{ad.name}}.`
    );
  }
  return v;
}

/** DEFAULT_URL_TAGS do produto (ou nada). */
export function defaultUrlTags(): string | undefined {
  return parseUrlTags(process.env.DEFAULT_URL_TAGS);
}

/** DEFAULT_CTA: só letras e "_" (vira maiúsculo). Vazio = LEARN_MORE. */
export function parseCta(raw: string | undefined): string {
  const v = raw?.trim();
  if (!v) return 'LEARN_MORE';
  const up = v.toUpperCase();
  if (!/^[A-Z_]+$/.test(up)) {
    throw new Error(`DEFAULT_CTA inválido ("${v}"): use só letras e "_", ex.: LEARN_MORE, SIGN_UP, SHOP_NOW.`);
  }
  return up;
}

/** DEFAULT_UTM: pares chave=valor separados por "&". Vazio = sem UTM. */
export function parseUtm(raw: string | undefined): string | undefined {
  const v = raw?.trim();
  if (!v) return undefined;
  if (!/^[^=&\s]+=[^&\s]*(&[^=&\s]+=[^&\s]*)*$/.test(v)) {
    throw new Error(`DEFAULT_UTM inválido ("${v}"): use chave=valor separados por &, ex.: utm_source=meta&utm_medium=paid.`);
  }
  return v;
}

/** Botão padrão do produto. */
export function defaultCta(): string {
  return parseCta(process.env.DEFAULT_CTA);
}

/** Acrescenta DEFAULT_UTM ao link, sem sobrescrever parâmetros que o link já tem. Sem UTM, devolve o link intacto. */
export function withUtm(link: string): string {
  const utm = parseUtm(process.env.DEFAULT_UTM);
  if (!utm) return link;
  let url: URL;
  try {
    url = new URL(link);
  } catch {
    throw new Error(`Link inválido, não foi possível aplicar o UTM: "${link}"`);
  }
  for (const [k, v] of new URLSearchParams(utm)) {
    if (!url.searchParams.has(k)) url.searchParams.set(k, v);
  }
  return url.toString();
}

const REQUIRED = ['META_ACCESS_TOKEN', 'META_AD_ACCOUNT_ID', 'META_PAGE_ID'] as const;

function parseCountries(raw: string | undefined): string[] {
  const list = (raw ?? '').split(',').map((c) => c.trim().toUpperCase()).filter(Boolean);
  return list.length > 0 ? list : ['BR'];
}

/** MAX_DAILY_BUDGET em centavos: inteiro positivo. Vazio = sem teto; inválido = erro. */
export function parseMaxDailyBudget(raw: string | undefined): number | undefined {
  const v = raw?.trim();
  if (!v) return undefined;
  if (!/^[1-9]\d*$/.test(v)) {
    throw new Error(`MAX_DAILY_BUDGET inválido ("${v}"): use um inteiro positivo em centavos, ex.: 5000 para R$ 50,00.`);
  }
  return Number(v);
}

/** Lê e valida a configuração. Lista de uma vez tudo o que estiver faltando ou inválido. */
export function loadConfig(env: NodeJS.ProcessEnv = process.env): Config {
  const faltam = REQUIRED.filter((k) => !env[k]?.trim());
  if (faltam.length > 0) {
    throw new Error(
      `Configuração incompleta: faltam ${faltam.join(', ')}. Defina no "env" do .mcp.json deste produto.`
    );
  }

  const accountId = env.META_AD_ACCOUNT_ID!.trim();
  if (!accountId.startsWith('act_')) {
    throw new Error(`META_AD_ACCOUNT_ID inválido ("${accountId}"): deve começar com "act_".`);
  }

  const defaultCountries = parseCountries(env.DEFAULT_COUNTRIES);
  const invalidos = defaultCountries.filter((c) => !/^[A-Z]{2}$/.test(c));
  if (invalidos.length > 0) {
    throw new Error(`DEFAULT_COUNTRIES inválido (${invalidos.join(', ')}): use códigos ISO de 2 letras, ex.: BR,PT.`);
  }

  return {
    token: env.META_ACCESS_TOKEN!.trim(),
    accountId,
    pageId: env.META_PAGE_ID!.trim(),
    productLabel: env.PRODUCT_LABEL?.trim() || undefined,
    defaultLinkUrl: env.DEFAULT_LINK_URL?.trim() || undefined,
    defaultCountries,
    maxDailyBudget: parseMaxDailyBudget(env.MAX_DAILY_BUDGET),
    defaultCta: parseCta(env.DEFAULT_CTA),
    defaultUtm: parseUtm(env.DEFAULT_UTM),
    defaultUrlTags: parseUrlTags(env.DEFAULT_URL_TAGS),
    maxVideoMb: parseMaxVideoMb(env.MAX_VIDEO_MB),
  };
}

/** "Produto (act_123)" — ou só "act_123" sem PRODUCT_LABEL. Usado em toda resposta de escrita. */
export function accountTag(env: NodeJS.ProcessEnv = process.env): string {
  const id = env.META_AD_ACCOUNT_ID?.trim() || '(conta não configurada)';
  const label = env.PRODUCT_LABEL?.trim();
  return label ? `${label} (${id})` : id;
}

/** Link de destino padrão do produto (DEFAULT_LINK_URL). */
export function defaultLinkUrl(): string | undefined {
  return process.env.DEFAULT_LINK_URL?.trim() || undefined;
}

/**
 * Escolhe o link do anúncio: o informado, senão o atual do criativo, senão DEFAULT_LINK_URL.
 * Sem nenhum dos três, falha em vez de chutar um destino.
 */
export function resolveLinkUrl(explicit?: string, current?: string): string {
  const link = explicit || current || defaultLinkUrl();
  if (!link) {
    throw new Error(
      'Link de destino não definido: informe link_url ou configure DEFAULT_LINK_URL no .mcp.json do produto.'
    );
  }
  return link;
}

/** Países padrão (DEFAULT_COUNTRIES, ISO-2 separados por vírgula). Padrão: BR. */
export function defaultCountries(): string[] {
  return parseCountries(process.env.DEFAULT_COUNTRIES);
}
