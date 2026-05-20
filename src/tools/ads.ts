import { metaGet, metaPost, metaPostFieldsWithToken, metaDelete } from '../meta.js';
import type { ToolHandlerFn } from './types.js';
import { ok } from './types.js';

const AD_ACCOUNT = () => {
  const id = process.env.META_AD_ACCOUNT_ID;
  if (!id) throw new Error('META_AD_ACCOUNT_ID not set');
  return id;
};

export const definitions = [
  {
    name: 'list_ads',
    description: 'Lista anúncios da conta com criativos (título, body, imagem).',
    inputSchema: {
      type: 'object',
      properties: {
        status: {
          type: 'string',
          enum: ['ACTIVE', 'PAUSED', 'ALL'],
          description: 'Filtro de status. Padrão: ALL',
        },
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
          description: 'ID da Página do Facebook vinculada à conta. Se omitido usa META_PAGE_ID do .env',
        },
        link_url: {
          type: 'string',
          description: 'URL de destino do anúncio. Padrão: https://app.viva-vr.com',
        },
        ad_name: { type: 'string', description: 'Nome do anúncio. Padrão: gerado a partir do headline' },
      },
      required: ['adset_id', 'headline', 'body'],
    },
  },
  {
    name: 'get_ad',
    description: 'Retorna todos os detalhes de um anúncio específico: nome, status, criativo (headline, body, imagem), adset_id, campaign_id.',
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
      fields: 'id,name,status,adset_id,campaign_id,creative{id,title,body,image_url,call_to_action_type}',
    };

    if (status !== 'ALL') {
      params['filtering'] = JSON.stringify([
        { field: 'effective_status', operator: 'IN', value: [status] },
      ]);
    }

    const data = await metaGet<{ data: unknown[] }>(`/${AD_ACCOUNT()}/ads`, params);
    return ok(JSON.stringify(data.data, null, 2));
  },

  async toggle_ad(args) {
    const { ad_id, action } = args as { ad_id: string; action: 'pause' | 'enable' };
    const newStatus = action === 'pause' ? 'PAUSED' : 'ACTIVE';
    const result = await metaPost(`/${ad_id}`, { status: newStatus });
    return ok(`Anúncio ${ad_id} → ${newStatus}\n${JSON.stringify(result, null, 2)}`);
  },

  async create_ad(args) {
    const {
      adset_id,
      creative_url,
      image_hash,
      headline,
      body,
      page_id,
      link_url = 'https://app.viva-vr.com',
      ad_name,
    } = args as {
      adset_id: string;
      creative_url?: string;
      image_hash?: string;
      headline: string;
      body: string;
      page_id?: string;
      link_url?: string;
      ad_name?: string;
    };

    if (!creative_url && !image_hash) {
      throw new Error('Informe creative_url (URL pública) ou image_hash (upload via upload_image)');
    }

    const pageId = page_id ?? process.env.META_PAGE_ID;
    if (!pageId) {
      throw new Error('page_id obrigatório: passe como parâmetro ou defina META_PAGE_ID no .env');
    }

    const linkData: Record<string, unknown> = {
      message: body,
      name: headline,
      link: link_url,
      call_to_action: { type: 'LEARN_MORE', value: { link: link_url } },
    };

    if (image_hash) {
      linkData['image_hash'] = image_hash;
    } else {
      linkData['image_url'] = creative_url;
    }

    const creative = await metaPostFieldsWithToken<{ id: string }>(`/${AD_ACCOUNT()}/adcreatives`, {
      name: `Creative ${headline}`,
      object_story_spec: JSON.stringify({ page_id: pageId, link_data: linkData }),
    });

    const ad = await metaPostFieldsWithToken<{ id: string }>(`/${AD_ACCOUNT()}/ads`, {
      name: ad_name ?? `Ad ${headline}`,
      adset_id,
      creative: JSON.stringify({ creative_id: creative.id }),
      status: 'PAUSED',
    });

    return ok([
      `✓ Criativo criado: ${creative.id}`,
      `✓ Anúncio criado: ${ad.id} (status: PAUSED)`,
      `  Ative com toggle_ad(${ad.id}, "enable") quando pronto.`,
    ].join('\n'));
  },

  async get_ad(args) {
    const { ad_id } = args as { ad_id: string };
    const data = await metaGet(
      `/${ad_id}`,
      { fields: 'id,name,status,adset_id,campaign_id,creative{id,title,body,image_url,call_to_action_type,object_story_spec}' }
    );
    return ok(JSON.stringify(data, null, 2));
  },

  async update_ad(args) {
    const { ad_id, ad_name, headline, body, image_hash, creative_url, link_url } = args as {
      ad_id: string;
      ad_name?: string;
      headline?: string;
      body?: string;
      image_hash?: string;
      creative_url?: string;
      link_url?: string;
    };

    const current = await metaGet<{
      id: string; name: string;
      creative: {
        id: string; title?: string; body?: string; image_url?: string;
        object_story_spec?: {
          page_id: string;
          link_data: { link: string; image_hash?: string; call_to_action: { type: string; value: { link: string } } };
        };
      };
    }>(`/${ad_id}`, { fields: 'id,name,creative{id,title,body,image_url,object_story_spec}' });

    const pageId = current.creative.object_story_spec?.page_id ?? process.env.META_PAGE_ID;
    if (!pageId) throw new Error('page_id não encontrado no criativo atual nem em META_PAGE_ID');

    const currentLink = current.creative.object_story_spec?.link_data?.link ?? 'https://app.viva-vr.com';
    const currentImageHash = current.creative.object_story_spec?.link_data?.image_hash;

    const linkData: Record<string, unknown> = {
      message: body ?? current.creative.body ?? '',
      name: headline ?? current.creative.title ?? '',
      link: link_url ?? currentLink,
      call_to_action: { type: 'LEARN_MORE', value: { link: link_url ?? currentLink } },
    };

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
    });

    const updateFields: Record<string, string> = {
      creative: JSON.stringify({ creative_id: newCreative.id }),
    };
    if (ad_name) updateFields['name'] = ad_name;

    await metaPostFieldsWithToken(`/${ad_id}`, updateFields);

    return ok([
      `✓ Criativo atualizado: ${newCreative.id}`,
      `✓ Anúncio ${ad_id} atualizado`,
      `  Headline: ${headline ?? '(sem alteração)'}`,
      `  Body: ${body ?? '(sem alteração)'}`,
      `  Status: PAUSED (mantido)`,
    ].join('\n'));
  },

  async delete_ad(args) {
    const { ad_id } = args as { ad_id: string };
    const result = await metaDelete<{ success: boolean }>(`/${ad_id}`);
    return ok(`✓ Anúncio ${ad_id} apagado. success=${result.success}`);
  },
};
