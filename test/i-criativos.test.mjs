// Ciclo I — spec: docs/specs/I-paginacao-e-criativos.md
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, existsSync, readdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { setEnv, installFetch, text, loadTools } from './helpers.mjs';

const loadCreatives = () => import('../.test-build/tools/creatives.js');

// ---------- I1 paginação ----------

test('I1 get_campaigns segue a paginação até o fim e junta as páginas', async () => {
  setEnv();
  const calls = installFetch((c) => {
    if (c.path !== '/act_111/campaigns') return undefined;
    return c.url.searchParams.get('after') === 'CUR1'
      ? { data: [{ id: '3' }], paging: { cursors: { after: 'CUR2' } } }
      : { data: [{ id: '1' }, { id: '2' }], paging: { cursors: { after: 'CUR1' }, next: 'https://graph/next' } };
  });
  const { dispatch } = await loadTools();
  const res = await dispatch('get_campaigns', {});
  assert.notEqual(res.isError, true, text(res));
  assert.deepEqual(JSON.parse(text(res)).map((c) => c.id), ['1', '2', '3']);
  assert.equal(calls.length, 2);
  assert.equal(calls[0].url.searchParams.get('limit'), '100');
  assert.equal(calls[1].url.searchParams.get('after'), 'CUR1');
  assert.ok(calls.every((c) => !c.url.toString().includes('TESTTOKEN')), 'token fora da URL');
});

test('I1 cursor repetido não vira laço infinito', async () => {
  setEnv();
  const calls = installFetch((c) =>
    c.path === '/act_111/campaigns' ? { data: [{ id: '1' }], paging: { cursors: { after: 'SAME' }, next: 'x' } } : undefined
  );
  const { dispatch } = await loadTools();
  const res = await dispatch('get_campaigns', {});
  assert.notEqual(res.isError, true, text(res));
  assert.ok(calls.length <= 3, `chamadas demais: ${calls.length}`);
});

test('I1 get_adsets, list_ads, list_audiences e list_pixels também paginam', async () => {
  setEnv();
  for (const [tool, path] of [
    ['get_adsets', '/act_111/adsets'],
    ['list_ads', '/act_111/ads'],
    ['list_audiences', '/act_111/customaudiences'],
    ['list_pixels', '/act_111/adspixels'],
  ]) {
    installFetch((c) => {
      if (c.path !== path) return undefined;
      return c.url.searchParams.get('after')
        ? { data: [{ id: 'b' }] }
        : { data: [{ id: 'a' }], paging: { cursors: { after: 'P2' }, next: 'x' } };
    });
    const { dispatch } = await loadTools();
    const res = await dispatch(tool, {});
    assert.deepEqual(JSON.parse(text(res)).map((x) => x.id), ['a', 'b'], tool);
  }
});

// ---------- I2 extractRefs ----------

test('I2 extractRefs: imagem simples, carrossel, vídeo e feed dinâmico', async () => {
  const { extractRefs } = await loadCreatives();

  const simples = extractRefs({ object_story_spec: { link_data: { image_hash: 'h1' } } });
  assert.deepEqual(simples.hashes, [{ id: 'h1', rotulo: 'imagem', fonte: 'link_data' }]);

  const carrossel = extractRefs({
    object_story_spec: {
      link_data: { child_attachments: [{ image_hash: 'a' }, { image_hash: 'b' }, { video_id: '77' }, { image_hash: 'a' }] },
    },
  });
  assert.deepEqual(carrossel.hashes.map((h) => h.rotulo), ['cartao 1', 'cartao 2']);
  assert.deepEqual(carrossel.videos, [{ id: '77', rotulo: 'cartao 3', fonte: 'carrossel' }]);

  const video = extractRefs({ object_story_spec: { video_data: { video_id: '55', image_hash: 'capa' } } });
  assert.deepEqual(video.videos, [{ id: '55', rotulo: 'video', fonte: 'video_data' }]);
  assert.equal(video.hashes.length, 0, 'capa do vídeo não é baixada');

  const feed = extractRefs({ asset_feed_spec: { images: [{ hash: 'x' }], videos: [{ video_id: '9' }] } });
  assert.equal(feed.hashes[0].id, 'x');
  assert.equal(feed.videos[0].id, '9');

  const post = extractRefs({ effective_object_story_id: '1_2' });
  assert.equal(post.postId, '1_2');
});

// ---------- I3 get_ad_creative_assets ----------

const AD_CARROSSEL = {
  id: '11',
  name: 'Carrossel',
  creative: { object_story_spec: { link_data: { child_attachments: [{ image_hash: 'hA' }, { image_hash: 'hB' }] } } },
};
const AD_VIDEO = { id: '12', name: 'Video', creative: { object_story_spec: { video_data: { video_id: '555' } } } };

function respostas(extra = {}) {
  return (c) => {
    if (c.path === '/act_111/ads') return { data: [AD_CARROSSEL, AD_VIDEO] };
    if (c.path === '/act_111/adimages') {
      return {
        data: [
          { hash: 'hA', url: 'https://scontent.fbcdn.net/a.jpg', width: 1080, height: 1080 },
          { hash: 'hB', url: 'https://scontent.fbcdn.net/b.png', width: 1080, height: 1350 },
        ],
      };
    }
    if (c.path === '/555') return { source: 'https://video.fbcdn.net/v.mp4', length: 26.7 };
    return extra[c.path];
  };
}

test('I3 get_ad_creative_assets: carrossel vira um arquivo por cartão e vídeo traz o mp4', async () => {
  setEnv();
  const calls = installFetch(respostas());
  const { dispatch } = await loadTools();
  const res = await dispatch('get_ad_creative_assets', {});
  assert.notEqual(res.isError, true, text(res));
  const lista = JSON.parse(text(res));
  assert.equal(lista[0].arquivos.length, 2);
  assert.equal(lista[0].arquivos[1].url, 'https://scontent.fbcdn.net/b.png');
  assert.equal(lista[1].arquivos[0].tipo, 'video');
  assert.equal(lista[1].arquivos[0].url, 'https://video.fbcdn.net/v.mp4');
  assert.equal(lista[1].arquivos[0].duracao_s, 26.7);
  // padrão: só anúncios ativos, e todas as chamadas são GET
  const ads = calls.find((c) => c.path === '/act_111/ads');
  assert.match(ads.url.searchParams.get('filtering'), /ACTIVE/);
  assert.ok(calls.every((c) => c.method === 'GET'));
});

test('I3 anúncio que reaproveita post: lê as mídias do post (cartão de imagem e vídeo)', async () => {
  setEnv();
  installFetch((c) => {
    if (c.path === '/act_111/ads') return { data: [{ id: '13', name: 'Post', creative: { effective_object_story_id: '1_2' } }] };
    if (c.path === '/1_2') {
      return {
        attachments: {
          data: [
            {
              subattachments: {
                data: [
                  { media_type: 'photo', media: { image: { src: 'https://scontent.fbcdn.net/p1.jpg' } } },
                  { media_type: 'video', target: { id: '808' } },
                ],
              },
            },
          ],
        },
      };
    }
    if (c.path === '/808') return { source: 'https://video.fbcdn.net/p.mp4' };
    return undefined;
  });
  const { dispatch } = await loadTools();
  const lista = JSON.parse(text(await dispatch('get_ad_creative_assets', {})));
  assert.deepEqual(lista[0].arquivos.map((a) => [a.tipo, a.rotulo]), [['imagem', 'cartao 1'], ['video', 'cartao 2']]);
});

test('I3 falha ao ler o post vira aviso, não derruba o resto', async () => {
  setEnv();
  globalThis.fetch = async (input) => {
    const u = new URL(String(input));
    if (u.pathname.endsWith('/act_111/ads')) {
      return new Response(JSON.stringify({ data: [{ id: '14', name: 'Post', creative: { effective_object_story_id: '1_9', thumbnail_url: 'https://scontent.fbcdn.net/t.jpg' } }] }));
    }
    return new Response(JSON.stringify({ error: { message: 'sem permissão', code: 10 } }));
  };
  const { dispatch } = await loadTools();
  const lista = JSON.parse(text(await dispatch('get_ad_creative_assets', {})));
  assert.equal(lista[0].arquivos[0].tipo, 'miniatura');
  assert.ok(lista[0].avisos.some((a) => a.includes('1_9')));
});

test('I3 mais de um alvo e ad_id inválido são erro sem chamada', async () => {
  setEnv();
  const calls = installFetch();
  const { dispatch } = await loadTools();
  assert.equal((await dispatch('get_ad_creative_assets', { ad_id: '1', campaign_id: '2' })).isError, true);
  assert.equal((await dispatch('get_ad_creative_assets', { ad_id: '1/../2' })).isError, true);
  assert.equal(calls.length, 0);
});

test('I3 acima de max_ads pede para filtrar', async () => {
  setEnv();
  installFetch(respostas());
  const { dispatch } = await loadTools();
  const res = await dispatch('get_ad_creative_assets', { max_ads: 1 });
  assert.equal(res.isError, true);
  assert.match(text(res), /max_ads/);
});

// ---------- I4 download_ad_creatives ----------

function comArquivos(base) {
  const jsonFetch = globalThis.fetch;
  globalThis.fetch = async (input, init) => {
    const u = new URL(typeof input === 'string' ? input : (input.url ?? String(input)));
    if (u.hostname.endsWith('fbcdn.net')) {
      assert.equal(init?.headers?.Authorization, undefined, 'token não vai para o CDN');
      const tipo = u.pathname.endsWith('.mp4') ? 'video/mp4' : u.pathname.endsWith('.png') ? 'image/png' : 'image/jpeg';
      return new Response(Buffer.from(`conteudo:${u.pathname}`), { status: 200, headers: { 'content-type': tipo } });
    }
    return jsonFetch(input, init);
  };
  return base;
}

test('I4 download_ad_creatives grava imagens, cartões e vídeo numa pasta por anúncio', async () => {
  setEnv();
  installFetch(respostas());
  comArquivos();
  const pasta = mkdtempSync(join(tmpdir(), 'criativos-'));
  const { dispatch } = await loadTools();
  const res = await dispatch('download_ad_creatives', { output_dir: pasta });
  assert.notEqual(res.isError, true, text(res));
  assert.match(text(res), /3 arquivo\(s\) baixado\(s\), 0 com problema/);
  const carrossel = readdirSync(join(pasta, '11')).sort();
  assert.deepEqual(carrossel, ['01-imagem-cartao-1.jpg', '02-imagem-cartao-2.png']);
  assert.deepEqual(readdirSync(join(pasta, '12')), ['01-video-video.mp4']);
  assert.equal(readFileSync(join(pasta, '12', '01-video-video.mp4'), 'utf8'), 'conteudo:/v.mp4');
  assert.ok(!text(res).includes('https://scontent'), 'endereços assinados não ficam no resultado');
});

test('I4 recusa pasta relativa e endereço fora dos domínios da Meta', async () => {
  setEnv();
  installFetch(respostas());
  comArquivos();
  const { dispatch } = await loadTools();
  assert.equal((await dispatch('download_ad_creatives', { output_dir: 'relativa/pasta' })).isError, true);
  assert.equal((await dispatch('download_ad_creatives', {})).isError, true);

  const { hostPermitido } = await loadCreatives();
  assert.equal(hostPermitido('https://scontent.fbcdn.net/a.jpg'), true);
  assert.equal(hostPermitido('http://scontent.fbcdn.net/a.jpg'), false);
  assert.equal(hostPermitido('https://fbcdn.net.evil.com/a.jpg'), false);
  assert.equal(hostPermitido('https://evil.com/a.jpg'), false);
});

test('I4 falha em um arquivo não impede os demais, e o erro aparece no resultado', async () => {
  setEnv();
  installFetch(respostas());
  const jsonFetch = globalThis.fetch;
  globalThis.fetch = async (input, init) => {
    const u = new URL(typeof input === 'string' ? input : (input.url ?? String(input)));
    if (u.pathname === '/a.jpg') return new Response('nao', { status: 403 });
    if (u.hostname.endsWith('fbcdn.net')) return new Response(Buffer.from('ok'), { status: 200, headers: { 'content-type': 'image/png' } });
    return jsonFetch(input, init);
  };
  const pasta = mkdtempSync(join(tmpdir(), 'criativos-'));
  const { dispatch } = await loadTools();
  const res = await dispatch('download_ad_creatives', { output_dir: pasta });
  assert.match(text(res), /2 arquivo\(s\) baixado\(s\), 1 com problema/);
  assert.match(text(res), /HTTP 403/);
  assert.ok(existsSync(join(pasta, '11', '02-imagem-cartao-2.png')));
});
