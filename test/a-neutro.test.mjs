// Ciclo A — spec: docs/specs/A-tirar-viva-vr.md
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { ROOT, setEnv, installFetch, text, currentAd, loadTools, loadConfigModule } from './helpers.mjs';

const creativeOf = (calls) => {
  const c = calls.find((x) => x.method === 'POST' && x.path.endsWith('/adcreatives'));
  return c ? JSON.parse(c.form.object_story_spec).link_data : undefined;
};
const targetingOf = (calls) => {
  const c = calls.find((x) => x.method === 'POST' && x.path.endsWith('/adsets'));
  return c ? JSON.parse(c.form.targeting) : undefined;
};

// ---------- A1 link de destino ----------
test('A1 create_ad sem link_url e sem DEFAULT_LINK_URL: erro e nenhuma chamada à Meta', async () => {
  setEnv();
  const calls = installFetch();
  const { dispatch } = await loadTools();
  const res = await dispatch('create_ad', { adset_id: '1', headline: 'H', body: 'B', image_hash: 'abc' });
  assert.equal(res.isError, true);
  assert.match(text(res), /DEFAULT_LINK_URL/);
  assert.match(text(res), /link_url/);
  assert.equal(calls.length, 0);
});

test('A1 create_ad usa DEFAULT_LINK_URL quando não há link_url', async () => {
  setEnv({ DEFAULT_LINK_URL: 'https://produto-a.com/' });
  const calls = installFetch();
  const { dispatch } = await loadTools();
  const res = await dispatch('create_ad', { adset_id: '1', headline: 'H', body: 'B', image_hash: 'abc' });
  assert.notEqual(res.isError, true, text(res));
  assert.equal(creativeOf(calls).link, 'https://produto-a.com/');
});

test('A1 create_ad: link_url informado vence o DEFAULT_LINK_URL', async () => {
  setEnv({ DEFAULT_LINK_URL: 'https://produto-a.com/' });
  const calls = installFetch();
  const { dispatch } = await loadTools();
  await dispatch('create_ad', { adset_id: '1', headline: 'H', body: 'B', image_hash: 'abc', link_url: 'https://outro.com/x' });
  assert.equal(creativeOf(calls).link, 'https://outro.com/x');
});

test('A1 update_ad mantém o link do criativo atual (guarda de regressão)', async () => {
  setEnv();
  const calls = installFetch();
  const { dispatch } = await loadTools();
  const res = await dispatch('update_ad', { ad_id: '9', headline: 'Novo' });
  assert.notEqual(res.isError, true, text(res));
  assert.equal(creativeOf(calls).link, 'https://exemplo.com/atual');
});

test('A1 update_ad: criativo sem link e sem DEFAULT_LINK_URL dá erro', async () => {
  setEnv();
  const semLink = currentAd();
  delete semLink.creative.object_story_spec.link_data.link;
  installFetch((c) => (c.method === 'GET' && c.path === '/9' ? semLink : undefined));
  const { dispatch } = await loadTools();
  const res = await dispatch('update_ad', { ad_id: '9', headline: 'Novo' });
  assert.equal(res.isError, true);
  assert.match(text(res), /DEFAULT_LINK_URL/);
});

test('A1 update_ad: criativo sem link usa DEFAULT_LINK_URL', async () => {
  setEnv({ DEFAULT_LINK_URL: 'https://produto-a.com/' });
  const semLink = currentAd();
  delete semLink.creative.object_story_spec.link_data.link;
  const calls = installFetch((c) => (c.method === 'GET' && c.path === '/9' ? semLink : undefined));
  const { dispatch } = await loadTools();
  const res = await dispatch('update_ad', { ad_id: '9', headline: 'Novo' });
  assert.notEqual(res.isError, true, text(res));
  assert.equal(creativeOf(calls).link, 'https://produto-a.com/');
});

// ---------- A2 sem idade fixa ----------
test('A2 create_adset sem idade informada não envia age_min/age_max', async () => {
  setEnv();
  const calls = installFetch();
  const { dispatch } = await loadTools();
  const res = await dispatch('create_adset', { campaign_id: 'c1', name: 'S', daily_budget: 2000 });
  assert.notEqual(res.isError, true, text(res));
  const t = targetingOf(calls);
  assert.equal('age_min' in t, false);
  assert.equal('age_max' in t, false);
});

test('A2 create_adset envia a idade quando informada', async () => {
  setEnv();
  const calls = installFetch();
  const { dispatch } = await loadTools();
  await dispatch('create_adset', { campaign_id: 'c1', name: 'S', daily_budget: 2000, age_min: 30, age_max: 50 });
  const t = targetingOf(calls);
  assert.equal(t.age_min, 30);
  assert.equal(t.age_max, 50);
});

// ---------- A3 país ----------
test('A3 sem countries e sem DEFAULT_COUNTRIES: BR', async () => {
  setEnv();
  const calls = installFetch();
  const { dispatch } = await loadTools();
  await dispatch('create_adset', { campaign_id: 'c1', name: 'S', daily_budget: 2000 });
  assert.deepEqual(targetingOf(calls).geo_locations.countries, ['BR']);
});

test('A3 DEFAULT_COUNTRIES define o padrão (lista, maiúsculas, sem espaços)', async () => {
  setEnv({ DEFAULT_COUNTRIES: 'br, pt' });
  const calls = installFetch();
  const { dispatch } = await loadTools();
  await dispatch('create_adset', { campaign_id: 'c1', name: 'S', daily_budget: 2000 });
  assert.deepEqual(targetingOf(calls).geo_locations.countries, ['BR', 'PT']);
});

test('A3 countries informado vence o DEFAULT_COUNTRIES', async () => {
  setEnv({ DEFAULT_COUNTRIES: 'BR,PT' });
  const calls = installFetch();
  const { dispatch } = await loadTools();
  await dispatch('create_adset', { campaign_id: 'c1', name: 'S', daily_budget: 2000, countries: ['US'] });
  assert.deepEqual(targetingOf(calls).geo_locations.countries, ['US']);
});

// ---------- A4 nomes e restos ----------
const PRODUTO = /vivr|viva[-_ ]?vr/i;

function arquivosFonte() {
  const out = [];
  const walk = (dir) => {
    for (const e of readdirSync(dir, { withFileTypes: true })) {
      const p = join(dir, e.name);
      if (e.isDirectory()) walk(p);
      else out.push(p);
    }
  };
  walk(join(ROOT, 'src'));
  for (const f of ['README.md', '.env.example', 'package.json', 'package-lock.json']) {
    if (existsSync(join(ROOT, f))) out.push(join(ROOT, f));
  }
  return out;
}

test('A4 nenhuma menção a produto (Vivr/Viva VR) no código e nos arquivos de projeto', () => {
  const achados = [];
  for (const f of arquivosFonte()) {
    readFileSync(f, 'utf8').split(/\r?\n/).forEach((linha, i) => {
      if (PRODUTO.test(linha)) achados.push(`${f.replace(ROOT, '')}:${i + 1}: ${linha.trim().slice(0, 90)}`);
    });
  }
  assert.deepEqual(achados, []);
});

test('A4 pacote e servidor se chamam meta-ads-mcp', async () => {
  const pkg = JSON.parse(readFileSync(join(ROOT, 'package.json'), 'utf8'));
  const lock = JSON.parse(readFileSync(join(ROOT, 'package-lock.json'), 'utf8'));
  assert.equal(pkg.name, 'meta-ads-mcp');
  assert.equal(lock.name, 'meta-ads-mcp');
  assert.equal(lock.packages[''].name, 'meta-ads-mcp');
  const { SERVER_NAME } = await loadConfigModule();
  assert.equal(SERVER_NAME, 'meta-ads-mcp');
});

test('A4 o script upload-to-correct-account.mjs não existe mais', () => {
  assert.equal(existsSync(join(ROOT, 'upload-to-correct-account.mjs')), false);
});
