// Ciclo H — spec: docs/specs/H-pixel-qualidade-e-dominio.md
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { setEnv, installFetch, text, loadTools } from './helpers.mjs';

test('H1 get_adsets pede promoted_object e attribution_spec', async () => {
  setEnv();
  const calls = installFetch();
  const { dispatch } = await loadTools();
  const res = await dispatch('get_adsets', {});
  assert.notEqual(res.isError, true, text(res));
  const fields = calls[0].url.searchParams.get('fields');
  assert.match(fields, /promoted_object/);
  assert.match(fields, /attribution_spec/);
});

test('H todas as ferramentas novas existem e são só GET', async () => {
  const { allDefinitions } = await loadTools();
  for (const n of ['get_pixel_stats', 'get_dataset_quality', 'get_pixel_integration_quality', 'get_pixel_setup_quality', 'get_owned_domains']) {
    assert.ok(allDefinitions.find((d) => d.name === n), `${n} não existe`);
  }
});

test('H2 get_pixel_stats: GET em /{pixel}/stats com parâmetros e token fora da URL', async () => {
  setEnv();
  const calls = installFetch((c) => (c.path === '/123/stats' ? { data: [{ aggregation: 'event' }] } : undefined));
  const { dispatch } = await loadTools();
  const res = await dispatch('get_pixel_stats', { pixel_id: '123', aggregation: 'event_source', event_source: 'server_only' });
  assert.notEqual(res.isError, true, text(res));
  assert.equal(calls.length, 1);
  assert.equal(calls[0].method, 'GET');
  assert.equal(calls[0].url.searchParams.get('aggregation'), 'event_source');
  assert.equal(calls[0].url.searchParams.get('event_source'), 'SERVER_ONLY');
  assert.ok(!calls[0].url.toString().includes('TESTTOKEN'));
  assert.equal(JSON.parse(text(res))[0].aggregation, 'event');
});

test('H2 get_pixel_stats: pixel_id inválido, aggregation e event_source inválidos são erro sem chamada', async () => {
  setEnv();
  const calls = installFetch();
  const { dispatch } = await loadTools();
  for (const args of [
    { pixel_id: 'abc' },
    { pixel_id: '1/../2' },
    { pixel_id: '123', aggregation: 'nada' },
    { pixel_id: '123', event_source: 'OUTRO' },
  ]) {
    const res = await dispatch('get_pixel_stats', args);
    assert.equal(res.isError, true, JSON.stringify(args));
  }
  assert.equal(calls.length, 0);
});

test('H3 get_dataset_quality: GET /dataset_quality com dataset_id e campos padrão', async () => {
  setEnv();
  const calls = installFetch((c) => (c.path === '/dataset_quality' ? { web: [{ event_name: 'Lead' }] } : undefined));
  const { dispatch } = await loadTools();
  const res = await dispatch('get_dataset_quality', { pixel_id: '123', agent_name: 'x' });
  assert.notEqual(res.isError, true, text(res));
  assert.equal(calls[0].method, 'GET');
  assert.equal(calls[0].url.searchParams.get('dataset_id'), '123');
  assert.match(calls[0].url.searchParams.get('fields'), /event_match_quality/);
  assert.equal(calls[0].url.searchParams.get('agent_name'), 'x');
  assert.equal(JSON.parse(text(res)).web[0].event_name, 'Lead');
});

test('H3 get_dataset_quality: fields informado substitui o padrão', async () => {
  setEnv();
  const calls = installFetch();
  const { dispatch } = await loadTools();
  await dispatch('get_dataset_quality', { pixel_id: '123', fields: 'web{event_name}' });
  assert.equal(calls[0].url.searchParams.get('fields'), 'web{event_name}');
});

test('H3 erro da Meta (permissão) volta como erro', async () => {
  setEnv();
  installFetch((c) => (c.path === '/dataset_quality' ? { error: { message: 'sem permissão', code: 200 } } : undefined));
  const { dispatch } = await loadTools();
  const res = await dispatch('get_dataset_quality', { pixel_id: '123' });
  assert.equal(res.isError, true);
  assert.match(text(res), /sem permissão/);
});

test('H4 integration_quality e setup_quality: GET nas edges do pixel', async () => {
  setEnv();
  const calls = installFetch((c) => (/\/(integration|setup)_quality$/.test(c.path) ? { data: [{ ok: 1 }] } : undefined));
  const { dispatch } = await loadTools();
  const a = await dispatch('get_pixel_integration_quality', { pixel_id: '123', time_range: '7d' });
  const b = await dispatch('get_pixel_setup_quality', { pixel_id: '123' });
  assert.notEqual(a.isError, true, text(a));
  assert.notEqual(b.isError, true, text(b));
  assert.equal(calls[0].path, '/123/integration_quality');
  assert.equal(calls[0].url.searchParams.get('time_range'), '7d');
  assert.equal(calls[1].path, '/123/setup_quality');
  assert.ok(calls.every((c) => c.method === 'GET'));
});

test('H5 get_owned_domains com business_id: uma chamada em /{business}/owned_domains', async () => {
  setEnv();
  const calls = installFetch((c) => (c.path === '/555/owned_domains' ? { data: [{ id: 'd1' }] } : undefined));
  const { dispatch } = await loadTools();
  const res = await dispatch('get_owned_domains', { business_id: '555' });
  assert.notEqual(res.isError, true, text(res));
  assert.equal(calls.length, 1);
  assert.equal(JSON.parse(text(res))[0].id, 'd1');
});

test('H5 get_owned_domains sem business_id descobre o Business pela conta', async () => {
  setEnv();
  const calls = installFetch((c) => {
    if (c.path === '/act_111') return { business: { id: '777' } };
    if (c.path === '/777/owned_domains') return { data: [] };
    return undefined;
  });
  const { dispatch } = await loadTools();
  const res = await dispatch('get_owned_domains', {});
  assert.notEqual(res.isError, true, text(res));
  assert.deepEqual(calls.map((c) => c.path), ['/act_111', '/777/owned_domains']);
});

test('H5 get_owned_domains: conta sem Business e business_id inválido são erro', async () => {
  setEnv();
  const calls = installFetch((c) => (c.path === '/act_111' ? { id: 'act_111' } : undefined));
  const { dispatch } = await loadTools();
  const semBusiness = await dispatch('get_owned_domains', {});
  assert.equal(semBusiness.isError, true);
  assert.match(text(semBusiness), /business_id/);
  const n = calls.length;
  const invalido = await dispatch('get_owned_domains', { business_id: 'x y' });
  assert.equal(invalido.isError, true);
  assert.equal(calls.length, n);
});
