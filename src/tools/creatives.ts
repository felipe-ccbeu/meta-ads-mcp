// Criativos dos anúncios: lista os arquivos (imagens, vídeos, cartões de carrossel) e baixa para uma pasta local.
// Só LÊ da Meta (GET). Quem grava é o disco local, na pasta informada em `output_dir`.
import { createWriteStream, existsSync, mkdirSync, statSync, unlinkSync } from 'node:fs';
import { isAbsolute, join, resolve } from 'node:path';
import { Readable } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import { metaGet, metaGetAll } from '../meta.js';
import { loadConfig } from '../config.js';
import { requireNumericId } from '../safety.js';
import type { ToolHandlerFn } from './types.js';
import { ok } from './types.js';

type Obj = Record<string, unknown>;
const obj = (v: unknown): Obj => (v && typeof v === 'object' && !Array.isArray(v) ? (v as Obj) : {});
const arr = (v: unknown): Obj[] => (Array.isArray(v) ? v.map(obj) : []);
const str = (v: unknown): string | undefined => (typeof v === 'string' && v ? v : undefined);

interface Ref {
  id: string;
  rotulo: string;
  /** De onde o ID saiu (ex.: video_data, criativo, post), para o diagnóstico. */
  fonte: string;
}

export interface RefsCriativo {
  /** image_hash: vira a URL em tamanho original via /adimages. */
  hashes: Ref[];
  /** video_id: vira o arquivo .mp4 via campo `source`. */
  videos: Ref[];
  /** Endereço direto de imagem (anúncios que não usam hash). */
  urls: Ref[];
  /** Post que o anúncio reaproveita (quando não há object_story_spec). */
  postId?: string;
  /** Mídia do Instagram por trás do anúncio (reserva quando o vídeo/post da Página não pode ser lido). */
  igMediaId?: string;
  /** ID do criativo (para pedir a miniatura em tamanho maior). */
  creativeId?: string;
}

function junta(lista: Ref[], id: unknown, rotulo: string, fonte: string): void {
  const v = str(id);
  if (v && !lista.some((r) => r.id === v)) lista.push({ id: v, rotulo, fonte });
}

/** Acha, sem rede, tudo o que o criativo referencia: imagens, vídeos e cartões de carrossel. */
export function extractRefs(criativo: unknown): RefsCriativo {
  const c = obj(criativo);
  const r: RefsCriativo = { hashes: [], videos: [], urls: [] };

  const spec = obj(c.object_story_spec);
  const link = obj(spec.link_data);
  junta(r.hashes, link.image_hash, 'imagem', 'link_data');
  junta(r.urls, link.picture, 'imagem', 'link_data');
  arr(link.child_attachments).forEach((cartao, i) => {
    const rotulo = `cartao ${i + 1}`;
    junta(r.hashes, cartao.image_hash, rotulo, 'carrossel');
    junta(r.videos, cartao.video_id, rotulo, 'carrossel');
    junta(r.urls, cartao.picture, rotulo, 'carrossel');
  });
  const foto = obj(spec.photo_data);
  junta(r.hashes, foto.image_hash, 'imagem', 'photo_data');
  junta(r.urls, foto.url, 'imagem', 'photo_data');
  // video_data: baixamos o vídeo; a capa (image_hash/image_url do video_data) é só miniatura e fica de fora.
  junta(r.videos, obj(spec.video_data).video_id, 'video', 'video_data');

  const feed = obj(c.asset_feed_spec);
  arr(feed.images).forEach((im, i) => junta(r.hashes, im.hash, `variacao ${i + 1}`, 'asset_feed_spec'));
  arr(feed.videos).forEach((v, i) => junta(r.videos, v.video_id, `variacao ${i + 1}`, 'asset_feed_spec'));

  junta(r.videos, c.video_id, 'video', 'criativo');
  junta(r.hashes, c.image_hash, 'imagem', 'criativo');
  if (r.hashes.length === 0 && r.urls.length === 0 && r.videos.length === 0) junta(r.urls, c.image_url, 'imagem', 'criativo');

  r.postId = str(c.effective_object_story_id) ?? str(c.object_story_id);
  r.igMediaId = str(c.effective_instagram_media_id) ?? str(c.source_instagram_media_id);
  r.creativeId = str(c.id);
  return r;
}

export interface Arquivo {
  tipo: 'imagem' | 'video' | 'miniatura';
  rotulo: string;
  /** ID na Meta (video_id, image_hash, post ou mídia do Instagram) e de onde ele saiu: ajudam a diagnosticar erros. */
  id?: string;
  fonte?: string;
  url?: string;
  largura?: number;
  altura?: number;
  duracao_s?: number;
  /** Preenchidos só ao baixar. */
  arquivo?: string;
  bytes?: number;
  erro?: string;
}

export interface AnuncioArquivos {
  ad_id: string;
  ad_name: string;
  arquivos: Arquivo[];
  avisos: string[];
}

const CREATIVE_FIELDS =
  'creative{id,image_hash,image_url,thumbnail_url,video_id,object_story_id,effective_object_story_id,' +
  'effective_instagram_media_id,source_instagram_media_id,object_story_spec,asset_feed_spec}';
const AD_FIELDS = `id,name,effective_status,adset_id,campaign_id,${CREATIVE_FIELDS}`;

/** Lado da miniatura pedida quando nada mais pôde ser lido. */
const LADO_MINIATURA = '1080';

function mensagem(e: unknown): string {
  return e instanceof Error ? e.message : String(e);
}

/**
 * Leituras da Meta de uma rodada. Vídeos e posts publicados na Página só saem com o token da própria Página:
 * com o token de anúncios a Meta responde (#10) ou (#100). Então cada leitura tenta primeiro o token de anúncios
 * e, se falhar, pede uma vez o token da Página (GET /{META_PAGE_ID}?fields=access_token) e tenta de novo.
 * O token da Página fica só na memória desta rodada e nunca entra no resultado.
 */
class LeitorMeta {
  private pagina?: Promise<{ token?: string; erro?: string }>;

  private tokenDaPagina(): Promise<{ token?: string; erro?: string }> {
    this.pagina ??= (async () => {
      const pageId = process.env.META_PAGE_ID?.trim() ?? '';
      if (!/^\d+$/.test(pageId)) return { erro: 'META_PAGE_ID ausente ou inválido' };
      try {
        const p = await metaGet<{ access_token?: string }>(`/${pageId}`, { fields: 'access_token' });
        return p.access_token
          ? { token: p.access_token }
          : { erro: 'a Meta não devolveu o token da Página (o token precisa ter acesso à Página e pages_read_engagement)' };
      } catch (e) {
        return { erro: mensagem(e) };
      }
    })();
    return this.pagina;
  }

  /** GET com o token de anúncios; se falhar ou vier sem o que precisamos, repete com o token da Página. */
  async get<T>(path: string, params: Record<string, string>, valido: (r: T) => boolean): Promise<{ dado?: T; erro?: string }> {
    let primeiro: string;
    try {
      const r = await metaGet<T>(path, params);
      if (valido(r)) return { dado: r };
      primeiro = 'resposta sem o arquivo';
    } catch (e) {
      primeiro = mensagem(e);
    }
    const pg = await this.tokenDaPagina();
    if (!pg.token) return { erro: `${primeiro} || token da Página indisponível: ${pg.erro}` };
    try {
      const r = await metaGet<T>(path, params, { token: pg.token });
      if (valido(r)) return { dado: r };
      return { erro: `${primeiro} || com o token da Página: resposta sem o arquivo` };
    } catch (e) {
      return { erro: `${primeiro} || com o token da Página: ${mensagem(e)}` };
    }
  }
}

/** image_hash → endereço original, em lotes, pela biblioteca de imagens da conta. */
async function urlsDasImagens(hashes: string[]): Promise<Map<string, { url: string; largura?: number; altura?: number }>> {
  const cfg = loadConfig();
  const mapa = new Map<string, { url: string; largura?: number; altura?: number }>();
  for (let i = 0; i < hashes.length; i += 50) {
    const lote = hashes.slice(i, i + 50);
    const itens = await metaGetAll<{ hash?: string; url?: string; width?: number; height?: number }>(
      `/${cfg.accountId}/adimages`,
      { hashes: JSON.stringify(lote), fields: 'hash,url,width,height' }
    );
    for (const it of itens) {
      if (it.hash && it.url) mapa.set(it.hash, { url: it.url, largura: it.width, altura: it.height });
    }
  }
  return mapa;
}

/** video_id → arquivo .mp4 (campo `source`), com o token de anúncios e, se preciso, o da Página. */
async function dadosDoVideo(leitor: LeitorMeta, videoId: string): Promise<{ url?: string; duracao_s?: number; erro?: string }> {
  const r = await leitor.get<{ source?: string; length?: number }>(`/${videoId}`, { fields: 'source,length' }, (v) => !!v.source);
  return r.dado ? { url: r.dado.source, duracao_s: r.dado.length } : { erro: `vídeo ${videoId}: ${r.erro}` };
}

/** Anúncio que reaproveita um post: lê as mídias do post (imagens, vídeos e cartões). */
async function refsDoPost(leitor: LeitorMeta, postId: string): Promise<{ refs: RefsCriativo; aviso?: string }> {
  const refs: RefsCriativo = { hashes: [], videos: [], urls: [] };
  const r = await leitor.get<{ attachments?: { data?: Obj[] } }>(
    `/${postId}`,
    { fields: 'attachments{media_type,type,target{id},media{image{src}},subattachments{media_type,type,target{id},media{image{src}}}}' },
    () => true
  );
  if (!r.dado) return { refs, aviso: `não consegui ler o post ${postId} (${r.erro})` };
  const olha = (a: Obj, rotulo: string): void => {
    const tipo = `${str(a.media_type) ?? ''} ${str(a.type) ?? ''}`.toLowerCase();
    if (tipo.includes('video')) junta(refs.videos, obj(a.target).id, rotulo, `post ${postId}`);
    else junta(refs.urls, obj(obj(obj(a.media).image)).src, rotulo, `post ${postId}`);
  };
  for (const a of r.dado.attachments?.data ?? []) {
    const filhos = arr(obj(a.subattachments).data);
    if (filhos.length) filhos.forEach((f, i) => olha(f, `cartao ${i + 1}`));
    else olha(a, 'midia do post');
  }
  return { refs };
}

/** Mídia do Instagram (post, reel ou carrossel) → arquivos. Exige que o token leia a conta do Instagram ligada à Página. */
async function arquivosDoInstagram(leitor: LeitorMeta, igId: string): Promise<{ arquivos: Arquivo[]; erro?: string }> {
  type Midia = { id?: string; media_type?: string; media_url?: string; children?: { data?: Midia[] } };
  const r = await leitor.get<Midia>(
    `/${igId}`,
    { fields: 'id,media_type,media_url,children{id,media_type,media_url}' },
    (m) => !!m.media_url || (m.children?.data ?? []).some((f) => !!f.media_url)
  );
  if (!r.dado) return { arquivos: [], erro: `mídia do Instagram ${igId}: ${r.erro}` };
  const filhos = r.dado.children?.data ?? [];
  const itens = filhos.length ? filhos.map((f, i) => ({ m: f, rotulo: `cartao ${i + 1}` })) : [{ m: r.dado, rotulo: 'instagram' }];
  const arquivos: Arquivo[] = [];
  for (const { m, rotulo } of itens) {
    const tipo = (m.media_type ?? '').toUpperCase() === 'VIDEO' ? 'video' : 'imagem';
    arquivos.push(
      m.media_url
        ? { tipo, rotulo, id: m.id ?? igId, fonte: 'instagram', url: m.media_url }
        : { tipo, rotulo, id: m.id ?? igId, fonte: 'instagram', erro: 'o Instagram não devolveu o arquivo (media_url vazio)' }
    );
  }
  return { arquivos };
}

/** Miniatura do criativo em tamanho maior; se não der, a miniatura pequena que veio com o anúncio. */
async function miniatura(criativo: Obj, creativeId?: string): Promise<string | undefined> {
  if (creativeId && /^\d+$/.test(creativeId)) {
    try {
      const c = await metaGet<{ thumbnail_url?: string }>(`/${creativeId}`, {
        fields: 'thumbnail_url',
        thumbnail_width: LADO_MINIATURA,
        thumbnail_height: LADO_MINIATURA,
      });
      if (c.thumbnail_url) return c.thumbnail_url;
    } catch {
      // segue para a miniatura pequena
    }
  }
  return str(criativo.thumbnail_url);
}

/** Resolve os anúncios em arquivos (com endereço), sem baixar nada. */
export async function resolverArquivos(ads: Obj[]): Promise<AnuncioArquivos[]> {
  const leitor = new LeitorMeta();
  const refsPorAd = new Map<string, { refs: RefsCriativo; avisos: string[] }>();
  for (const ad of ads) {
    const id = String(ad.id);
    const refs = extractRefs(ad.creative);
    const avisos: string[] = [];
    const vazio = refs.hashes.length + refs.videos.length + refs.urls.length === 0;
    if (vazio && refs.postId) {
      const post = await refsDoPost(leitor, refs.postId);
      if (post.aviso) avisos.push(post.aviso);
      refs.hashes.push(...post.refs.hashes);
      refs.videos.push(...post.refs.videos);
      refs.urls.push(...post.refs.urls);
    }
    refsPorAd.set(id, { refs, avisos });
  }

  const todosHashes = [...new Set([...refsPorAd.values()].flatMap((x) => x.refs.hashes.map((h) => h.id)))];
  const imagens = todosHashes.length ? await urlsDasImagens(todosHashes) : new Map();

  const saida: AnuncioArquivos[] = [];
  for (const ad of ads) {
    const id = String(ad.id);
    const { refs, avisos } = refsPorAd.get(id)!;
    const arquivos: Arquivo[] = [];

    for (const h of refs.hashes) {
      const im = imagens.get(h.id);
      arquivos.push(
        im
          ? { tipo: 'imagem', rotulo: h.rotulo, id: h.id, fonte: h.fonte, url: im.url, largura: im.largura, altura: im.altura }
          : { tipo: 'imagem', rotulo: h.rotulo, id: h.id, fonte: h.fonte, erro: `image_hash ${h.id} não está na biblioteca de imagens da conta` }
      );
    }
    for (const u of refs.urls) arquivos.push({ tipo: 'imagem', rotulo: u.rotulo, fonte: u.fonte, url: u.id });
    for (const v of refs.videos) {
      const d = await dadosDoVideo(leitor, v.id);
      arquivos.push({ tipo: 'video', rotulo: v.rotulo, id: v.id, fonte: v.fonte, url: d.url, duracao_s: d.duracao_s, erro: d.erro });
    }

    // Reserva 1: nada saiu, ou todo vídeo falhou → a mesma mídia pelo Instagram.
    const algumOk = arquivos.some((a) => a.url);
    const videoFalhou = arquivos.some((a) => a.tipo === 'video') && !arquivos.some((a) => a.tipo === 'video' && a.url);
    if (refs.igMediaId && (!algumOk || videoFalhou)) {
      const ig = await arquivosDoInstagram(leitor, refs.igMediaId);
      if (ig.erro) avisos.push(`não consegui ler pelo Instagram: ${ig.erro}`);
      if (ig.arquivos.some((a) => a.url)) avisos.push(`mídia obtida pelo Instagram (${refs.igMediaId})`);
      arquivos.push(...ig.arquivos);
    }

    // Reserva 2: ainda sem nenhum arquivo → miniatura (em tamanho maior, se a Meta der).
    if (!arquivos.some((a) => a.url)) {
      const mini = await miniatura(obj(ad.creative), refs.creativeId);
      if (mini) {
        arquivos.push({ tipo: 'miniatura', rotulo: 'miniatura', id: refs.creativeId, fonte: 'criativo', url: mini });
        avisos.push('só a miniatura está disponível para este anúncio');
      } else {
        avisos.push('nenhum arquivo encontrado neste criativo');
      }
    }
    saida.push({ ad_id: id, ad_name: String(ad.name ?? ''), arquivos, avisos });
  }
  return saida;
}

const HOSTS_PERMITIDOS = ['.fbcdn.net', '.facebook.com', '.fbsbx.com', '.cdninstagram.com'];

/** Só baixa de endereços da própria Meta, em https. */
export function hostPermitido(endereco: string): boolean {
  try {
    const u = new URL(endereco);
    return u.protocol === 'https:' && HOSTS_PERMITIDOS.some((h) => u.hostname === h.slice(1) || u.hostname.endsWith(h));
  } catch {
    return false;
  }
}

const EXTENSOES: Record<string, string> = {
  'image/jpeg': 'jpg',
  'image/jpg': 'jpg',
  'image/png': 'png',
  'image/webp': 'webp',
  'image/gif': 'gif',
  'video/mp4': 'mp4',
  'video/quicktime': 'mov',
};

function extensao(contentType: string | null, endereco: string, tipo: Arquivo['tipo']): string {
  const mime = (contentType ?? '').split(';')[0].trim().toLowerCase();
  if (EXTENSOES[mime]) return EXTENSOES[mime];
  const doEndereco = /\.([a-z0-9]{2,4})(?:\?|$)/i.exec(new URL(endereco).pathname + '?')?.[1]?.toLowerCase();
  if (doEndereco && ['jpg', 'jpeg', 'png', 'webp', 'gif', 'mp4', 'mov'].includes(doEndereco)) return doEndereco;
  return tipo === 'video' ? 'mp4' : 'jpg';
}

const slug = (s: string): string => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]+/gi, '-').replace(/^-|-$/g, '').toLowerCase();

/** Baixa um arquivo para `pasta`. O token da Meta NÃO é enviado (os endereços já vêm assinados). */
async function baixar(a: Arquivo, pasta: string, base: string, maxBytes: number): Promise<void> {
  if (!a.url) return;
  if (!hostPermitido(a.url)) {
    a.erro = 'endereço fora dos domínios da Meta: não baixei';
    return;
  }
  try {
    const res = await fetch(a.url);
    if (!res.ok || !res.body) throw new Error(`HTTP ${res.status}`);
    const tamanho = Number(res.headers.get('content-length') ?? 0);
    if (tamanho > maxBytes) throw new Error(`arquivo de ${(tamanho / 1048576).toFixed(1)} MB passa do limite de ${(maxBytes / 1048576).toFixed(0)} MB`);
    const destino = join(pasta, `${base}.${extensao(res.headers.get('content-type'), a.url, a.tipo)}`);
    await pipeline(Readable.fromWeb(res.body as never), createWriteStream(destino));
    const bytes = statSync(destino).size;
    if (bytes > maxBytes) {
      unlinkSync(destino);
      throw new Error(`arquivo passou do limite de ${(maxBytes / 1048576).toFixed(0)} MB`);
    }
    a.arquivo = destino;
    a.bytes = bytes;
  } catch (e) {
    a.erro = `falha ao baixar: ${mensagem(e)}`;
  }
}

async function anunciosAlvo(args: Record<string, unknown>): Promise<Obj[]> {
  const { ad_id, adset_id, campaign_id, status = 'ACTIVE', max_ads = 100 } = args as {
    ad_id?: string;
    adset_id?: string;
    campaign_id?: string;
    status?: string;
    max_ads?: number;
  };
  const alvos = [ad_id, adset_id, campaign_id].filter((v) => v !== undefined);
  if (alvos.length > 1) throw new Error('Informe apenas um entre ad_id, adset_id e campaign_id (ou nenhum, para a conta toda).');

  if (ad_id) return [await metaGet<Obj>(`/${requireNumericId(ad_id, 'ad_id')}`, { fields: AD_FIELDS })];

  const cfg = loadConfig();
  const raiz = adset_id ? requireNumericId(adset_id, 'adset_id') : campaign_id ? requireNumericId(campaign_id, 'campaign_id') : cfg.accountId;
  const params: Record<string, string> = { fields: AD_FIELDS };
  if (status !== 'ALL') params['filtering'] = JSON.stringify([{ field: 'effective_status', operator: 'IN', value: [status] }]);
  const ads = await metaGetAll<Obj>(`/${raiz}/ads`, params);
  if (ads.length > max_ads) {
    throw new Error(
      `${ads.length} anúncios encontrados, mais que max_ads (${max_ads}). Filtre por campaign_id, adset_id ou ad_id, ou aumente max_ads.`
    );
  }
  return ads;
}

const ALVO_PROPS = {
  ad_id: { type: 'string', description: 'ID de um anúncio específico' },
  adset_id: { type: 'string', description: 'ID do conjunto (todos os anúncios dele)' },
  campaign_id: { type: 'string', description: 'ID da campanha (todos os anúncios dela)' },
  status: {
    type: 'string',
    enum: ['ACTIVE', 'PAUSED', 'PENDING_REVIEW', 'IN_PROCESS', 'DISAPPROVED', 'WITH_ISSUES', 'ALL'],
    description: 'Filtro de status quando não há ad_id. Padrão: ACTIVE (anúncios rodando)',
  },
  max_ads: { type: 'number', description: 'Máximo de anúncios por chamada. Padrão: 100' },
};

export const definitions = [
  {
    name: 'get_ad_creative_assets',
    description:
      'Lista os arquivos de criativo dos anúncios (imagens, vídeos e cada cartão de carrossel) com endereço de download, tamanho e duração. Sem ad_id/adset_id/campaign_id, traz os anúncios ATIVOS da conta. Só lê. Os endereços expiram em horas.',
    inputSchema: { type: 'object', properties: { ...ALVO_PROPS }, required: [] },
  },
  {
    name: 'download_ad_creatives',
    description:
      'Baixa para uma pasta local as imagens, os vídeos (.mp4) e os cartões de carrossel dos anúncios (por padrão, os ATIVOS). Cria uma subpasta por anúncio. Só lê da Meta; grava arquivos apenas em output_dir.',
    inputSchema: {
      type: 'object',
      properties: {
        output_dir: { type: 'string', description: 'Caminho absoluto da pasta onde salvar (é criada se não existir).' },
        ...ALVO_PROPS,
      },
      required: ['output_dir'],
    },
  },
];

export const handlers: Record<string, ToolHandlerFn> = {
  async get_ad_creative_assets(args) {
    const ads = await anunciosAlvo(args);
    if (ads.length === 0) return ok('Nenhum anúncio encontrado para esse filtro.');
    return ok(JSON.stringify(await resolverArquivos(ads), null, 2));
  },

  async download_ad_creatives(args) {
    const { output_dir } = args as { output_dir?: string };
    if (!output_dir || !isAbsolute(output_dir)) throw new Error('output_dir deve ser um caminho absoluto, ex.: C:\\criativos.');
    const raiz = resolve(output_dir);

    const ads = await anunciosAlvo(args);
    if (ads.length === 0) return ok('Nenhum anúncio encontrado para esse filtro.');
    const resolvidos = await resolverArquivos(ads);

    const cfg = loadConfig();
    const limiteVideo = cfg.maxVideoMb * 1024 * 1024;
    const limiteImagem = 50 * 1024 * 1024;

    for (const ad of resolvidos) {
      const pasta = join(raiz, ad.ad_id);
      if (ad.arquivos.some((a) => a.url) && !existsSync(pasta)) mkdirSync(pasta, { recursive: true });
      let n = 0;
      for (const a of ad.arquivos) {
        n += 1;
        const base = `${String(n).padStart(2, '0')}-${a.tipo}-${slug(a.rotulo) || 'arquivo'}`;
        await baixar(a, pasta, base, a.tipo === 'video' ? limiteVideo : limiteImagem);
        delete a.url; // endereço assinado não precisa ficar no resultado de um download
      }
    }

    const baixados = resolvidos.flatMap((r) => r.arquivos).filter((a) => a.arquivo).length;
    const falhas = resolvidos.flatMap((r) => r.arquivos).filter((a) => a.erro).length;
    return ok(
      `${baixados} arquivo(s) baixado(s), ${falhas} com problema, em ${raiz}\n` + JSON.stringify(resolvidos, null, 2)
    );
  },
};
