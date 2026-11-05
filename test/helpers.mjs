// Ajudantes de teste: ambiente controlado e fetch simulado. Nenhum teste fala com a rede.
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

export const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');

const KEYS = [
  'META_ACCESS_TOKEN', 'META_AD_ACCOUNT_ID', 'META_PAGE_ID', 'META_BUSINESS_ID', 'META_APP_ID', 'META_APP_SECRET',
  'PRODUCT_LABEL', 'DEFAULT_LINK_URL', 'DEFAULT_COUNTRIES', 'DEFAULT_CTA', 'DEFAULT_UTM', 'DEFAULT_URL_TAGS', 'MAX_DAILY_BUDGET', 'MAX_VIDEO_MB',
];

export const BASE_ENV = {
  META_ACCESS_TOKEN: 'TESTTOKEN',
  META_AD_ACCOUNT_ID: 'act_111',
  META_PAGE_ID: '999',
};

/** Zera as variáveis do MCP e aplica BASE_ENV + extras. */
export function setEnv(extra = {}, { base = true } = {}) {
  for (const k of KEYS) delete process.env[k];
  Object.assign(process.env, base ? BASE_ENV : {}, extra);
}

/** Anúncio "atual" devolvido pelo GET /{ad_id}. */
export function currentAd(overrides = {}) {
  return {
    id: '9',
    name: 'Ad antigo',
    status: 'PAUSED',
    creative: {
      id: 'c0',
      title: 'Titulo atual',
      body: 'Corpo atual',
      object_story_spec: {
        page_id: '999',
        link_data: {
          link: 'https://exemplo.com/atual',
          image_hash: 'hash_atual',
          call_to_action: { type: 'LEARN_MORE', value: { link: 'https://exemplo.com/atual' } },
        },
      },
    },
    ...overrides,
  };
}

function defaultResponder(call) {
  if (call.method === 'POST' && call.path.endsWith('/adcreatives')) return { id: 'creative_1' };
  if (call.method === 'POST' && call.path.endsWith('/ads')) return { id: 'ad_1' };
  if (call.method === 'POST' && call.path.endsWith('/adsets')) return { id: 'adset_1' };
  if (call.method === 'POST' && call.path.endsWith('/campaigns')) return { id: 'camp_1' };
  if (call.method === 'POST' && call.path.endsWith('/adimages')) return { images: { 'x.png': { hash: 'h1', url: 'https://img/x.png' } } };
  if (call.method === 'POST') return { success: true };
  if (call.method === 'DELETE') return { success: true };
  if (call.method === 'GET' && call.path === '/act_111') return { name: 'SKOLEN', account_status: 1 };
  if (call.method === 'GET' && /^\/\d+$/.test(call.path)) return currentAd();
  return { data: [] };
}

function parseBody(body, headers) {
  if (typeof body === 'string') {
    if ((headers['content-type'] ?? '').includes('json')) {
      try { return JSON.parse(body); } catch { return {}; }
    }
    return Object.fromEntries(new URLSearchParams(body));
  }
  if (typeof FormData !== 'undefined' && body instanceof FormData) return Object.fromEntries(body.entries());
  return {};
}

/** Troca o fetch global. Devolve a lista de chamadas feitas (url, method, headers, path, form). */
export function installFetch(responder = defaultResponder) {
  const calls = [];
  globalThis.fetch = async (input, init = {}) => {
    const url = new URL(typeof input === 'string' ? input : (input.url ?? String(input)));
    const headers = Object.fromEntries(Object.entries(init.headers ?? {}).map(([k, v]) => [k.toLowerCase(), v]));
    const call = {
      url,
      method: (init.method ?? 'GET').toUpperCase(),
      headers,
      body: init.body,
      path: url.pathname.replace(/^\/v[\d.]+/, ''),
      form: parseBody(init.body, headers),
    };
    calls.push(call);
    const result = responder(call) ?? defaultResponder(call);
    return new Response(JSON.stringify(result), { status: 200, headers: { 'content-type': 'application/json' } });
  };
  return calls;
}

export const text = (res) => res.content.map((c) => c.text).join('\n');
export const loadTools = () => import('../.test-build/tools/index.js');
export const loadConfigModule = () => import('../.test-build/config.js');
