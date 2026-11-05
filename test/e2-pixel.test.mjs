// Ciclo E2 — spec: docs/specs/E2-pixel-e-eventos.md
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { setEnv, installFetch, text, loadTools } from './helpers.mjs';

const adsetCall = (calls) => calls.find((x) => x.method === 'POST' && x.path.endsWith('/adsets'));
const novoAdset = { campaign_id: 'c1', name: 'S', daily_budget: 2000 };

// ---------- E2.1 list_pixels ----------
test('E2.1 list_pixels existe nas definições, sem parâmetros obrigatórios', async () => {
  const { allDefinitions } = await loadTools();
  const def = allDefinitions.find((d) => d.name === 'list_pixels');
  assert.ok(def, 'list_pixels não existe');
  assert.deepEqual(def.inputSchema.required, []);
});

test('E2.1 list_pixels faz UMA leitura em /adspixels e devolve a lista', async () => {
  setEnv();
  const calls = installFetch((c) =>
    c.method === 'GET' && c.path === '/act_111/adspixels'
      ? { data: [{ id: '777', name: 'Pixel Skolen', last_fired_time: '2026-11-05T10:00:00+0000' }] }
      : undefined
  );
  const { dispatch } = await loadTools();
  const res = await dispatch('list_pixels', {});
  assert.notEqual(res.isError, true, text(res));
  assert.equal(calls.length, 1);
  assert.equal(calls[0].method, 'GET');
  assert.match(calls[0].url.searchParams.get('fields'), /id/);
  assert.match(calls[0].url.searchParams.get('fields'), /last_fired_time/);
  assert.equal(JSON.parse(text(res))[0].id, '777');
});

// ---------- E2.2 create_adset ----------
test('E2.2 pixel + evento + OFFSITE_CONVERSIONS: promoted_object com evento em maiúsculas', async () => {
  setEnv();
  const calls = installFetch();
  const { dispatch } = await loadTools();
  const res = await dispatch('create_adset', {
    ...novoAdset, optimization_goal: 'OFFSITE_CONVERSIONS', pixel_id: '777', conversion_event: 'complete_registration',
  });
  assert.notEqual(res.isError, true, text(res));
  const f = adsetCall(calls).form;
  assert.equal(f.optimization_goal, 'OFFSITE_CONVERSIONS');
  assert.deepEqual(JSON.parse(f.promoted_object), { pixel_id: '777', custom_event_type: 'COMPLETE_REGISTRATION' });
});

test('E2.2 OFFSITE_CONVERSIONS sem pixel: erro citando pixel_id e conversion_event, sem chamada', async () => {
  setEnv();
  const calls = installFetch();
  const { dispatch } = await loadTools();
  const res = await dispatch('create_adset', { ...novoAdset, optimization_goal: 'OFFSITE_CONVERSIONS' });
  assert.equal(res.isError, true);
  assert.match(text(res), /pixel_id/);
  assert.match(text(res), /conversion_event/);
  assert.equal(calls.length, 0);
});

test('E2.2 OFFSITE_CONVERSIONS com pixel mas sem evento: erro e nenhuma chamada', async () => {
  setEnv();
  const calls = installFetch();
  const { dispatch } = await loadTools();
  const res = await dispatch('create_adset', { ...novoAdset, optimization_goal: 'OFFSITE_CONVERSIONS', pixel_id: '777' });
  assert.equal(res.isError, true);
  assert.match(text(res), /conversion_event/);
  assert.equal(calls.length, 0);
});

test('E2.2 conversion_event sem pixel_id: erro citando pixel_id', async () => {
  setEnv();
  const calls = installFetch();
  const { dispatch } = await loadTools();
  const res = await dispatch('create_adset', { ...novoAdset, conversion_event: 'LEAD' });
  assert.equal(res.isError, true);
  assert.match(text(res), /pixel_id/);
  assert.equal(calls.length, 0);
});

test('E2.2 só pixel_id (meta de cliques): promoted_object só com o pixel', async () => {
  setEnv();
  const calls = installFetch();
  const { dispatch } = await loadTools();
  await dispatch('create_adset', { ...novoAdset, pixel_id: '777' });
  assert.deepEqual(JSON.parse(adsetCall(calls).form.promoted_object), { pixel_id: '777' });
});

test('E2.2 sem pixel e sem evento: promoted_object não é enviado (guarda)', async () => {
  setEnv();
  const calls = installFetch();
  const { dispatch } = await loadTools();
  await dispatch('create_adset', novoAdset);
  assert.equal('promoted_object' in adsetCall(calls).form, false);
});

test('E2.2 evento com formato inválido: erro e nenhuma chamada', async () => {
  setEnv();
  const calls = installFetch();
  const { dispatch } = await loadTools();
  const res = await dispatch('create_adset', { ...novoAdset, pixel_id: '777', conversion_event: 'compra!' });
  assert.equal(res.isError, true);
  assert.match(text(res), /conversion_event/);
  assert.equal(calls.length, 0);
});

test('E2.2 create_adset declara pixel_id, conversion_event e a meta OFFSITE_CONVERSIONS', async () => {
  const { allDefinitions } = await loadTools();
  const props = allDefinitions.find((d) => d.name === 'create_adset').inputSchema.properties;
  assert.equal(props.pixel_id?.type, 'string');
  assert.equal(props.conversion_event?.type, 'string');
  assert.ok(props.optimization_goal.enum.includes('OFFSITE_CONVERSIONS'));
});

// ---------- E2.3 update_adset ----------
const updateCall = (calls) => calls.find((x) => x.method === 'POST' && x.path === '/s1');

test('E2.3 update_adset normaliza o evento para maiúsculas', async () => {
  setEnv();
  const calls = installFetch();
  const { dispatch } = await loadTools();
  const res = await dispatch('update_adset', { adset_id: 's1', pixel_id: '777', conversion_event: 'lead' });
  assert.notEqual(res.isError, true, text(res));
  assert.deepEqual(JSON.parse(updateCall(calls).form.promoted_object), { pixel_id: '777', custom_event_type: 'LEAD' });
});

test('E2.3 update_adset: conversion_event sem pixel_id agora é erro (antes era ignorado)', async () => {
  setEnv();
  const calls = installFetch();
  const { dispatch } = await loadTools();
  const res = await dispatch('update_adset', { adset_id: 's1', conversion_event: 'LEAD' });
  assert.equal(res.isError, true);
  assert.match(text(res), /pixel_id/);
  assert.equal(calls.length, 0);
});

test('E2.3 update_adset: a descrição do evento não sugere mais valores em minúsculas', async () => {
  const { allDefinitions } = await loadTools();
  const desc = allDefinitions.find((d) => d.name === 'update_adset').inputSchema.properties.conversion_event.description;
  assert.doesNotMatch(desc, /Contact, Lead, Purchase/);
  assert.match(desc, /PURCHASE/);
});
