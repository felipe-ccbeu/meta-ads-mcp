// Ciclo D — spec: docs/specs/D-ajustes.md
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { ROOT, BASE_ENV, setEnv, installFetch, text, currentAd, loadTools, loadConfigModule } from './helpers.mjs';

const linkDataOf = (calls) => {
  const c = calls.find((x) => x.method === 'POST' && x.path.endsWith('/adcreatives'));
  return JSON.parse(c.form.object_story_spec).link_data;
};
const novoAd = { adset_id: '1', headline: 'H', body: 'B', image_hash: 'abc', link_url: 'https://a.com/p' };

// ---------- D1 loadConfig ----------
test('D1 loadConfig: DEFAULT_CTA padrão LEARN_MORE e normaliza para maiúsculas', async () => {
  const { loadConfig } = await loadConfigModule();
  assert.equal(loadConfig({ ...BASE_ENV }).defaultCta, 'LEARN_MORE');
  assert.equal(loadConfig({ ...BASE_ENV, DEFAULT_CTA: 'sign_up' }).defaultCta, 'SIGN_UP');
});

test('D1 loadConfig rejeita DEFAULT_CTA fora do formato', async () => {
  const { loadConfig } = await loadConfigModule();
  assert.throws(() => loadConfig({ ...BASE_ENV, DEFAULT_CTA: 'sign up!' }), /DEFAULT_CTA/);
});

test('D1 loadConfig aceita DEFAULT_UTM válido e rejeita inválido', async () => {
  const { loadConfig } = await loadConfigModule();
  assert.equal(loadConfig({ ...BASE_ENV, DEFAULT_UTM: 'utm_source=meta&utm_medium=paid' }).defaultUtm, 'utm_source=meta&utm_medium=paid');
  assert.equal(loadConfig({ ...BASE_ENV }).defaultUtm, undefined);
  assert.throws(() => loadConfig({ ...BASE_ENV, DEFAULT_UTM: 'utm_source' }), /DEFAULT_UTM/);
});

// ---------- D1 CTA nas ferramentas ----------
test('D1 create_ad: botão padrão é LEARN_MORE (guarda de regressão)', async () => {
  setEnv();
  const calls = installFetch();
  const { dispatch } = await loadTools();
  await dispatch('create_ad', novoAd);
  assert.equal(linkDataOf(calls).call_to_action.type, 'LEARN_MORE');
});

test('D1 create_ad: DEFAULT_CTA muda o botão', async () => {
  setEnv({ DEFAULT_CTA: 'SIGN_UP' });
  const calls = installFetch();
  const { dispatch } = await loadTools();
  await dispatch('create_ad', novoAd);
  assert.equal(linkDataOf(calls).call_to_action.type, 'SIGN_UP');
});

test('D1 create_ad: call_to_action informado vence o DEFAULT_CTA', async () => {
  setEnv({ DEFAULT_CTA: 'SIGN_UP' });
  const calls = installFetch();
  const { dispatch } = await loadTools();
  await dispatch('create_ad', { ...novoAd, call_to_action: 'SHOP_NOW' });
  assert.equal(linkDataOf(calls).call_to_action.type, 'SHOP_NOW');
});

test('D1 update_ad mantém o botão que o anúncio já tem', async () => {
  setEnv({ DEFAULT_CTA: 'SIGN_UP' });
  const atual = currentAd();
  atual.creative.object_story_spec.link_data.call_to_action.type = 'SHOP_NOW';
  const calls = installFetch((c) => (c.method === 'GET' && c.path === '/9' ? atual : undefined));
  const { dispatch } = await loadTools();
  await dispatch('update_ad', { ad_id: '9', headline: 'N' });
  assert.equal(linkDataOf(calls).call_to_action.type, 'SHOP_NOW');
});

test('D1 update_ad: call_to_action informado vence o atual', async () => {
  setEnv();
  const calls = installFetch();
  const { dispatch } = await loadTools();
  await dispatch('update_ad', { ad_id: '9', call_to_action: 'APPLY_NOW' });
  assert.equal(linkDataOf(calls).call_to_action.type, 'APPLY_NOW');
});

test('D1 create_ad e update_ad declaram call_to_action no schema', async () => {
  const { allDefinitions } = await loadTools();
  for (const nome of ['create_ad', 'update_ad']) {
    const def = allDefinitions.find((d) => d.name === nome);
    assert.equal(def.inputSchema.properties.call_to_action?.type, 'string', nome);
  }
});

// ---------- D1 UTM ----------
test('D1 UTM é acrescentado ao link e ao link do botão', async () => {
  setEnv({ DEFAULT_UTM: 'utm_source=meta&utm_medium=paid' });
  const calls = installFetch();
  const { dispatch } = await loadTools();
  await dispatch('create_ad', novoAd);
  const ld = linkDataOf(calls);
  for (const link of [ld.link, ld.call_to_action.value.link]) {
    const u = new URL(link);
    assert.equal(u.origin + u.pathname, 'https://a.com/p');
    assert.equal(u.searchParams.get('utm_source'), 'meta');
    assert.equal(u.searchParams.get('utm_medium'), 'paid');
  }
});

test('D1 UTM não sobrescreve parâmetro que já está no link', async () => {
  setEnv({ DEFAULT_UTM: 'utm_source=meta&utm_medium=paid' });
  const calls = installFetch();
  const { dispatch } = await loadTools();
  await dispatch('create_ad', { ...novoAd, link_url: 'https://a.com/p?utm_source=newsletter' });
  const u = new URL(linkDataOf(calls).link);
  assert.equal(u.searchParams.get('utm_source'), 'newsletter');
  assert.equal(u.searchParams.get('utm_medium'), 'paid');
});

test('D1 sem DEFAULT_UTM o link fica exatamente como veio', async () => {
  setEnv();
  const calls = installFetch();
  const { dispatch } = await loadTools();
  await dispatch('create_ad', novoAd);
  assert.equal(linkDataOf(calls).link, 'https://a.com/p');
});

test('D1 update_ad aplica o UTM ao link atual do anúncio', async () => {
  setEnv({ DEFAULT_UTM: 'utm_source=meta' });
  const calls = installFetch();
  const { dispatch } = await loadTools();
  await dispatch('update_ad', { ad_id: '9', headline: 'N' });
  assert.equal(new URL(linkDataOf(calls).link).searchParams.get('utm_source'), 'meta');
});

// ---------- D2 status real ----------
test('D2 update_ad mostra o status real do anúncio (ACTIVE)', async () => {
  setEnv();
  const ativo = currentAd({ status: 'ACTIVE' });
  installFetch((c) => (c.method === 'GET' && c.path === '/9' ? ativo : undefined));
  const { dispatch } = await loadTools();
  const res = await dispatch('update_ad', { ad_id: '9', headline: 'N' });
  assert.match(text(res), /Status: ACTIVE/);
  assert.doesNotMatch(text(res), /PAUSED \(mantido\)/);
});

test('D2 update_ad pede o campo status ao buscar o anúncio', async () => {
  setEnv();
  const calls = installFetch();
  const { dispatch } = await loadTools();
  await dispatch('update_ad', { ad_id: '9', headline: 'N' });
  const get = calls.find((c) => c.method === 'GET' && c.path === '/9');
  assert.match(get.url.searchParams.get('fields'), /\bstatus\b/);
});

// ---------- D3 token fora do endereço ----------
const TOKEN = 'TESTTOKEN';
const pngTemp = () => {
  const p = join(mkdtempSync(join(tmpdir(), 'mcp-img-')), 'x.png');
  writeFileSync(p, Buffer.from('89504e470d0a1a0a', 'hex'));
  return p;
};

// [ferramenta, args, forma de envio esperada]
const USOS = [
  ['get_campaigns', () => ({}), 'header'],
  ['delete_ad', () => ({ ad_id: '9', confirm: true }), 'header'],
  ['toggle_ad', () => ({ ad_id: '9', action: 'pause' }), 'corpo'],
  ['create_campaign', () => ({ name: 'C' }), 'corpo'],
  ['create_adset', () => ({ campaign_id: 'c1', name: 'S', daily_budget: 2000 }), 'corpo'],
  ['upload_image', () => ({ file_path: pngTemp() }), 'corpo'],
];

for (const [nome, args, modo] of USOS) {
  test(`D3 ${nome}: token ${modo === 'header' ? 'no cabeçalho Authorization' : 'no corpo'} e fora da URL`, async () => {
    setEnv();
    const calls = installFetch();
    const { dispatch } = await loadTools();
    const res = await dispatch(nome, args());
    assert.notEqual(res.isError, true, text(res));
    assert.ok(calls.length >= 1);
    for (const c of calls) {
      assert.equal(c.url.searchParams.has('access_token'), false, `${c.method} ${c.path} tem access_token na URL`);
      assert.equal(c.url.href.includes(TOKEN), false);
    }
    const c = calls[0];
    if (modo === 'header') assert.equal(c.headers.authorization, `Bearer ${TOKEN}`);
    else assert.equal(c.form.access_token, TOKEN);
  });
}

test('D3 update_ad: nenhuma das chamadas leva o token na URL', async () => {
  setEnv();
  const calls = installFetch();
  const { dispatch } = await loadTools();
  await dispatch('update_ad', { ad_id: '9', headline: 'N' });
  for (const c of calls) assert.equal(c.url.href.includes(TOKEN), false, `${c.method} ${c.path}`);
});

// ---------- D4 documentação ----------
test('D4 README documenta variáveis, whoami e confirm', () => {
  const readme = readFileSync(join(ROOT, 'README.md'), 'utf8');
  for (const v of [
    'META_ACCESS_TOKEN', 'META_AD_ACCOUNT_ID', 'META_PAGE_ID', 'PRODUCT_LABEL', 'DEFAULT_LINK_URL',
    'DEFAULT_COUNTRIES', 'DEFAULT_CTA', 'DEFAULT_UTM', 'MAX_DAILY_BUDGET', 'whoami', 'confirm',
  ]) {
    assert.ok(readme.includes(v), `README sem "${v}"`);
  }
});

test('D4 .env.example não existe (o servidor não lê .env)', () => {
  assert.equal(existsSync(join(ROOT, '.env.example')), false);
});
