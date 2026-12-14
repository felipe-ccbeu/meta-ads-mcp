// Ciclo K — criar e apagar públicos de remarketing (website e lookalike)
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { setEnv, installFetch, text, loadTools } from './helpers.mjs';

const post = (calls) => calls.find((c) => c.method === 'POST' && c.path === '/act_111/customaudiences');

test('K1 create_audience e delete_audience existem; só delete exige confirm', async () => {
  const { allDefinitions } = await loadTools();
  const c = allDefinitions.find((d) => d.name === 'create_audience');
  const d = allDefinitions.find((x) => x.name === 'delete_audience');
  assert.ok(c && d);
  assert.deepEqual(c.inputSchema.required, ['kind', 'name']);
  assert.ok(d.inputSchema.properties.confirm);
});

test('K2 website: visitantes do pixel, 30 dias por padrão, prefill ligado', async () => {
  setEnv();
  const calls = installFetch((c) => (c.method === 'POST' ? { id: '777' } : undefined));
  const { dispatch } = await loadTools();
  const res = await dispatch('create_audience', { kind: 'website', name: 'Visitantes 30d', pixel_id: '123' });
  assert.notEqual(res.isError, true, text(res));
  const f = post(calls).form;
  assert.equal(f.subtype, 'WEBSITE');
  assert.equal(f.prefill, '1');
  const regra = JSON.parse(f.rule).inclusions.rules[0];
  assert.deepEqual(regra.event_sources, [{ id: '123', type: 'pixel' }]);
  assert.equal(regra.retention_seconds, 30 * 86400);
  assert.equal(regra.filter, undefined);
  assert.match(text(res), /777/);
  assert.match(text(res), /Conta:/);
});

test('K3 website com evento e URL gera filtro E e respeita retention_days', async () => {
  setEnv();
  const calls = installFetch();
  const { dispatch } = await loadTools();
  await dispatch('create_audience', { kind: 'website', name: 'Planos', pixel_id: '123', retention_days: 14, event: 'ViewContent', url_contains: '/planos' });
  const regra = JSON.parse(post(calls).form.rule).inclusions.rules[0];
  assert.equal(regra.retention_seconds, 14 * 86400);
  assert.deepEqual(regra.filter, {
    operator: 'and',
    filters: [
      { field: 'event', operator: 'eq', value: 'ViewContent' },
      { field: 'url', operator: 'i_contains', value: '/planos' },
    ],
  });
});

test('K4 lookalike: origem, país e ratio viram lookalike_spec', async () => {
  setEnv();
  const calls = installFetch();
  const { dispatch } = await loadTools();
  const res = await dispatch('create_audience', { kind: 'lookalike', name: 'LAL 1%', origin_audience_id: '55', country: 'br', ratio: 0.02 });
  assert.notEqual(res.isError, true, text(res));
  const f = post(calls).form;
  assert.equal(f.subtype, 'LOOKALIKE');
  assert.equal(f.origin_audience_id, '55');
  assert.deepEqual(JSON.parse(f.lookalike_spec), { type: 'custom_ratio', ratio: 0.02, country: 'BR' });
});

for (const [rotulo, args, re] of [
  ['kind inválido', { kind: 'x', name: 'A' }, /kind/],
  ['sem nome', { kind: 'website', name: ' ', pixel_id: '1' }, /name/],
  ['website sem pixel', { kind: 'website', name: 'A' }, /pixel_id/],
  ['pixel não numérico', { kind: 'website', name: 'A', pixel_id: 'abc' }, /pixel_id/],
  ['retenção acima de 180', { kind: 'website', name: 'A', pixel_id: '1', retention_days: 181 }, /retention_days/],
  ['operador de URL inválido', { kind: 'website', name: 'A', pixel_id: '1', url_contains: 'x', url_operator: 'rm' }, /url_operator/],
  ['lookalike sem origem', { kind: 'lookalike', name: 'A', country: 'BR' }, /origin_audience_id/],
  ['lookalike sem país', { kind: 'lookalike', name: 'A', origin_audience_id: '5' }, /country/],
  ['ratio acima de 10%', { kind: 'lookalike', name: 'A', origin_audience_id: '5', country: 'BR', ratio: 0.5 }, /ratio/],
]) {
  test(`K5 recusa antes de chamar a Meta: ${rotulo}`, async () => {
    setEnv();
    const calls = installFetch();
    const { dispatch } = await loadTools();
    const res = await dispatch('create_audience', args);
    assert.equal(res.isError, true);
    assert.match(text(res), re);
    assert.equal(calls.length, 0);
  });
}

test('K6 delete_audience sem confirm ou com ID inválido não chama a Meta', async () => {
  setEnv();
  const calls = installFetch();
  const { dispatch } = await loadTools();
  const a = await dispatch('delete_audience', { audience_id: '55' });
  const b = await dispatch('delete_audience', { audience_id: '55/../x', confirm: true });
  assert.equal(a.isError, true);
  assert.match(text(a), /confirm/);
  assert.equal(b.isError, true);
  assert.equal(calls.length, 0);
});

test('K7 delete_audience com confirm: true faz DELETE no ID', async () => {
  setEnv();
  const calls = installFetch();
  const { dispatch } = await loadTools();
  const res = await dispatch('delete_audience', { audience_id: '55', confirm: true });
  assert.notEqual(res.isError, true, text(res));
  assert.equal(calls[0].method, 'DELETE');
  assert.equal(calls[0].path, '/55');
  assert.match(text(res), /Público 55 apagado/);
});
