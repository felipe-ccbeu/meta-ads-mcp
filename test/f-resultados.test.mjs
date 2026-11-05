// Ciclo F — spec: docs/specs/F-resultados-e-controle.md
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { setEnv, installFetch, text, loadTools } from './helpers.mjs';

const amanha = () => new Date(Date.now() + 24 * 3600 * 1000).toISOString();
const emDias = (n) => new Date(Date.now() + n * 24 * 3600 * 1000).toISOString();

// ---------- F1 get_ad_insights ----------
test('F1 get_ad_insights está registrado, só leitura, sem obrigatórios', async () => {
  const { allDefinitions } = await loadTools();
  const def = allDefinitions.find((d) => d.name === 'get_ad_insights');
  assert.ok(def);
  assert.deepEqual(def.inputSchema.required, []);
});

test('F1 por campanha: level=ad, campos por anúncio e período padrão', async () => {
  setEnv();
  const calls = installFetch(() => ({ data: [{ ad_id: '1', ad_name: 'A', spend: '10' }] }));
  const { dispatch } = await loadTools();
  const res = await dispatch('get_ad_insights', { campaign_id: '55' });
  assert.notEqual(res.isError, true, text(res));
  assert.equal(calls.length, 1);
  assert.equal(calls[0].method, 'GET');
  assert.equal(calls[0].path, '/55/insights');
  assert.equal(calls[0].url.searchParams.get('level'), 'ad');
  assert.equal(calls[0].url.searchParams.get('date_preset'), 'last_30d');
  for (const f of ['ad_id', 'ad_name', 'adset_name', 'campaign_name', 'spend', 'ctr', 'actions']) {
    assert.match(calls[0].url.searchParams.get('fields'), new RegExp(f));
  }
  assert.match(text(res), /"ad_name": "A"/);
});

test('F1 por conjunto, por anúncio e pela conta usam a rota certa', async () => {
  setEnv();
  const calls = installFetch(() => ({ data: [{ ad_id: '1' }] }));
  const { dispatch } = await loadTools();
  await dispatch('get_ad_insights', { adset_id: '66' });
  await dispatch('get_ad_insights', { ad_id: '77' });
  await dispatch('get_ad_insights', {});
  assert.deepEqual(calls.map((c) => c.path), ['/66/insights', '/77/insights', '/act_111/insights']);
  assert.ok(calls.every((c) => c.url.searchParams.get('level') === 'ad'));
});

test('F1 since/until viram time_range e ignoram date_range', async () => {
  setEnv();
  const calls = installFetch(() => ({ data: [{ ad_id: '1' }] }));
  const { dispatch } = await loadTools();
  await dispatch('get_ad_insights', { campaign_id: '55', since: '2026-11-01', until: '2026-11-05', date_range: 'last_7d' });
  assert.deepEqual(JSON.parse(calls[0].url.searchParams.get('time_range')), { since: '2026-11-01', until: '2026-11-05' });
  assert.equal(calls[0].url.searchParams.get('date_preset'), null);
});

test('F1 date_range escolhido é repassado', async () => {
  setEnv();
  const calls = installFetch(() => ({ data: [{ ad_id: '1' }] }));
  const { dispatch } = await loadTools();
  await dispatch('get_ad_insights', { campaign_id: '55', date_range: 'last_7d' });
  assert.equal(calls[0].url.searchParams.get('date_preset'), 'last_7d');
});

test('F1 erros de validação não chamam a Meta', async () => {
  setEnv();
  const calls = installFetch();
  const { dispatch } = await loadTools();
  const dois = await dispatch('get_ad_insights', { ad_id: '1', campaign_id: '2' });
  assert.equal(dois.isError, true);
  assert.match(text(dois), /apenas um|só um|somente um/i);
  const so = await dispatch('get_ad_insights', { campaign_id: '2', since: '2026-11-01' });
  assert.equal(so.isError, true);
  assert.match(text(so), /since.*until|until.*since/i);
  assert.equal(calls.length, 0);
});

test('F1 sem dados no período dá mensagem clara', async () => {
  setEnv();
  installFetch(() => ({ data: [] }));
  const { dispatch } = await loadTools();
  const res = await dispatch('get_ad_insights', { campaign_id: '55' });
  assert.notEqual(res.isError, true);
  assert.match(text(res), /Sem dados no período/);
});

// ---------- F2 end_time e lifetime_budget ----------
test('F2 create_adset com end_time envia end_time', async () => {
  setEnv();
  const calls = installFetch();
  const { dispatch } = await loadTools();
  const fim = emDias(7);
  const res = await dispatch('create_adset', { campaign_id: 'c1', name: 'S', daily_budget: 2000, end_time: fim });
  assert.notEqual(res.isError, true, text(res));
  const post = calls.find((c) => c.method === 'POST');
  assert.equal(post.form.end_time, fim);
  assert.equal(post.form.daily_budget, '2000');
  assert.match(text(res), /término/i);
});

test('F2 create_adset com lifetime_budget + end_time: manda lifetime_budget e NÃO daily_budget', async () => {
  setEnv();
  const calls = installFetch();
  const { dispatch } = await loadTools();
  const res = await dispatch('create_adset', { campaign_id: 'c1', name: 'S', lifetime_budget: 70000, end_time: emDias(7) });
  assert.notEqual(res.isError, true, text(res));
  const post = calls.find((c) => c.method === 'POST');
  assert.equal(post.form.lifetime_budget, '70000');
  assert.equal(post.form.daily_budget, undefined);
  assert.match(text(res), /total/i);
});

test('F2 create_adset sem daily_budget nem lifetime_budget: erro sem chamada', async () => {
  setEnv();
  const calls = installFetch();
  const { dispatch } = await loadTools();
  const res = await dispatch('create_adset', { campaign_id: 'c1', name: 'S' });
  assert.equal(res.isError, true);
  assert.match(text(res), /daily_budget.*lifetime_budget|lifetime_budget.*daily_budget/);
  assert.equal(calls.length, 0);
});

test('F2 daily_budget e lifetime_budget juntos: erro', async () => {
  setEnv();
  const calls = installFetch();
  const { dispatch } = await loadTools();
  const res = await dispatch('create_adset', {
    campaign_id: 'c1', name: 'S', daily_budget: 2000, lifetime_budget: 50000, end_time: emDias(5),
  });
  assert.equal(res.isError, true);
  assert.match(text(res), /junto|ao mesmo tempo|um dos dois/i);
  assert.equal(calls.length, 0);
});

test('F2 lifetime_budget sem end_time: erro', async () => {
  setEnv();
  const calls = installFetch();
  const { dispatch } = await loadTools();
  const res = await dispatch('create_adset', { campaign_id: 'c1', name: 'S', lifetime_budget: 50000 });
  assert.equal(res.isError, true);
  assert.match(text(res), /end_time/);
  assert.equal(calls.length, 0);
});

test('F2 end_time inválido, no passado ou antes do início: erro sem chamada', async () => {
  setEnv();
  const calls = installFetch();
  const { dispatch } = await loadTools();
  for (const extra of [
    { end_time: 'amanhã' },
    { end_time: '2020-01-01T00:00:00-03:00' },
    { start_time: emDias(5), end_time: emDias(3) },
  ]) {
    const res = await dispatch('create_adset', { campaign_id: 'c1', name: 'S', daily_budget: 2000, ...extra });
    assert.equal(res.isError, true, JSON.stringify(extra));
    assert.match(text(res), /end_time/);
  }
  assert.equal(calls.length, 0);
});

test('F2 lifetime_budget inválido (não inteiro, zero, negativo): erro', async () => {
  setEnv();
  const calls = installFetch();
  const { dispatch } = await loadTools();
  for (const v of [0, -5, 1000.5]) {
    const res = await dispatch('create_adset', { campaign_id: 'c1', name: 'S', lifetime_budget: v, end_time: emDias(5) });
    assert.equal(res.isError, true, String(v));
  }
  assert.equal(calls.length, 0);
});

test('F2 equivalente diário abaixo de R$15 é erro', async () => {
  setEnv();
  const calls = installFetch();
  const { dispatch } = await loadTools();
  // 10 dias, 5000 centavos = 500/dia
  const res = await dispatch('create_adset', { campaign_id: 'c1', name: 'S', lifetime_budget: 5000, end_time: emDias(10) });
  assert.equal(res.isError, true);
  assert.match(text(res), /1500/);
  assert.equal(calls.length, 0);
});

test('F2 MAX_DAILY_BUDGET vale para o equivalente diário do orçamento total', async () => {
  setEnv({ MAX_DAILY_BUDGET: '5000' });
  const calls = installFetch();
  const { dispatch } = await loadTools();
  // 5 dias, 50000 centavos = 10000/dia > 5000
  const acima = await dispatch('create_adset', { campaign_id: 'c1', name: 'S', lifetime_budget: 50000, end_time: emDias(5) });
  assert.equal(acima.isError, true);
  assert.match(text(acima), /MAX_DAILY_BUDGET/);
  assert.equal(calls.length, 0);
  // 10 dias, 40000 = 4000/dia <= 5000
  const abaixo = await dispatch('create_adset', { campaign_id: 'c1', name: 'S', lifetime_budget: 40000, end_time: emDias(10) });
  assert.notEqual(abaixo.isError, true, text(abaixo));
});

test('F2 create_adset continua aceitando só daily_budget (sem end_time)', async () => {
  setEnv();
  const calls = installFetch();
  const { dispatch } = await loadTools();
  const res = await dispatch('create_adset', { campaign_id: 'c1', name: 'S', daily_budget: 2000 });
  assert.notEqual(res.isError, true, text(res));
  const post = calls.find((c) => c.method === 'POST');
  assert.equal(post.form.end_time, undefined);
  assert.equal(post.form.lifetime_budget, undefined);
});

test('F2 schema: daily_budget deixou de ser obrigatório e há end_time/lifetime_budget', async () => {
  const { allDefinitions } = await loadTools();
  const c = allDefinitions.find((d) => d.name === 'create_adset');
  assert.deepEqual(c.inputSchema.required, ['campaign_id', 'name']);
  for (const nome of ['create_adset', 'update_adset']) {
    const d = allDefinitions.find((x) => x.name === nome);
    assert.ok(d.inputSchema.properties.end_time, `${nome} sem end_time`);
    assert.ok(d.inputSchema.properties.lifetime_budget, `${nome} sem lifetime_budget`);
  }
});

test('F2 update_adset envia end_time e lifetime_budget', async () => {
  setEnv();
  const calls = installFetch();
  const { dispatch } = await loadTools();
  const fim = emDias(6);
  const res = await dispatch('update_adset', { adset_id: 's1', lifetime_budget: 60000, end_time: fim });
  assert.notEqual(res.isError, true, text(res));
  const post = calls.find((c) => c.method === 'POST');
  assert.equal(post.form.lifetime_budget, '60000');
  assert.equal(post.form.end_time, fim);
});

test('F2 update_adset: só end_time funciona; lifetime_budget sem end_time e conflito dão erro', async () => {
  setEnv();
  const calls = installFetch();
  const { dispatch } = await loadTools();
  const ok = await dispatch('update_adset', { adset_id: 's1', end_time: emDias(3) });
  assert.notEqual(ok.isError, true, text(ok));
  const antes = calls.length;
  const sem = await dispatch('update_adset', { adset_id: 's1', lifetime_budget: 60000 });
  assert.equal(sem.isError, true);
  assert.match(text(sem), /end_time/);
  const ambos = await dispatch('update_adset', { adset_id: 's1', daily_budget: 2000, lifetime_budget: 60000, end_time: emDias(6) });
  assert.equal(ambos.isError, true);
  const passado = await dispatch('update_adset', { adset_id: 's1', end_time: '2020-01-01T00:00:00-03:00' });
  assert.equal(passado.isError, true);
  assert.equal(calls.length, antes, 'erros não podem chamar a Meta');
});

test('F2 update_adset respeita MAX_DAILY_BUDGET no orçamento total', async () => {
  setEnv({ MAX_DAILY_BUDGET: '5000' });
  const calls = installFetch();
  const { dispatch } = await loadTools();
  const res = await dispatch('update_adset', { adset_id: 's1', lifetime_budget: 50000, end_time: emDias(5) });
  assert.equal(res.isError, true);
  assert.match(text(res), /MAX_DAILY_BUDGET/);
  assert.equal(calls.length, 0);
});

test('F2 get_adsets pede datas e orçamento total', async () => {
  setEnv();
  const calls = installFetch();
  const { dispatch } = await loadTools();
  await dispatch('get_adsets', {});
  const f = calls[0].url.searchParams.get('fields');
  for (const campo of ['start_time', 'end_time', 'lifetime_budget', 'budget_remaining']) assert.match(f, new RegExp(campo));
});

// ---------- F3 toggle_campaign ----------
test('F3 toggle_campaign pause: PAUSED, sem confirm', async () => {
  setEnv();
  const calls = installFetch();
  const { dispatch } = await loadTools();
  const res = await dispatch('toggle_campaign', { campaign_id: '55', action: 'pause' });
  assert.notEqual(res.isError, true, text(res));
  assert.equal(calls.length, 1);
  assert.equal(calls[0].method, 'POST');
  assert.equal(calls[0].path, '/55');
  assert.equal(calls[0].form.status, 'PAUSED');
  assert.match(text(res), /PAUSED/);
  assert.match(text(res), /Conta:/);
  assert.ok(!calls[0].url.search.includes('TESTTOKEN'), 'token na URL');
});

test('F3 toggle_campaign enable exige confirm: true', async () => {
  setEnv();
  const calls = installFetch();
  const { dispatch } = await loadTools();
  const sem = await dispatch('toggle_campaign', { campaign_id: '55', action: 'enable' });
  assert.equal(sem.isError, true);
  assert.match(text(sem), /confirm/);
  const texto = await dispatch('toggle_campaign', { campaign_id: '55', action: 'enable', confirm: 'true' });
  assert.equal(texto.isError, true);
  assert.equal(calls.length, 0);
  const com = await dispatch('toggle_campaign', { campaign_id: '55', action: 'enable', confirm: true });
  assert.notEqual(com.isError, true, text(com));
  assert.equal(calls[0].form.status, 'ACTIVE');
});

test('F3 toggle_campaign: ação inválida é erro; schema tem confirm', async () => {
  setEnv();
  const calls = installFetch();
  const { dispatch, allDefinitions } = await loadTools();
  const res = await dispatch('toggle_campaign', { campaign_id: '55', action: 'delete' });
  assert.equal(res.isError, true);
  assert.equal(calls.length, 0);
  const def = allDefinitions.find((d) => d.name === 'toggle_campaign');
  assert.deepEqual(def.inputSchema.required, ['campaign_id', 'action']);
  assert.ok(def.inputSchema.properties.confirm);
});

// ---------- F4 status de aprovação ----------
test('F4 get_ad e list_ads pedem status real e motivos', async () => {
  setEnv();
  const calls = installFetch(() => ({ id: '9', data: [] }));
  const { dispatch } = await loadTools();
  await dispatch('get_ad', { ad_id: '9' });
  await dispatch('list_ads', {});
  for (const c of calls) {
    const f = c.url.searchParams.get('fields');
    for (const campo of ['effective_status', 'configured_status', 'ad_review_feedback', 'issues_info']) {
      assert.match(f, new RegExp(campo), `${c.path} sem ${campo}`);
    }
  }
});

test('F4 list_ads aceita filtros de aprovação', async () => {
  setEnv();
  const calls = installFetch();
  const { dispatch, allDefinitions } = await loadTools();
  const def = allDefinitions.find((d) => d.name === 'list_ads');
  for (const s of ['PENDING_REVIEW', 'DISAPPROVED', 'WITH_ISSUES']) {
    assert.ok(def.inputSchema.properties.status.enum.includes(s), s);
  }
  await dispatch('list_ads', { status: 'DISAPPROVED' });
  assert.deepEqual(JSON.parse(calls[0].url.searchParams.get('filtering')), [
    { field: 'effective_status', operator: 'IN', value: ['DISAPPROVED'] },
  ]);
});

test('F4 get_ad_review sem ad_id filtra reprovados, com problema e em análise', async () => {
  setEnv();
  const calls = installFetch(() => ({
    data: [
      {
        id: '1', name: 'Ad reprovado', effective_status: 'DISAPPROVED',
        ad_review_feedback: { global: { '2859024': 'Texto com excesso de promessa' } },
        issues_info: [{ level: 'AD', error_summary: 'Anúncio reprovado', error_message: 'Viola a política X' }],
      },
      { id: '2', name: 'Ad em análise', effective_status: 'PENDING_REVIEW' },
    ],
  }));
  const { dispatch } = await loadTools();
  const res = await dispatch('get_ad_review', {});
  assert.notEqual(res.isError, true, text(res));
  assert.equal(calls[0].path, '/act_111/ads');
  assert.deepEqual(JSON.parse(calls[0].url.searchParams.get('filtering')), [
    { field: 'effective_status', operator: 'IN', value: ['DISAPPROVED', 'WITH_ISSUES', 'PENDING_REVIEW', 'IN_PROCESS'] },
  ]);
  const t = text(res);
  assert.match(t, /1/);
  assert.match(t, /Ad reprovado/);
  assert.match(t, /DISAPPROVED/);
  assert.match(t, /Texto com excesso de promessa/);
  assert.match(t, /Viola a política X/);
  assert.match(t, /Ad em análise/);
  assert.match(t, /PENDING_REVIEW/);
});

test('F4 get_ad_review com ad_id consulta só aquele anúncio', async () => {
  setEnv();
  const calls = installFetch(() => ({
    id: '9', name: 'Meu ad', effective_status: 'ACTIVE',
  }));
  const { dispatch } = await loadTools();
  const res = await dispatch('get_ad_review', { ad_id: '9' });
  assert.notEqual(res.isError, true, text(res));
  assert.equal(calls[0].path, '/9');
  assert.match(text(res), /Meu ad/);
  assert.match(text(res), /ACTIVE/);
});

test('F4 get_ad_review sem nenhum problema dá mensagem clara', async () => {
  setEnv();
  installFetch(() => ({ data: [] }));
  const { dispatch } = await loadTools();
  const res = await dispatch('get_ad_review', {});
  assert.match(text(res), /Nenhum anúncio reprovado, com problema ou em análise\./);
});

test('F4 get_ad_review aguenta feedback por posicionamento e campos ausentes', async () => {
  setEnv();
  installFetch(() => ({
    data: [{
      id: '3', name: 'Ad X', effective_status: 'WITH_ISSUES',
      ad_review_feedback: { placement_specific: { facebook: { '1': 'Motivo no Facebook' } } },
    }],
  }));
  const { dispatch } = await loadTools();
  const res = await dispatch('get_ad_review', {});
  assert.notEqual(res.isError, true, text(res));
  assert.match(text(res), /Motivo no Facebook/);
});
