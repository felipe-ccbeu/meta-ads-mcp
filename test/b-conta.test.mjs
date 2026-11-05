// Ciclo B — spec: docs/specs/B-nao-errar-de-conta.md
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { ROOT, BASE_ENV, setEnv, installFetch, text, loadTools, loadConfigModule } from './helpers.mjs';

// ---------- B1 loadConfig ----------
test('B1 loadConfig sem nada lista TODAS as variáveis que faltam', async () => {
  const { loadConfig } = await loadConfigModule();
  assert.throws(() => loadConfig({}), (e) => {
    for (const k of ['META_ACCESS_TOKEN', 'META_AD_ACCOUNT_ID', 'META_PAGE_ID']) assert.match(e.message, new RegExp(k));
    return true;
  });
});

test('B1 loadConfig exige que a conta comece com act_', async () => {
  const { loadConfig } = await loadConfigModule();
  assert.throws(() => loadConfig({ ...BASE_ENV, META_AD_ACCOUNT_ID: '123456' }), /act_/);
});

test('B1 loadConfig válido devolve os campos e os padrões', async () => {
  const { loadConfig } = await loadConfigModule();
  const c = loadConfig({ ...BASE_ENV, PRODUCT_LABEL: 'Skolen', DEFAULT_LINK_URL: 'https://skolen.com.br/' });
  assert.equal(c.token, 'TESTTOKEN');
  assert.equal(c.accountId, 'act_111');
  assert.equal(c.pageId, '999');
  assert.equal(c.productLabel, 'Skolen');
  assert.equal(c.defaultLinkUrl, 'https://skolen.com.br/');
  assert.deepEqual(c.defaultCountries, ['BR']);
});

test('B1 loadConfig rejeita país que não tem 2 letras', async () => {
  const { loadConfig } = await loadConfigModule();
  assert.throws(() => loadConfig({ ...BASE_ENV, DEFAULT_COUNTRIES: 'BR,Brasil' }), /DEFAULT_COUNTRIES/);
});

// ---------- B2 partida sem plano B ----------
test('B2 servidor sem configuração sai com código 1 e diz o que falta', () => {
  const r = spawnSync(process.execPath, [join(ROOT, '.test-build', 'index.js')], {
    cwd: mkdtempSync(join(tmpdir(), 'mcp-vazio-')), // pasta vazia: nenhum .env por perto
    env: { PATH: process.env.PATH ?? '' },
    input: '',
    timeout: 8000,
    encoding: 'utf8',
  });
  assert.equal(r.status, 1, `status=${r.status} stderr=${r.stderr}`);
  assert.match(r.stderr, /META_ACCESS_TOKEN/);
  assert.match(r.stderr, /META_AD_ACCOUNT_ID/);
});

test('B2 dotenv não é mais usado nem declarado', () => {
  const index = readFileSync(join(ROOT, 'src', 'index.ts'), 'utf8');
  const pkg = JSON.parse(readFileSync(join(ROOT, 'package.json'), 'utf8'));
  const lock = JSON.parse(readFileSync(join(ROOT, 'package-lock.json'), 'utf8'));
  assert.doesNotMatch(index, /dotenv/);
  assert.equal(pkg.dependencies.dotenv, undefined);
  assert.equal(lock.packages[''].dependencies.dotenv, undefined);
  assert.equal(lock.packages['node_modules/dotenv'], undefined);
});

// ---------- B3 whoami ----------
test('B3 whoami existe nas definições', async () => {
  const { allDefinitions } = await loadTools();
  assert.ok(allDefinitions.some((d) => d.name === 'whoami'));
});

test('B3 whoami devolve produto, conta e página com UMA chamada de leitura', async () => {
  setEnv({ PRODUCT_LABEL: 'Skolen' });
  const calls = installFetch();
  const { dispatch } = await loadTools();
  const res = await dispatch('whoami', {});
  assert.notEqual(res.isError, true, text(res));
  const info = JSON.parse(text(res));
  assert.equal(info.product, 'Skolen');
  assert.equal(info.account_id, 'act_111');
  assert.equal(info.account_name, 'SKOLEN');
  assert.equal(info.page_id, '999');
  assert.equal(calls.length, 1);
  assert.equal(calls[0].method, 'GET');
});

test('B3 whoami sem configuração completa dá erro e não chama a Meta', async () => {
  setEnv({}, { base: false });
  const calls = installFetch();
  const { dispatch } = await loadTools();
  const res = await dispatch('whoami', {});
  assert.equal(res.isError, true);
  assert.match(text(res), /META_AD_ACCOUNT_ID/);
  assert.equal(calls.length, 0);
});

// ---------- B4 toda escrita diz a conta ----------
const pngTemp = () => {
  const p = join(mkdtempSync(join(tmpdir(), 'mcp-img-')), 'x.png');
  writeFileSync(p, Buffer.from('89504e470d0a1a0a', 'hex'));
  return p;
};

const ESCRITAS = {
  create_campaign: () => ({ name: 'C' }),
  create_adset: () => ({ campaign_id: 'c1', name: 'S', daily_budget: 2000 }),
  update_adset: () => ({ adset_id: 's1', name: 'N' }),
  create_ad: () => ({ adset_id: '1', headline: 'H', body: 'B', image_hash: 'x', link_url: 'https://a.com' }),
  update_ad: () => ({ ad_id: '9', headline: 'N' }),
  toggle_ad: () => ({ ad_id: '9', action: 'pause' }),
  delete_ad: () => ({ ad_id: '9', confirm: true }),
  upload_image: () => ({ file_path: pngTemp() }),
};

for (const [nome, args] of Object.entries(ESCRITAS)) {
  test(`B4 ${nome} informa "Skolen (act_111)" no retorno`, async () => {
    setEnv({ PRODUCT_LABEL: 'Skolen' });
    installFetch();
    const { dispatch } = await loadTools();
    const res = await dispatch(nome, args());
    assert.notEqual(res.isError, true, text(res));
    assert.match(text(res), /Conta: Skolen \(act_111\)/);
  });
}

test('B4 sem PRODUCT_LABEL a linha mostra só o act_id', async () => {
  setEnv();
  installFetch();
  const { dispatch } = await loadTools();
  const res = await dispatch('toggle_ad', { ad_id: '9', action: 'pause' });
  assert.match(text(res), /Conta: act_111\b/);
  assert.doesNotMatch(text(res), /undefined/);
});

test('B4 create_campaign devolve o ID da campanha em texto legível', async () => {
  setEnv({ PRODUCT_LABEL: 'Skolen' });
  installFetch();
  const { dispatch } = await loadTools();
  const res = await dispatch('create_campaign', { name: 'C' });
  assert.match(text(res), /camp_1/);
});
