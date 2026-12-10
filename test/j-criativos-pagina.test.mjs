// Ciclo J — spec: docs/specs/J-criativos-da-pagina-e-instagram.md
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, readdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { setEnv, text, loadTools } from './helpers.mjs';

const SEM_PERMISSAO = { error: { message: 'Application does not have permission for this action', code: 10 } };

/**
 * fetch simulado que distingue o token usado. `rotas[path]` é uma função (token, url) → resposta JSON.
 * Endereços de CDN devolvem bytes. Guarda todas as chamadas.
 */
function instala(rotas) {
  const calls = [];
  globalThis.fetch = async (input, init = {}) => {
    const url = new URL(typeof input === 'string' ? input : (input.url ?? String(input)));
    const auth = init.headers?.Authorization ?? '';
    const token = auth.replace(/^Bearer /, '');
    const path = url.pathname.replace(/^\/v[\d.]+/, '');
    calls.push({ url, path, token, method: (init.method ?? 'GET').toUpperCase() });
    if (url.hostname.endsWith('fbcdn.net') || url.hostname.endsWith('cdninstagram.com')) {
      const tipo = url.pathname.endsWith('.mp4') ? 'video/mp4' : 'image/jpeg';
      return new Response(Buffer.from('bytes'), { status: 200, headers: { 'content-type': tipo } });
    }
    if (path === '/999') {
      return new Response(JSON.stringify(token === 'TESTTOKEN' ? { access_token: 'PAGETOKEN', id: '999' } : SEM_PERMISSAO));
    }
    const r = rotas[path];
    return new Response(JSON.stringify(r ? r(token, url) : { data: [] }));
  };
  return calls;
}

const soPagina = (ok) => (token) => (token === 'PAGETOKEN' ? ok : SEM_PERMISSAO);

test('J1 vídeo da Página: falha com o token de anúncios e sai com o token da Página', async () => {
  setEnv();
  const calls = instala({
    '/act_111/ads': () => ({
      data: [
        { id: '1', name: 'Malu', creative: { id: '50', video_id: '700' } },
        { id: '2', name: 'Kids', creative: { id: '51', video_id: '701' } },
      ],
    }),
    '/700': soPagina({ source: 'https://video.fbcdn.net/700.mp4', length: 30 }),
    '/701': soPagina({ source: 'https://video.fbcdn.net/701.mp4', length: 40 }),
  });
  const { dispatch } = await loadTools();
  const res = await dispatch('get_ad_creative_assets', {});
  assert.notEqual(res.isError, true, text(res));
  const lista = JSON.parse(text(res));
  assert.equal(lista[0].arquivos[0].url, 'https://video.fbcdn.net/700.mp4');
  assert.equal(lista[0].arquivos[0].id, '700');
  assert.equal(lista[0].arquivos[0].fonte, 'criativo');
  assert.equal(lista[1].arquivos[0].url, 'https://video.fbcdn.net/701.mp4');
  assert.equal(calls.filter((c) => c.path === '/999').length, 1, 'token da Página é pedido uma vez só');
  assert.ok(!text(res).includes('PAGETOKEN'), 'token da Página não aparece no resultado');
  assert.ok(calls.every((c) => c.method === 'GET'));
  assert.ok(calls.every((c) => !c.url.toString().includes('TOKEN')), 'nenhum token na URL');
});

test('J1 vídeo sem acesso nem pela Página: erro traz o video_id e as duas tentativas', async () => {
  setEnv();
  instala({
    '/act_111/ads': () => ({ data: [{ id: '1', name: 'X', creative: { object_story_spec: { video_data: { video_id: '702' } } } }] }),
    '/702': () => SEM_PERMISSAO,
  });
  const { dispatch } = await loadTools();
  const lista = JSON.parse(text(await dispatch('get_ad_creative_assets', {})));
  const v = lista[0].arquivos[0];
  assert.equal(v.id, '702');
  assert.equal(v.fonte, 'video_data');
  assert.match(v.erro, /vídeo 702/);
  assert.match(v.erro, /token da Página/);
});

test('J2 post da Página: lido com o token da Página quando o de anúncios não tem permissão', async () => {
  setEnv();
  instala({
    '/act_111/ads': () => ({ data: [{ id: '3', name: 'Spoiler', creative: { effective_object_story_id: '999_1' } }] }),
    '/999_1': soPagina({ attachments: { data: [{ media_type: 'video', target: { id: '800' } }] } }),
    '/800': soPagina({ source: 'https://video.fbcdn.net/800.mp4' }),
  });
  const { dispatch } = await loadTools();
  const lista = JSON.parse(text(await dispatch('get_ad_creative_assets', {})));
  assert.deepEqual(lista[0].avisos, []);
  assert.equal(lista[0].arquivos[0].tipo, 'video');
  assert.equal(lista[0].arquivos[0].url, 'https://video.fbcdn.net/800.mp4');
  assert.equal(lista[0].arquivos[0].fonte, 'post 999_1');
});

test('J3 vídeo bloqueado: a mesma mídia vem pelo Instagram', async () => {
  setEnv();
  instala({
    '/act_111/ads': () => ({
      data: [{ id: '4', name: 'Malu', creative: { id: '52', video_id: '703', effective_instagram_media_id: '1789' } }],
    }),
    '/703': () => SEM_PERMISSAO,
    '/1789': soPagina({ id: '1789', media_type: 'VIDEO', media_url: 'https://scontent.cdninstagram.com/r.mp4' }),
  });
  const pasta = mkdtempSync(join(tmpdir(), 'criativos-'));
  const { dispatch } = await loadTools();
  const res = await dispatch('download_ad_creatives', { output_dir: pasta });
  assert.notEqual(res.isError, true, text(res));
  const lista = JSON.parse(text(res).split('\n').slice(1).join('\n'));
  const ig = lista[0].arquivos.find((a) => a.fonte === 'instagram');
  assert.equal(ig.tipo, 'video');
  assert.ok(ig.bytes > 0);
  assert.ok(lista[0].avisos.some((a) => a.includes('Instagram')));
  assert.ok(readdirSync(join(pasta, '4')).some((f) => f.endsWith('-video-instagram.mp4')));
});

test('J3 Instagram com carrossel: um arquivo por cartão', async () => {
  setEnv();
  instala({
    '/act_111/ads': () => ({ data: [{ id: '5', name: 'Post', creative: { effective_object_story_id: '999_2', effective_instagram_media_id: '1790' } }] }),
    '/999_2': () => SEM_PERMISSAO,
    '/1790': () => ({
      id: '1790',
      media_type: 'CAROUSEL_ALBUM',
      children: {
        data: [
          { id: 'a', media_type: 'IMAGE', media_url: 'https://scontent.cdninstagram.com/a.jpg' },
          { id: 'b', media_type: 'VIDEO', media_url: 'https://scontent.cdninstagram.com/b.mp4' },
        ],
      },
    }),
  });
  const { dispatch } = await loadTools();
  const lista = JSON.parse(text(await dispatch('get_ad_creative_assets', {})));
  assert.deepEqual(lista[0].arquivos.map((a) => [a.tipo, a.rotulo, a.id]), [['imagem', 'cartao 1', 'a'], ['video', 'cartao 2', 'b']]);
});

test('J3 Instagram só é tentado se o vídeo falhou: vídeo que sai direto não chama o Instagram', async () => {
  setEnv();
  const calls = instala({
    '/act_111/ads': () => ({ data: [{ id: '6', name: 'Ok', creative: { video_id: '704', effective_instagram_media_id: '1791' } }] }),
    '/704': () => ({ source: 'https://video.fbcdn.net/704.mp4' }),
  });
  const { dispatch } = await loadTools();
  await dispatch('get_ad_creative_assets', {});
  assert.ok(!calls.some((c) => c.path === '/1791'));
  assert.ok(!calls.some((c) => c.path === '/999'), 'sem falha, nem pede o token da Página');
});

test('J4 nada pôde ser lido: miniatura maior do criativo, com id', async () => {
  setEnv();
  const calls = instala({
    '/act_111/ads': () => ({
      data: [{ id: '7', name: 'X', creative: { id: '53', video_id: '705', thumbnail_url: 'https://scontent.fbcdn.net/p64.jpg' } }],
    }),
    '/705': () => SEM_PERMISSAO,
    '/53': (t, url) => ({ thumbnail_url: `https://scontent.fbcdn.net/big-${url.searchParams.get('thumbnail_width')}.jpg` }),
  });
  const { dispatch } = await loadTools();
  const lista = JSON.parse(text(await dispatch('get_ad_creative_assets', {})));
  const mini = lista[0].arquivos.find((a) => a.tipo === 'miniatura');
  assert.equal(mini.url, 'https://scontent.fbcdn.net/big-1080.jpg');
  assert.equal(mini.id, '53');
  assert.ok(lista[0].arquivos.some((a) => a.tipo === 'video' && a.erro), 'o erro do vídeo continua visível');
  assert.ok(calls.some((c) => c.path === '/53'));
});

test('J4 miniatura maior indisponível: cai na miniatura pequena do anúncio', async () => {
  setEnv();
  instala({
    '/act_111/ads': () => ({
      data: [{ id: '8', name: 'X', creative: { id: '54', video_id: '706', thumbnail_url: 'https://scontent.fbcdn.net/p64.jpg' } }],
    }),
    '/706': () => SEM_PERMISSAO,
    '/54': () => SEM_PERMISSAO,
  });
  const { dispatch } = await loadTools();
  const lista = JSON.parse(text(await dispatch('get_ad_creative_assets', {})));
  assert.equal(lista[0].arquivos.find((a) => a.tipo === 'miniatura').url, 'https://scontent.fbcdn.net/p64.jpg');
});
