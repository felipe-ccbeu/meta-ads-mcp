// Ciclo E3 — spec: docs/specs/E3-publicos-e-segmentacao.md
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { setEnv, installFetch, text, loadTools } from './helpers.mjs';

// ---------- E3.1 search_targeting ----------
const ITEM = { id: '6003481981664', name: 'Educação', audience_size_lower_bound: 1000, audience_size_upper_bound: 2000, path: ['Interesses', 'Educação'], topic: 'Educação' };

test('E3.1 search_targeting existe e exige type', async () => {
  const { allDefinitions } = await loadTools();
  const def = allDefinitions.find((d) => d.name === 'search_targeting');
  assert.ok(def, 'search_targeting não existe');
  assert.deepEqual(def.inputSchema.required, ['type']);
});

for (const [tipo, tipoMeta] of [['interest', 'adinterest'], ['job_title', 'adworkposition'], ['employer', 'adworkemployer']]) {
  test(`E3.1 search_targeting ${tipo} -> /search?type=${tipoMeta}&q=...`, async () => {
    setEnv();
    const calls = installFetch((c) => (c.path === '/search' ? { data: [ITEM] } : undefined));
    const { dispatch } = await loadTools();
    const res = await dispatch('search_targeting', { type: tipo, query: 'coordenador', limit: 5, locale: 'pt_BR' });
    assert.notEqual(res.isError, true, text(res));
    assert.equal(calls.length, 1);
    assert.equal(calls[0].method, 'GET');
    const q = calls[0].url.searchParams;
    assert.equal(q.get('type'), tipoMeta);
    assert.equal(q.get('q'), 'coordenador');
    assert.equal(q.get('limit'), '5');
    assert.equal(q.get('locale'), 'pt_BR');
    assert.equal(JSON.parse(text(res))[0].id, '6003481981664');
  });
}

test('E3.1 search_targeting: limit padrão 10 e máximo 50', async () => {
  setEnv();
  let calls = installFetch((c) => (c.path === '/search' ? { data: [] } : undefined));
  const { dispatch } = await loadTools();
  await dispatch('search_targeting', { type: 'interest', query: 'x' });
  assert.equal(calls[0].url.searchParams.get('limit'), '10');
  calls = installFetch((c) => (c.path === '/search' ? { data: [] } : undefined));
  await dispatch('search_targeting', { type: 'interest', query: 'x', limit: 500 });
  assert.equal(calls[0].url.searchParams.get('limit'), '50');
});

test('E3.1 search_targeting behavior usa adTargetingCategory e filtra pelo nome', async () => {
  setEnv();
  const calls = installFetch((c) =>
    c.path === '/search'
      ? { data: [{ id: '1', name: 'Facebook Page admins' }, { id: '2', name: 'Small business owners' }, { id: '3', name: 'Page ADMINS (business)' }] }
      : undefined
  );
  const { dispatch } = await loadTools();
  const res = await dispatch('search_targeting', { type: 'behavior', query: 'admins' });
  assert.equal(calls[0].url.searchParams.get('type'), 'adTargetingCategory');
  assert.equal(calls[0].url.searchParams.get('class'), 'behaviors');
  assert.deepEqual(JSON.parse(text(res)).map((i) => i.id), ['1', '3']);
});

test('E3.1 search_targeting sem query (interest) ou type inválido: erro e nenhuma chamada', async () => {
  setEnv();
  const calls = installFetch();
  const { dispatch } = await loadTools();
  const a = await dispatch('search_targeting', { type: 'interest' });
  const b = await dispatch('search_targeting', { type: 'pizza', query: 'x' });
  assert.equal(a.isError, true);
  assert.match(text(a), /query/);
  assert.equal(b.isError, true);
  assert.match(text(b), /type/);
  assert.equal(calls.length, 0);
});

// ---------- E3.2 list_audiences ----------
test('E3.2 list_audiences faz UMA leitura em /customaudiences', async () => {
  setEnv();
  const calls = installFetch((c) =>
    c.path === '/act_111/customaudiences' ? { data: [{ id: '55', name: 'Visitantes 30d', subtype: 'WEBSITE' }] } : undefined
  );
  const { dispatch } = await loadTools();
  const res = await dispatch('list_audiences', {});
  assert.notEqual(res.isError, true, text(res));
  assert.equal(calls.length, 1);
  assert.equal(calls[0].method, 'GET');
  assert.match(calls[0].url.searchParams.get('fields'), /subtype/);
  assert.equal(JSON.parse(text(res))[0].id, '55');
});

// ---------- E3.3 create_adset ----------
const novo = { campaign_id: 'c1', name: 'S', daily_budget: 2000 };
const targetingCriado = (calls) => JSON.parse(calls.find((c) => c.method === 'POST' && c.path.endsWith('/adsets')).form.targeting);

test('E3.3 interests + job_titles formam UM bloco (OU) no flexible_spec', async () => {
  setEnv();
  const calls = installFetch();
  const { dispatch } = await loadTools();
  const res = await dispatch('create_adset', {
    ...novo,
    interests: [{ id: '6003481981664', name: 'Academic administration' }],
    job_titles: [{ id: '1409390956030725', name: 'Academic Coordinator' }],
  });
  assert.notEqual(res.isError, true, text(res));
  assert.deepEqual(targetingCriado(calls).flexible_spec, [
    {
      interests: [{ id: '6003481981664', name: 'Academic administration' }],
      work_positions: [{ id: '1409390956030725', name: 'Academic Coordinator' }],
    },
  ]);
});

test('E3.3 aceita IDs soltos (texto ou número) e employers/behaviors', async () => {
  setEnv();
  const calls = installFetch();
  const { dispatch } = await loadTools();
  await dispatch('create_adset', { ...novo, interests: ['6003'], employers: [123], behaviors: ['6015'] });
  assert.deepEqual(targetingCriado(calls).flexible_spec, [
    { interests: [{ id: '6003' }], employers: [{ id: '123' }], behaviors: [{ id: '6015' }] },
  ]);
});

test('E3.3 ID não numérico: erro citando o parâmetro e nenhuma chamada', async () => {
  setEnv();
  const calls = installFetch();
  const { dispatch } = await loadTools();
  const res = await dispatch('create_adset', { ...novo, interests: ['educacao'] });
  assert.equal(res.isError, true);
  assert.match(text(res), /interests/);
  assert.equal(calls.length, 0);
});

test('E3.3 custom_audiences e excluded_custom_audiences viram listas de {id}', async () => {
  setEnv();
  const calls = installFetch();
  const { dispatch } = await loadTools();
  await dispatch('create_adset', { ...novo, custom_audiences: ['55', '56'], excluded_custom_audiences: [{ id: '77', name: 'Clientes' }] });
  const t = targetingCriado(calls);
  assert.deepEqual(t.custom_audiences, [{ id: '55' }, { id: '56' }]);
  assert.deepEqual(t.excluded_custom_audiences, [{ id: '77', name: 'Clientes' }]);
});

test('E3.3 flexible_spec avançado passa como veio (blocos E)', async () => {
  setEnv();
  const calls = installFetch();
  const { dispatch } = await loadTools();
  const spec = [{ behaviors: [{ id: '6015683810783' }] }, { interests: [{ id: '6003481981664' }] }];
  await dispatch('create_adset', { ...novo, flexible_spec: spec });
  assert.deepEqual(targetingCriado(calls).flexible_spec, spec);
});

test('E3.3 flexible_spec junto com interests: erro e nenhuma chamada', async () => {
  setEnv();
  const calls = installFetch();
  const { dispatch } = await loadTools();
  const res = await dispatch('create_adset', { ...novo, flexible_spec: [{ interests: [{ id: '1' }] }], interests: ['2'] });
  assert.equal(res.isError, true);
  assert.match(text(res), /flexible_spec/);
  assert.equal(calls.length, 0);
});

test('E3.3 sem parâmetros de segmentação ou com listas vazias: nada é enviado (guarda)', async () => {
  setEnv();
  const calls = installFetch();
  const { dispatch } = await loadTools();
  await dispatch('create_adset', { ...novo, interests: [], custom_audiences: [] });
  const t = targetingCriado(calls);
  for (const k of ['flexible_spec', 'custom_audiences', 'excluded_custom_audiences']) assert.equal(k in t, false, k);
  assert.deepEqual(t.targeting_automation, { advantage_audience: 0 });
});

test('E3.3 create_adset e update_adset declaram os parâmetros de segmentação', async () => {
  const { allDefinitions } = await loadTools();
  for (const nome of ['create_adset', 'update_adset']) {
    const props = allDefinitions.find((d) => d.name === nome).inputSchema.properties;
    for (const p of ['interests', 'job_titles', 'employers', 'behaviors', 'flexible_spec', 'custom_audiences', 'excluded_custom_audiences']) {
      assert.equal(props[p]?.type, 'array', `${nome}.${p}`);
    }
  }
});

// ---------- E3.4 update_adset mescla ----------
const ATUAL = {
  age_min: 30,
  age_max: 65,
  geo_locations: { countries: ['BR'], location_types: ['home', 'recent'] },
  publisher_platforms: ['facebook', 'instagram'],
  facebook_positions: ['feed'],
  instagram_positions: ['stream', 'explore'],
  device_platforms: ['mobile', 'desktop'],
  flexible_spec: [
    { behaviors: [{ id: '6015683810783', name: 'Facebook Page admins' }] },
    { interests: [{ id: '6003481981664', name: 'Academic administration' }] },
  ],
  custom_audiences: [{ id: '55' }],
  targeting_automation: { advantage_audience: 0 },
};
const comAtual = () => installFetch((c) => (c.method === 'GET' && c.path === '/s1' ? { targeting: structuredClone(ATUAL) } : undefined));
const targetingEnviado = (calls) => JSON.parse(calls.find((c) => c.method === 'POST' && c.path === '/s1').form.targeting);

test('E3.4 mudar só a idade mantém todo o resto da segmentação', async () => {
  setEnv();
  const calls = comAtual();
  const { dispatch } = await loadTools();
  const res = await dispatch('update_adset', { adset_id: 's1', age_min: 25 });
  assert.notEqual(res.isError, true, text(res));
  assert.deepEqual(targetingEnviado(calls), { ...ATUAL, age_min: 25 });
});

test('E3.4 mudar países mantém location_types e o resto', async () => {
  setEnv();
  const calls = comAtual();
  const { dispatch } = await loadTools();
  await dispatch('update_adset', { adset_id: 's1', countries: ['PT'] });
  const t = targetingEnviado(calls);
  assert.deepEqual(t.geo_locations, { countries: ['PT'], location_types: ['home', 'recent'] });
  assert.deepEqual(t.flexible_spec, ATUAL.flexible_spec);
});

test('E3.4 mudar o placement troca só as chaves de posicionamento', async () => {
  setEnv();
  const calls = comAtual();
  const { dispatch } = await loadTools();
  await dispatch('update_adset', { adset_id: 's1', placement: 'story' });
  const t = targetingEnviado(calls);
  assert.deepEqual(t.publisher_platforms, ['instagram']);
  assert.deepEqual(t.instagram_positions, ['story']);
  assert.equal('facebook_positions' in t, false);
  assert.deepEqual(t.device_platforms, ['mobile', 'desktop']);
  assert.deepEqual(t.geo_locations, ATUAL.geo_locations);
});

test('E3.4 placement "all" remove as chaves de posicionamento', async () => {
  setEnv();
  const calls = comAtual();
  const { dispatch } = await loadTools();
  await dispatch('update_adset', { adset_id: 's1', placement: 'all' });
  const t = targetingEnviado(calls);
  for (const k of ['publisher_platforms', 'facebook_positions', 'instagram_positions']) assert.equal(k in t, false, k);
});

test('E3.4 interests substitui o flexible_spec inteiro e mantém o resto', async () => {
  setEnv();
  const calls = comAtual();
  const { dispatch } = await loadTools();
  await dispatch('update_adset', { adset_id: 's1', interests: ['6003'], job_titles: ['1409'] });
  const t = targetingEnviado(calls);
  assert.deepEqual(t.flexible_spec, [{ interests: [{ id: '6003' }], work_positions: [{ id: '1409' }] }]);
  assert.deepEqual(t.geo_locations, ATUAL.geo_locations);
  assert.deepEqual(t.custom_audiences, [{ id: '55' }]);
});

test('E3.4 custom_audiences substitui a lista; excluded_custom_audiences adiciona', async () => {
  setEnv();
  const calls = comAtual();
  const { dispatch } = await loadTools();
  await dispatch('update_adset', { adset_id: 's1', custom_audiences: ['90'], excluded_custom_audiences: ['91'] });
  const t = targetingEnviado(calls);
  assert.deepEqual(t.custom_audiences, [{ id: '90' }]);
  assert.deepEqual(t.excluded_custom_audiences, [{ id: '91' }]);
});

test('E3.4 lista vazia remove a chave', async () => {
  setEnv();
  const calls = comAtual();
  const { dispatch } = await loadTools();
  await dispatch('update_adset', { adset_id: 's1', custom_audiences: [], flexible_spec: [] });
  const t = targetingEnviado(calls);
  assert.equal('custom_audiences' in t, false);
  assert.equal('flexible_spec' in t, false);
  assert.equal(t.age_min, 30);
});

test('E3.4 sem parâmetro de segmentação não há leitura extra (guarda)', async () => {
  setEnv();
  const calls = installFetch();
  const { dispatch } = await loadTools();
  await dispatch('update_adset', { adset_id: 's1', status: 'PAUSED' });
  assert.equal(calls.length, 1);
  assert.equal(calls[0].method, 'POST');
});

test('E3.4 se a leitura da segmentação atual falhar, nada é enviado', async () => {
  setEnv();
  const calls = installFetch((c) => (c.method === 'GET' && c.path === '/s1' ? { error: { message: 'boom' } } : undefined));
  const { dispatch } = await loadTools();
  const res = await dispatch('update_adset', { adset_id: 's1', age_min: 25 });
  assert.equal(res.isError, true);
  assert.equal(calls.some((c) => c.method === 'POST'), false);
});

test('E3.4 ID inválido no update: erro e nenhuma chamada (nem a leitura)', async () => {
  setEnv();
  const calls = installFetch();
  const { dispatch } = await loadTools();
  const res = await dispatch('update_adset', { adset_id: 's1', custom_audiences: ['abc'] });
  assert.equal(res.isError, true);
  assert.match(text(res), /custom_audiences/);
  assert.equal(calls.length, 0);
});
