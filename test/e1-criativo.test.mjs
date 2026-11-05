// Ciclo E1 — spec: docs/specs/E1-descricao-e-url-tags.md
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { BASE_ENV, setEnv, installFetch, text, currentAd, loadTools, loadConfigModule } from './helpers.mjs';

const creativeCall = (calls) => calls.find((x) => x.method === 'POST' && x.path.endsWith('/adcreatives'));
const linkDataOf = (calls) => JSON.parse(creativeCall(calls).form.object_story_spec).link_data;
const novoAd = { adset_id: '1', headline: 'H', body: 'B', image_hash: 'abc', link_url: 'https://a.com/p' };
const adAtual = (extra = {}, linkExtra = {}) => {
  const a = currentAd(extra);
  Object.assign(a.creative.object_story_spec.link_data, linkExtra);
  return a;
};
const responde = (ad) => (c) => (c.method === 'GET' && c.path === '/9' ? ad : undefined);

// ---------- E1.1 descrição ----------
test('E1.1 create_ad envia description no link_data', async () => {
  setEnv();
  const calls = installFetch();
  const { dispatch } = await loadTools();
  await dispatch('create_ad', { ...novoAd, description: 'Teste grátis por 7 dias' });
  assert.equal(linkDataOf(calls).description, 'Teste grátis por 7 dias');
});

test('E1.1 create_ad sem description não envia o campo', async () => {
  setEnv();
  const calls = installFetch();
  const { dispatch } = await loadTools();
  await dispatch('create_ad', novoAd);
  assert.equal('description' in linkDataOf(calls), false);
});

test('E1.1 update_ad preserva a descrição atual quando não informada', async () => {
  setEnv();
  const calls = installFetch(responde(adAtual({}, { description: 'Descrição atual' })));
  const { dispatch } = await loadTools();
  await dispatch('update_ad', { ad_id: '9', headline: 'N' });
  assert.equal(linkDataOf(calls).description, 'Descrição atual');
});

test('E1.1 update_ad: description informada vence a atual', async () => {
  setEnv();
  const calls = installFetch(responde(adAtual({}, { description: 'Descrição atual' })));
  const { dispatch } = await loadTools();
  await dispatch('update_ad', { ad_id: '9', description: 'Nova' });
  assert.equal(linkDataOf(calls).description, 'Nova');
});

test('E1.1 update_ad sem descrição atual e sem parâmetro não envia o campo', async () => {
  setEnv();
  const calls = installFetch();
  const { dispatch } = await loadTools();
  await dispatch('update_ad', { ad_id: '9', headline: 'N' });
  assert.equal('description' in linkDataOf(calls), false);
});

// ---------- E1.2 url_tags ----------
const TAGS = 'utm_source=meta&utm_campaign={{campaign.name}}&utm_content={{ad.name}}';

test('E1.2 create_ad envia url_tags no criativo, com as variáveis intactas', async () => {
  setEnv();
  const calls = installFetch();
  const { dispatch } = await loadTools();
  await dispatch('create_ad', { ...novoAd, url_tags: TAGS });
  assert.equal(creativeCall(calls).form.url_tags, TAGS);
});

test('E1.2 create_ad usa DEFAULT_URL_TAGS quando não há parâmetro', async () => {
  setEnv({ DEFAULT_URL_TAGS: TAGS });
  const calls = installFetch();
  const { dispatch } = await loadTools();
  await dispatch('create_ad', novoAd);
  assert.equal(creativeCall(calls).form.url_tags, TAGS);
});

test('E1.2 create_ad: parâmetro vence o DEFAULT_URL_TAGS', async () => {
  setEnv({ DEFAULT_URL_TAGS: TAGS });
  const calls = installFetch();
  const { dispatch } = await loadTools();
  await dispatch('create_ad', { ...novoAd, url_tags: 'utm_source=outro' });
  assert.equal(creativeCall(calls).form.url_tags, 'utm_source=outro');
});

test('E1.2 create_ad sem url_tags e sem padrão não envia o campo', async () => {
  setEnv();
  const calls = installFetch();
  const { dispatch } = await loadTools();
  await dispatch('create_ad', novoAd);
  assert.equal('url_tags' in creativeCall(calls).form, false);
});

test('E1.2 update_ad pede url_tags ao buscar o anúncio atual', async () => {
  setEnv();
  const calls = installFetch();
  const { dispatch } = await loadTools();
  await dispatch('update_ad', { ad_id: '9', headline: 'N' });
  const get = calls.find((c) => c.method === 'GET' && c.path === '/9');
  assert.match(get.url.searchParams.get('fields'), /url_tags/);
});

test('E1.2 update_ad preserva o url_tags atual do criativo', async () => {
  setEnv({ DEFAULT_URL_TAGS: 'utm_source=padrao' });
  const atual = adAtual();
  atual.creative.url_tags = 'utm_source=atual';
  const calls = installFetch(responde(atual));
  const { dispatch } = await loadTools();
  await dispatch('update_ad', { ad_id: '9', headline: 'N' });
  assert.equal(creativeCall(calls).form.url_tags, 'utm_source=atual');
});

test('E1.2 update_ad: parâmetro vence o atual; sem atual usa o padrão', async () => {
  setEnv({ DEFAULT_URL_TAGS: 'utm_source=padrao' });
  const atual = adAtual();
  atual.creative.url_tags = 'utm_source=atual';
  let calls = installFetch(responde(atual));
  let { dispatch } = await loadTools();
  await dispatch('update_ad', { ad_id: '9', url_tags: 'utm_source=novo' });
  assert.equal(creativeCall(calls).form.url_tags, 'utm_source=novo');

  calls = installFetch(); // criativo atual sem url_tags
  ({ dispatch } = await loadTools());
  await dispatch('update_ad', { ad_id: '9', headline: 'N' });
  assert.equal(creativeCall(calls).form.url_tags, 'utm_source=padrao');
});

test('E1.2 url_tags inválido: erro citando url_tags e nenhuma chamada', async () => {
  setEnv();
  const calls = installFetch();
  const { dispatch } = await loadTools();
  const res = await dispatch('create_ad', { ...novoAd, url_tags: 'isso não é um formato válido' });
  assert.equal(res.isError, true);
  assert.match(text(res), /url_tags/);
  assert.equal(calls.length, 0);
});

test('E1.2 loadConfig valida DEFAULT_URL_TAGS (aceita variáveis, rejeita lixo)', async () => {
  const { loadConfig } = await loadConfigModule();
  assert.equal(loadConfig({ ...BASE_ENV, DEFAULT_URL_TAGS: TAGS }).defaultUrlTags, TAGS);
  assert.equal(loadConfig({ ...BASE_ENV }).defaultUrlTags, undefined);
  assert.throws(() => loadConfig({ ...BASE_ENV, DEFAULT_URL_TAGS: 'sem igual' }), /DEFAULT_URL_TAGS/);
});

test('E1 create_ad e update_ad declaram description e url_tags no schema', async () => {
  const { allDefinitions } = await loadTools();
  for (const nome of ['create_ad', 'update_ad']) {
    const props = allDefinitions.find((d) => d.name === nome).inputSchema.properties;
    assert.equal(props.description?.type, 'string', `${nome}.description`);
    assert.equal(props.url_tags?.type, 'string', `${nome}.url_tags`);
  }
});
