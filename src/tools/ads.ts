import { metaGet, metaPost, metaPostFieldsWithToken, metaDelete } from '../meta.js';
import type { ToolHandlerFn } from './types.js';
import { ok, okIn } from './types.js';
import { resolveLinkUrl, withUtm, defaultCta, parseUrlTags, defaultUrlTags } from '../config.js';
import { requireConfirm } from '../safety.js';

const AD_ACCOUNT = () => {
  const id = process.env.META_AD_ACCOUNT_ID;
  if (!id) throw new Error('META_AD_ACCOUNT_ID not set');
  return id;
};

/**
 * Monta o object_story_spec de um anúncio de vídeo. Só segue se a Meta já terminou de processar o vídeo.
 * A miniatura vem de image_hash, de creative_url ou, na falta, da própria miniatura gerada pela Meta.
 */
async function videoStorySpec(o: {
  videoId: string;
  pageId: string;
  headline: string;
  body: string;
  description?: string;
  link: string;
  cta: string;
  imageHash?: string;
  imageUrl?: string;
}): Promise<Record<string, unknown>> {
  if (!/^\d+$/.test(o.videoId)) throw new Error(`video_id inválido ("${o.videoId}"): use o ID numérico de upload_video.`);

  const video = await metaGet<{ status?: { video_status?: string }; picture?: string }>(`/${o.videoId}`, {
    fields: 'status,picture',
  });
  const estado = video.status?.video_status;
  if (estado !== 'ready') {
    throw new Error(
      `O vídeo ${o.videoId} ainda não está pronto (status: ${estado ?? 'desconhecido'}). Aguarde e confira com get_video_status.`
    );
  }

  const miniatura = o.imageHash
    ? { image_hash: o.imageHash }
    : o.imageUrl
      ? { image_url: o.imageUrl }
      : video.picture
        ? { image_url: video.picture }
        : undefined;
  if (!miniatura) {
    throw new Error('O vídeo não tem miniatura: informe image_hash ou creative_url para usar como miniatura.');
  }

  return {
    page_id: o.pageId,
    video_data: {
      video_id: o.videoId,
      title: o.headline,
      message: o.body,
      ...(o.description ? { link_description: o.description } : {}),
      ...miniatura,
      call_to_action: { type: o.cta, value: { link: o.link } },
    },
  };
}

const REVIEW_FIELDS = 'effective_status,configured_status,ad_review_feedback,issues_info';
const STATUS_REVISAO = ['DISAPPROVED', 'WITH_ISSUES', 'PENDING_REVIEW', 'IN_PROCESS'];

/** Junta todos os textos de motivo de ad_review_feedback (global e por posicionamento), sem depender do formato exato. */
function motivosDaRevisao(feedback: unknown, prefixo = ''): string[] {
  if (typeof feedback === 'string') return [prefixo ? `[${prefixo}] ${feedback}` : feedback];
  if (!feedback || typeof feedback !== 'object') return [];
  const saida: string[] = [];
  for (const [chave, valor] of Object.entries(feedback as Record<string, unknown>)) {
    if (chave === 'global' || chave === 'placement_specific') {
      saida.push(...motivosDaRevisao(valor, prefixo));
    } else if (typeof valor === 'string') {
      saida.push(prefixo ? `[${prefixo}] ${valor}` : valor);
    } else {
      // nível de posicionamento (facebook, instagram...): a chave vira o prefixo
      saida.push(...motivosDaRevisao(valor, prefixo || chave));
    }
  }
  return saida;
}

interface AnuncioRevisao {
  id: string;
  name?: string;
  effective_status?: string;
  ad_review_feedback?: unknown;
  issues_info?: Array<{ level?: string; error_summary?: string; error_message?: string }>;
}

function linhaDeRevisao(a: AnuncioRevisao): string {
  const motivos = motivosDaRevisao(a.ad_review_feedback);
  for (const i of a.issues_info ?? []) {
    const m = [i.error_summary, i.error_message].filter(Boolean).join(': ');
    if (m) motivos.push(m);
  }
  const base = `- ${a.id} | ${a.name ?? '(sem nome)'} | ${a.effective_status ?? 'status desconhecido'}`;
  return motivos.length ? `${base}\n    Motivo(s): ${[...new Set(motivos)].join(' | ')}` : base;
}

export const definitions = [
  {
    name: 'list_ads',
    description:
      'Lista anúncios da conta com criativos (título, body, imagem), status real (effective_status) e, se houver, motivo de reprovação.',
    inputSchema: {
      type: 'object',
      properties: {
        status: {
          type: 'string',
          enum: ['ACTIVE', 'PAUSED', 'PENDING_REVIEW', 'IN_PROCESS', 'DISAPPROVED', 'WITH_ISSUES', 'ALL'],
          description: 'Filtro de status. Padrão: ALL',
        },
      },
      required: [],
    },
  },
  {
    name: 'get_ad_review',
    description:
      'Aprovação dos anúncios na Meta: sem ad_id, lista os anúncios reprovados, com problema ou em análise, com o motivo; com ad_id, mostra o estado e o motivo daquele anúncio.',
    inputSchema: {
      type: 'object',
      properties: {
        ad_id: { type: 'string', description: 'ID de um anúncio (opcional)' },
      },
      required: [],
    },
  },
  {
    name: 'toggle_ad',
    description: 'Pausa ou ativa um anúncio.',
    inputSchema: {
      type: 'object',
      properties: {
        ad_id: { type: 'string', description: 'ID do anúncio' },
        action: {
          type: 'string',
          enum: ['pause', 'enable'],
          description: 'pause → PAUSED | enable → ACTIVE',
        },
      },
      required: ['ad_id', 'action'],
    },
  },
  {
    name: 'create_ad',
    description:
      'Cria um novo anúncio dentro de um ad set. Aceita creative_url (URL pública) ou image_hash (hash de imagem já enviada via upload_image).',
    inputSchema: {
      type: 'object',
      properties: {
        adset_id: { type: 'string', description: 'ID do Ad Set onde o anúncio será criado' },
        creative_url: { type: 'string', description: 'URL pública da imagem do criativo (alternativa ao image_hash)' },
        image_hash: { type: 'string', description: 'Hash de imagem já enviada via upload_image (alternativa ao creative_url)' },
        headline: { type: 'string', description: 'Título do anúncio (até 40 chars)' },
        body: { type: 'string', description: 'Texto principal do anúncio (até 125 chars)' },
        page_id: {
          type: 'string',
          description: 'ID da Página do Facebook vinculada à conta. Se omitido usa META_PAGE_ID da configuração do servidor.',
        },
        link_url: {
          type: 'string',
          description: 'URL de destino do anúncio. Se omitida, usa DEFAULT_LINK_URL da configuração do produto (sem ela, dá erro).',
        },
        ad_name: { type: 'string', description: 'Nome do anúncio. Padrão: gerado a partir do headline' },
        call_to_action: {
          type: 'string',
          description: 'Tipo do botão (ex.: LEARN_MORE, SIGN_UP, SHOP_NOW). Padrão: DEFAULT_CTA da configuração do produto.',
        },
        description: {
          type: 'string',
          description: 'Descrição: texto pequeno abaixo do título. Se omitida, o campo não é enviado.',
        },
        url_tags: {
          type: 'string',
          description:
            'Parâmetros de URL (chave=valor separados por &), aceitam variáveis da Meta, ex.: utm_source=meta&utm_content={{ad.name}}. Padrão: DEFAULT_URL_TAGS do produto.',
        },
        video_id: {
          type: 'string',
          description:
            'ID de um vídeo enviado com upload_video (precisa estar "ready"). Com ele o anúncio é de vídeo e image_hash/creative_url viram a miniatura (opcionais).',
        },
      },
      required: ['adset_id', 'headline', 'body'],
    },
  },
  {
    name: 'get_ad',
    description: 'Retorna todos os detalhes de um anúncio específico: nome, status, status real e motivo de reprovação (effective_status, ad_review_feedback, issues_info), criativo (headline, body, imagem), adset_id, campaign_id.',
    inputSchema: {
      type: 'object',
      properties: {
        ad_id: { type: 'string', description: 'ID do anúncio' },
      },
      required: ['ad_id'],
    },
  },
  {
    name: 'update_ad',
    description: 'Atualiza campos de um anúncio existente. Pode alterar nome, headline, body e/ou imagem (via image_hash ou creative_url). Campos não informados permanecem inalterados.',
    inputSchema: {
      type: 'object',
      properties: {
        ad_id: { type: 'string', description: 'ID do anúncio a editar' },
        ad_name: { type: 'string', description: 'Novo nome do anúncio' },
        headline: { type: 'string', description: 'Novo título do criativo (até 40 chars)' },
        body: { type: 'string', description: 'Novo texto principal (até 125 chars)' },
        image_hash: { type: 'string', description: 'Hash de nova imagem (via upload_image)' },
        creative_url: { type: 'string', description: 'URL pública de nova imagem' },
        link_url: { type: 'string', description: 'Nova URL de destino' },
        call_to_action: {
          type: 'string',
          description: 'Novo tipo de botão (ex.: LEARN_MORE, SIGN_UP). Se omitido, mantém o botão atual do anúncio.',
        },
        description: {
          type: 'string',
          description: 'Nova descrição (texto pequeno abaixo do título). Se omitida, mantém a atual.',
        },
        url_tags: {
          type: 'string',
          description:
            'Novos parâmetros de URL (chave=valor separados por &, aceitam {{ad.name}} etc.). Se omitido, mantém os atuais ou usa DEFAULT_URL_TAGS.',
        },
      },
      required: ['ad_id'],
    },
  },
  {
    name: 'delete_ad',
    description: 'Apaga permanentemente um anúncio. Ação irreversível.',
    inputSchema: {
      type: 'object',
      properties: {
        ad_id: { type: 'string', description: 'ID do anúncio a apagar' },
      },
      required: ['ad_id'],
    },
  },
];

export const handlers: Record<string, ToolHandlerFn> = {
  async list_ads(args) {
    const { status = 'ALL' } = args as { status?: string };

    const params: Record<string, string> = {
      fields: `id,name,status,${REVIEW_FIELDS},adset_id,campaign_id,creative{id,title,body,image_url,call_to_action_type}`,
    };

    if (status !== 'ALL') {
      params['filtering'] = JSON.stringify([
        { field: 'effective_status', operator: 'IN', value: [status] },
      ]);
    }

    const data = await metaGet<{ data: unknown[] }>(`/${AD_ACCOUNT()}/ads`, params);
    return ok(JSON.stringify(data.data, null, 2));
  },

  async get_ad_review(args) {
    const { ad_id } = args as { ad_id?: string };

    if (ad_id) {
      const ad = await metaGet<AnuncioRevisao>(`/${ad_id}`, { fields: `id,name,${REVIEW_FIELDS}` });
      return ok(linhaDeRevisao(ad));
    }

    const data = await metaGet<{ data: AnuncioRevisao[] }>(`/${AD_ACCOUNT()}/ads`, {
      fields: `id,name,${REVIEW_FIELDS}`,
      filtering: JSON.stringify([{ field: 'effective_status', operator: 'IN', value: STATUS_REVISAO }]),
    });
    if (!data.data || data.data.length === 0) return ok('Nenhum anúncio reprovado, com problema ou em análise.');
    return ok(data.data.map(linhaDeRevisao).join('\n'));
  },

  async toggle_ad(args) {
    const { ad_id, action } = args as { ad_id: string; action: 'pause' | 'enable' };
    if (action === 'enable') requireConfirm(args, 'ativar anúncio');
    const newStatus = action === 'pause' ? 'PAUSED' : 'ACTIVE';
    await metaPost(`/${ad_id}`, { status: newStatus });
    return okIn(`Anúncio ${ad_id} → ${newStatus}`);
  },

  async create_ad(args) {
    const {
      adset_id,
      creative_url,
      image_hash,
      headline,
      body,
      page_id,
      link_url,
      ad_name,
      call_to_action,
      description,
      url_tags,
      video_id,
    } = args as {
      adset_id: string;
      creative_url?: string;
      image_hash?: string;
      headline: string;
      body: string;
      page_id?: string;
      link_url?: string;
      ad_name?: string;
      call_to_action?: string;
      description?: string;
      url_tags?: string;
      video_id?: string;
    };

    if (!video_id && !creative_url && !image_hash) {
      throw new Error(
        'Informe image_hash/creative_url (anúncio de imagem, via upload_image) ou video_id (anúncio de vídeo, via upload_video)'
      );
    }

    const pageId = page_id ?? process.env.META_PAGE_ID;
    if (!pageId) {
      throw new Error('page_id obrigatório: passe como parâmetro ou configure META_PAGE_ID no .mcp.json do produto');
    }

    const link = withUtm(resolveLinkUrl(link_url));
    const cta = call_to_action ?? defaultCta();
    const tags = parseUrlTags(url_tags, 'url_tags') ?? defaultUrlTags();

    const linkData: Record<string, unknown> = {
      message: body,
      name: headline,
      link,
      call_to_action: { type: cta, value: { link } },
    };
    if (description) linkData['description'] = description;

    if (image_hash) {
      linkData['image_hash'] = image_hash;
    } else if (creative_url) {
      linkData['image_url'] = creative_url;
    }

    const storySpec = video_id
      ? await videoStorySpec({
          videoId: video_id,
          pageId,
          headline,
          body,
          description,
          link,
          cta,
          imageHash: image_hash,
          imageUrl: creative_url,
        })
      : { page_id: pageId, link_data: linkData };

    const creative = await metaPostFieldsWithToken<{ id: string }>(`/${AD_ACCOUNT()}/adcreatives`, {
      name: `Creative ${headline}`,
      object_story_spec: JSON.stringify(storySpec),
      ...(tags ? { url_tags: tags } : {}),
    });

    const ad = await metaPostFieldsWithToken<{ id: string }>(`/${AD_ACCOUNT()}/ads`, {
      name: ad_name ?? `Ad ${headline}`,
      adset_id,
      creative: JSON.stringify({ creative_id: creative.id }),
      status: 'PAUSED',
    });

    return okIn([
      `✓ Criativo criado: ${creative.id}`,
      `✓ Anúncio criado: ${ad.id} (status: PAUSED)`,
      `  Ative com toggle_ad(${ad.id}, "enable") quando pronto.`,
    ].join('\n'));
  },

  async get_ad(args) {
    const { ad_id } = args as { ad_id: string };
    const data = await metaGet(
      `/${ad_id}`,
      { fields: `id,name,status,${REVIEW_FIELDS},adset_id,campaign_id,creative{id,title,body,image_url,call_to_action_type,object_story_spec}` }
    );
    return ok(JSON.stringify(data, null, 2));
  },

  async update_ad(args) {
    const { ad_id, ad_name, headline, body, image_hash, creative_url, link_url, call_to_action, description, url_tags } = args as {
      ad_id: string;
      ad_name?: string;
      headline?: string;
      body?: string;
      image_hash?: string;
      creative_url?: string;
      link_url?: string;
      call_to_action?: string;
      description?: string;
      url_tags?: string;
    };

    const current = await metaGet<{
      id: string; name: string; status?: string;
      creative: {
        id: string; title?: string; body?: string; image_url?: string; url_tags?: string;
        object_story_spec?: {
          page_id: string;
          video_data?: unknown;
          link_data: { link: string; image_hash?: string; description?: string; call_to_action: { type: string; value: { link: string } } };
        };
      };
    }>(`/${ad_id}`, { fields: 'id,name,status,creative{id,title,body,image_url,url_tags,object_story_spec}' });

    if (current.creative.object_story_spec?.video_data) {
      throw new Error(
        'update_ad ainda não suporta anúncios de vídeo: ele recriaria o criativo como anúncio de imagem. Crie um novo anúncio com create_ad e video_id.'
      );
    }

    const pageId = current.creative.object_story_spec?.page_id ?? process.env.META_PAGE_ID;
    if (!pageId) throw new Error('page_id não encontrado no criativo atual nem em META_PAGE_ID');

    const finalLink = withUtm(resolveLinkUrl(link_url, current.creative.object_story_spec?.link_data?.link));
    const finalCta =
      call_to_action ?? current.creative.object_story_spec?.link_data?.call_to_action?.type ?? defaultCta();
    const finalDescription = description ?? current.creative.object_story_spec?.link_data?.description;
    const finalTags = parseUrlTags(url_tags, 'url_tags') ?? parseUrlTags(current.creative.url_tags) ?? defaultUrlTags();
    const currentImageHash = current.creative.object_story_spec?.link_data?.image_hash;

    const linkData: Record<string, unknown> = {
      message: body ?? current.creative.body ?? '',
      name: headline ?? current.creative.title ?? '',
      link: finalLink,
      call_to_action: { type: finalCta, value: { link: finalLink } },
    };
    if (finalDescription) linkData['description'] = finalDescription;

    if (image_hash) {
      linkData['image_hash'] = image_hash;
    } else if (creative_url) {
      linkData['image_url'] = creative_url;
    } else if (currentImageHash) {
      linkData['image_hash'] = currentImageHash;
    }

    const newCreative = await metaPostFieldsWithToken<{ id: string }>(`/${AD_ACCOUNT()}/adcreatives`, {
      name: `Creative ${headline ?? current.creative.title}`,
      object_story_spec: JSON.stringify({ page_id: pageId, link_data: linkData }),
      ...(finalTags ? { url_tags: finalTags } : {}),
    });

    const updateFields: Record<string, string> = {
      creative: JSON.stringify({ creative_id: newCreative.id }),
    };
    if (ad_name) updateFields['name'] = ad_name;

    await metaPostFieldsWithToken(`/${ad_id}`, updateFields);

    return okIn([
      `✓ Criativo atualizado: ${newCreative.id}`,
      `✓ Anúncio ${ad_id} atualizado`,
      `  Headline: ${headline ?? '(sem alteração)'}`,
      `  Body: ${body ?? '(sem alteração)'}`,
      `  Status: ${current.status ?? '(não informado pela Meta)'}`,
    ].join('\n'));
  },

  async delete_ad(args) {
    const { ad_id } = args as { ad_id: string };
    requireConfirm(args, 'apagar anúncio (irreversível)');
    const result = await metaDelete<{ success: boolean }>(`/${ad_id}`);
    return okIn(`✓ Anúncio ${ad_id} apagado. success=${result.success}`);
  },
};
