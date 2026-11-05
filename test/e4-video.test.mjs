// Ciclo E4 — spec: docs/specs/E4-video.md
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { BASE_ENV, setEnv, installFetch, text, currentAd, loadTools, loadConfigModule } from './helpers.mjs';

const arquivo = (nome, bytes = 16) => {
  const p = join(mkdtempSync(join(tmpdir(), 'mcp-video-')), nome);
  writeFileSync(p, Buffer.alloc(bytes, 1));
  return p;
};
const subiu = (c) => c.method === 'POST' && c.path.endsWith('/advideos');
const respUpload = (c) => (subiu(c) ? { id: 'v1' } : undefined);

// ---------- config ----------
test('E4 loadConfig: MAX_VIDEO_MB padrão 500, aceita decimal, rejeita inválido', async () => {
  const { loadConfig } = await loadConfigModule();
  assert.equal(loadConfig({ ...BASE_ENV }).maxVideoMb, 500);
  assert.equal(loadConfig({ ...BASE_ENV, MAX_VIDEO_MB: '0.5' }).maxVideoMb, 0.5);
  for (const ruim of ['abc', '0', '-3']) {
    assert.throws(() => loadConfig({ ...BASE_ENV, MAX_VIDEO_MB: ruim }), /MAX_VIDEO_MB/);
  }
});

// ---------- E4.1 upload_video ----------
test('E4.1 upload_video e get_video_status existem; upload_video não tem campo obrigatório', async () => {
  const { allDefinitions } = await loadTools();
  const up = allDefinitions.find((d) => d.name === 'upload_video');
  assert.ok(up, 'upload_video não existe');
  assert.deepEqual(up.inputSchema.required, []);
  const st = allDefinitions.find((d) => d.name === 'get_video_status');
  assert.deepEqual(st.inputSchema.required, ['video_id']);
});

test('E4.1 upload_video com file_path: multipart em /advideos, token no corpo, conta no retorno', async () => {
  setEnv({ PRODUCT_LABEL: 'Skolen' });
  const calls = installFetch(respUpload);
  const { dispatch } = await loadTools();
  const res = await dispatch('upload_video', { file_path: arquivo('reel.mp4'), title: 'Reel teste' });
  assert.notEqual(res.isError, true, text(res));
  assert.equal(calls.length, 1);
  const c = calls[0];
  assert.equal(c.path, '/act_111/advideos');
  assert.equal(c.form.source.name, 'reel.mp4');
  assert.equal(c.form.title, 'Reel teste');
  assert.equal(c.form.access_token, 'TESTTOKEN');
  assert.equal(c.url.href.includes('TESTTOKEN'), false);
  assert.match(text(res), /v1/);
  assert.match(text(res), /get_video_status/);
  assert.match(text(res), /Conta: Skolen \(act_111\)/);
});

test('E4.1 upload_video com file_url: formulário com file_url', async () => {
  setEnv();
  const calls = installFetch(respUpload);
  const { dispatch } = await loadTools();
  const res = await dispatch('upload_video', { file_url: 'https://cdn.exemplo.com/reel.mp4' });
  assert.notEqual(res.isError, true, text(res));
  assert.equal(calls[0].path, '/act_111/advideos');
  assert.equal(calls[0].form.file_url, 'https://cdn.exemplo.com/reel.mp4');
  assert.equal(calls[0].form.access_token, 'TESTTOKEN');
});

test('E4.1 upload_video: nenhum ou os dois (file_path e file_url) dá erro sem chamada', async () => {
  setEnv();
  const calls = installFetch();
  const { dispatch } = await loadTools();
  const nenhum = await dispatch('upload_video', {});
  const dois = await dispatch('upload_video', { file_path: arquivo('a.mp4'), file_url: 'https://x.com/a.mp4' });
  for (const r of [nenhum, dois]) {
    assert.equal(r.isError, true);
    assert.match(text(r), /file_path/);
    assert.match(text(r), /file_url/);
  }
  assert.equal(calls.length, 0);
});

test('E4.1 upload_video: arquivo inexistente ou extensão inválida dá erro sem chamada', async () => {
  setEnv();
  const calls = installFetch();
  const { dispatch } = await loadTools();
  const a = await dispatch('upload_video', { file_path: join(tmpdir(), 'nao-existe-xyz.mp4') });
  const b = await dispatch('upload_video', { file_path: arquivo('doc.pdf') });
  assert.equal(a.isError, true);
  assert.equal(b.isError, true);
  assert.match(text(b), /\.mp4/);
  assert.equal(calls.length, 0);
});

test('E4.1 upload_video acima de MAX_VIDEO_MB: erro sugerindo file_url, sem chamada', async () => {
  setEnv({ MAX_VIDEO_MB: '0.0005' }); // ~524 bytes
  const calls = installFetch();
  const { dispatch } = await loadTools();
  const res = await dispatch('upload_video', { file_path: arquivo('grande.mp4', 4096) });
  assert.equal(res.isError, true);
  assert.match(text(res), /MAX_VIDEO_MB/);
  assert.match(text(res), /file_url/);
  assert.equal(calls.length, 0);
});

// ---------- E4.2 get_video_status ----------
test('E4.2 get_video_status devolve o status do processamento (só leitura)', async () => {
  setEnv();
  const calls = installFetch((c) =>
    c.path === '/555'
      ? { id: '555', title: 'Reel', length: 21.5, picture: 'https://thumb/x.jpg', status: { video_status: 'processing' } }
      : undefined
  );
  const { dispatch } = await loadTools();
  const res = await dispatch('get_video_status', { video_id: '555' });
  assert.notEqual(res.isError, true, text(res));
  assert.equal(calls.length, 1);
  assert.equal(calls[0].method, 'GET');
  const j = JSON.parse(text(res));
  assert.equal(j.video_status, 'processing');
  assert.equal(j.thumbnail, 'https://thumb/x.jpg');
  assert.equal(j.length, 21.5);
});

// ---------- E4.3 create_ad com vídeo ----------
const PRONTO = { status: { video_status: 'ready' }, picture: 'https://thumb/auto.jpg' };
const novoVideo = { adset_id: '1', headline: 'H', body: 'B', video_id: '555', link_url: 'https://a.com/p' };
const respVideo = (video = PRONTO) => (c) => (c.method === 'GET' && c.path === '/555' ? video : undefined);
const specCriada = (calls) => {
  const c = calls.find((x) => x.method === 'POST' && x.path.endsWith('/adcreatives'));
  return c ? JSON.parse(c.form.object_story_spec) : undefined;
};

test('E4.3 create_ad com video_id usa video_data, miniatura automática e nasce pausado', async () => {
  setEnv({ PRODUCT_LABEL: 'Skolen' });
  const calls = installFetch(respVideo());
  const { dispatch } = await loadTools();
  const res = await dispatch('create_ad', { ...novoVideo, description: 'Teste grátis' });
  assert.notEqual(res.isError, true, text(res));
  const spec = specCriada(calls);
  assert.equal(spec.page_id, '999');
  assert.equal('link_data' in spec, false);
  assert.deepEqual(spec.video_data, {
    video_id: '555',
    title: 'H',
    message: 'B',
    link_description: 'Teste grátis',
    image_url: 'https://thumb/auto.jpg',
    call_to_action: { type: 'LEARN_MORE', value: { link: 'https://a.com/p' } },
  });
  const ad = calls.find((x) => x.method === 'POST' && x.path.endsWith('/ads'));
  assert.equal(ad.form.status, 'PAUSED');
  assert.match(text(res), /Conta: Skolen \(act_111\)/);
});

test('E4.3 miniatura informada (image_hash ou creative_url) vence a automática', async () => {
  setEnv();
  let calls = installFetch(respVideo());
  const { dispatch } = await loadTools();
  await dispatch('create_ad', { ...novoVideo, image_hash: 'hash123' });
  assert.equal(specCriada(calls).video_data.image_hash, 'hash123');
  assert.equal('image_url' in specCriada(calls).video_data, false);

  calls = installFetch(respVideo());
  await dispatch('create_ad', { ...novoVideo, creative_url: 'https://minha/capa.jpg' });
  assert.equal(specCriada(calls).video_data.image_url, 'https://minha/capa.jpg');
});

test('E4.3 vídeo ainda processando: erro com status e nenhum criativo nem anúncio criados', async () => {
  setEnv();
  const calls = installFetch(respVideo({ status: { video_status: 'processing' }, picture: 'https://t/x.jpg' }));
  const { dispatch } = await loadTools();
  const res = await dispatch('create_ad', novoVideo);
  assert.equal(res.isError, true);
  assert.match(text(res), /processing/);
  assert.match(text(res), /get_video_status/);
  assert.equal(calls.some((c) => c.method === 'POST'), false);
});

test('E4.3 vídeo sem miniatura em lugar nenhum: erro e nada criado', async () => {
  setEnv();
  const calls = installFetch(respVideo({ status: { video_status: 'ready' } }));
  const { dispatch } = await loadTools();
  const res = await dispatch('create_ad', novoVideo);
  assert.equal(res.isError, true);
  assert.match(text(res), /miniatura/);
  assert.equal(calls.some((c) => c.method === 'POST'), false);
});

test('E4.3 video_id respeita CTA, UTM e url_tags', async () => {
  setEnv({ DEFAULT_UTM: 'utm_source=meta', DEFAULT_CTA: 'SIGN_UP' });
  const calls = installFetch(respVideo());
  const { dispatch } = await loadTools();
  await dispatch('create_ad', { ...novoVideo, url_tags: 'utm_content={{ad.name}}' });
  const cta = specCriada(calls).video_data.call_to_action;
  assert.equal(cta.type, 'SIGN_UP');
  assert.equal(new URL(cta.value.link).searchParams.get('utm_source'), 'meta');
  assert.equal(calls.find((x) => x.path.endsWith('/adcreatives')).form.url_tags, 'utm_content={{ad.name}}');
});

test('E4.3 sem imagem e sem vídeo: erro cita video_id também (e nenhuma chamada)', async () => {
  setEnv();
  const calls = installFetch();
  const { dispatch } = await loadTools();
  const res = await dispatch('create_ad', { adset_id: '1', headline: 'H', body: 'B', link_url: 'https://a.com' });
  assert.equal(res.isError, true);
  assert.match(text(res), /video_id/);
  assert.equal(calls.length, 0);
});

test('E4.3 create_ad de imagem continua igual (guarda)', async () => {
  setEnv();
  const calls = installFetch();
  const { dispatch } = await loadTools();
  const res = await dispatch('create_ad', { adset_id: '1', headline: 'H', body: 'B', image_hash: 'abc', link_url: 'https://a.com' });
  assert.notEqual(res.isError, true, text(res));
  assert.ok(specCriada(calls).link_data);
  assert.equal('video_data' in specCriada(calls), false);
});

test('E4.3 create_ad declara video_id no schema', async () => {
  const { allDefinitions } = await loadTools();
  assert.equal(allDefinitions.find((d) => d.name === 'create_ad').inputSchema.properties.video_id?.type, 'string');
});

// ---------- E4.4 update_ad não mexe em vídeo ----------
test('E4.4 update_ad em anúncio de vídeo: erro explicando e nada enviado', async () => {
  setEnv();
  const ad = currentAd();
  ad.creative.object_story_spec = { page_id: '999', video_data: { video_id: '555', title: 'T' } };
  const calls = installFetch((c) => (c.method === 'GET' && c.path === '/9' ? ad : undefined));
  const { dispatch } = await loadTools();
  const res = await dispatch('update_ad', { ad_id: '9', headline: 'N' });
  assert.equal(res.isError, true);
  assert.match(text(res), /vídeo/);
  assert.equal(calls.some((c) => c.method === 'POST'), false);
});
