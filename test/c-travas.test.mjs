// Ciclo C — spec: docs/specs/C-travas-de-seguranca.md
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { BASE_ENV, setEnv, installFetch, text, loadTools, loadConfigModule } from './helpers.mjs';

// ---------- C1 teto de orçamento ----------
test('C1 loadConfig lê MAX_DAILY_BUDGET como número (centavos)', async () => {
  const { loadConfig } = await loadConfigModule();
  assert.equal(loadConfig({ ...BASE_ENV, MAX_DAILY_BUDGET: '5000' }).maxDailyBudget, 5000);
  assert.equal(loadConfig({ ...BASE_ENV }).maxDailyBudget, undefined);
});

for (const ruim of ['abc', '0', '-100', '50.5']) {
  test(`C1 loadConfig rejeita MAX_DAILY_BUDGET inválido (${ruim})`, async () => {
    const { loadConfig } = await loadConfigModule();
    assert.throws(() => loadConfig({ ...BASE_ENV, MAX_DAILY_BUDGET: ruim }), /MAX_DAILY_BUDGET/);
  });
}

test('C1 create_adset acima do teto: erro claro e nenhuma chamada à Meta', async () => {
  setEnv({ MAX_DAILY_BUDGET: '5000' });
  const calls = installFetch();
  const { dispatch } = await loadTools();
  const res = await dispatch('create_adset', { campaign_id: 'c1', name: 'S', daily_budget: 6000 });
  assert.equal(res.isError, true);
  assert.match(text(res), /MAX_DAILY_BUDGET/);
  assert.match(text(res), /6000/);
  assert.match(text(res), /5000/);
  assert.equal(calls.length, 0);
});

test('C1 create_adset exatamente no teto passa', async () => {
  setEnv({ MAX_DAILY_BUDGET: '5000' });
  installFetch();
  const { dispatch } = await loadTools();
  const res = await dispatch('create_adset', { campaign_id: 'c1', name: 'S', daily_budget: 5000 });
  assert.notEqual(res.isError, true, text(res));
});

test('C1 update_adset acima do teto: erro e nenhuma chamada à Meta', async () => {
  setEnv({ MAX_DAILY_BUDGET: '5000' });
  const calls = installFetch();
  const { dispatch } = await loadTools();
  const res = await dispatch('update_adset', { adset_id: 's1', daily_budget: 6000 });
  assert.equal(res.isError, true);
  assert.match(text(res), /MAX_DAILY_BUDGET/);
  assert.equal(calls.length, 0);
});

test('C1 sem MAX_DAILY_BUDGET não há teto', async () => {
  setEnv();
  installFetch();
  const { dispatch } = await loadTools();
  const res = await dispatch('create_adset', { campaign_id: 'c1', name: 'S', daily_budget: 900000 });
  assert.notEqual(res.isError, true, text(res));
});

// ---------- C2 confirmação ----------
// [nome, args sem confirmação, args com confirmação]
const EXIGEM = [
  ['toggle_ad', { ad_id: '9', action: 'enable' }, { ad_id: '9', action: 'enable', confirm: true }],
  ['delete_ad', { ad_id: '9' }, { ad_id: '9', confirm: true }],
  ['update_adset', { adset_id: 's1', status: 'ACTIVE' }, { adset_id: 's1', status: 'ACTIVE', confirm: true }],
  ['create_adset', { campaign_id: 'c1', name: 'S', daily_budget: 2000, status: 'ACTIVE' }, { campaign_id: 'c1', name: 'S', daily_budget: 2000, status: 'ACTIVE', confirm: true }],
  ['create_campaign', { name: 'C', status: 'ACTIVE' }, { name: 'C', status: 'ACTIVE', confirm: true }],
];

for (const [nome, sem, com] of EXIGEM) {
  test(`C2 ${nome} sem confirm: erro citando confirm: true e nenhuma chamada`, async () => {
    setEnv();
    const calls = installFetch();
    const { dispatch } = await loadTools();
    const res = await dispatch(nome, sem);
    assert.equal(res.isError, true, text(res));
    assert.match(text(res), /confirm: true/);
    assert.equal(calls.length, 0);
  });

  test(`C2 ${nome} com confirm: true executa`, async () => {
    setEnv();
    const calls = installFetch();
    const { dispatch } = await loadTools();
    const res = await dispatch(nome, com);
    assert.notEqual(res.isError, true, text(res));
    assert.ok(calls.length >= 1);
  });

  test(`C2 ${nome} não aceita confirm como texto "true"`, async () => {
    setEnv();
    const calls = installFetch();
    const { dispatch } = await loadTools();
    const res = await dispatch(nome, { ...sem, confirm: 'true' });
    assert.equal(res.isError, true);
    assert.equal(calls.length, 0);
  });
}

test('C2 pausar anúncio não exige confirmação', async () => {
  setEnv();
  installFetch();
  const { dispatch } = await loadTools();
  const res = await dispatch('toggle_ad', { ad_id: '9', action: 'pause' });
  assert.notEqual(res.isError, true, text(res));
});

test('C2 criar adset e campanha com o padrão (PAUSED) não exige confirmação', async () => {
  setEnv();
  installFetch();
  const { dispatch } = await loadTools();
  const a = await dispatch('create_adset', { campaign_id: 'c1', name: 'S', daily_budget: 2000 });
  const c = await dispatch('create_campaign', { name: 'C' });
  assert.notEqual(a.isError, true, text(a));
  assert.notEqual(c.isError, true, text(c));
});

test('C2 pausar adset (status PAUSED) não exige confirmação', async () => {
  setEnv();
  installFetch();
  const { dispatch } = await loadTools();
  const res = await dispatch('update_adset', { adset_id: 's1', status: 'PAUSED' });
  assert.notEqual(res.isError, true, text(res));
});

test('C2 as cinco ferramentas declaram confirm (boolean) no schema', async () => {
  const { allDefinitions } = await loadTools();
  for (const [nome] of EXIGEM) {
    const def = allDefinitions.find((d) => d.name === nome);
    assert.equal(def.inputSchema.properties.confirm?.type, 'boolean', `${nome} sem confirm no schema`);
  }
});
