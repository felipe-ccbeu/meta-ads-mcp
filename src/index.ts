import { Server } from '@modelcontextprotocol/sdk/server/index.js';
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import {
  CallToolRequestSchema,
  ListToolsRequestSchema,
} from '@modelcontextprotocol/sdk/types.js';
import 'dotenv/config';
import { readFileSync } from 'fs';
import { basename } from 'path';
import { metaGet, metaPost, metaPostFields, metaPostFieldsWithToken, metaPostForm } from './meta.js';

const AD_ACCOUNT = () => {
  const id = process.env.META_AD_ACCOUNT_ID;
  if (!id) throw new Error('META_AD_ACCOUNT_ID not set');
  return id;
};

const server = new Server(
  { name: 'vivr-meta-ads', version: '1.0.0' },
  { capabilities: { tools: {} } }
);

// ─── Tool definitions ────────────────────────────────────────────────────────

server.setRequestHandler(ListToolsRequestSchema, async () => ({
  tools: [
    {
      name: 'get_campaigns',
      description: 'Lista todas as campanhas da conta de Ads com status e objetivo.',
      inputSchema: { type: 'object', properties: {}, required: [] },
    },
    {
      name: 'get_campaign_insights',
      description:
        'Retorna métricas de performance (impressões, cliques, gasto, CTR, CPC, alcance) de uma campanha.',
      inputSchema: {
        type: 'object',
        properties: {
          campaign_id: { type: 'string', description: 'ID da campanha' },
          date_range: {
            type: 'string',
            description:
              'Preset do período: last_7d | last_14d | last_30d | last_90d | this_month | last_month. Padrão: last_30d',
          },
          since: { type: 'string', description: 'Data início YYYY-MM-DD (ignora date_range)' },
          until: { type: 'string', description: 'Data fim YYYY-MM-DD (ignora date_range)' },
        },
        required: ['campaign_id'],
      },
    },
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
            description:
              'ID da Página do Facebook vinculada à conta. Se omitido usa META_PAGE_ID do .env',
          },
          link_url: {
            type: 'string',
            description: 'URL de destino do anúncio. Padrão: https://vivronline24.com',
          },
          ad_name: { type: 'string', description: 'Nome do anúncio. Padrão: gerado a partir do headline' },
        },
        required: ['adset_id', 'headline', 'body'],
      },
    },
    {
      name: 'upload_image',
      description:
        'Faz upload de uma imagem local para a conta de Ads da Meta. Retorna o image_hash para usar em create_ad.',
      inputSchema: {
        type: 'object',
        properties: {
          file_path: {
            type: 'string',
            description: 'Caminho absoluto do arquivo de imagem (PNG, JPG)',
          },
        },
        required: ['file_path'],
      },
    },
    {
      name: 'create_adset',
      description:
        'Cria um Ad Set dentro de uma campanha existente com targeting, orçamento e schedule.',
      inputSchema: {
        type: 'object',
        properties: {
          campaign_id: { type: 'string', description: 'ID da campanha onde o Ad Set será criado' },
          name: { type: 'string', description: 'Nome do Ad Set' },
          daily_budget: {
            type: 'number',
            description: 'Orçamento diário em centavos da moeda da conta (ex: 5000 = R$50,00)',
          },
          billing_event: {
            type: 'string',
            enum: ['IMPRESSIONS', 'LINK_CLICKS', 'APP_INSTALLS'],
            description: 'Evento de cobrança. Padrão: LINK_CLICKS',
          },
          optimization_goal: {
            type: 'string',
            enum: ['LINK_CLICKS', 'LANDING_PAGE_VIEWS', 'REACH', 'IMPRESSIONS', 'APP_INSTALLS'],
            description: 'Meta de otimização. Padrão: LINK_CLICKS',
          },
          countries: {
            type: 'array',
            items: { type: 'string' },
            description: 'Códigos de país ISO-2 para targeting. Padrão: ["BR"]',
          },
          age_min: { type: 'number', description: 'Idade mínima. Padrão: 18' },
          age_max: { type: 'number', description: 'Idade máxima. Padrão: 45' },
          start_time: {
            type: 'string',
            description: 'Data/hora de início ISO-8601. Padrão: agora',
          },
          status: {
            type: 'string',
            enum: ['ACTIVE', 'PAUSED'],
            description: 'Status inicial do Ad Set. Padrão: PAUSED',
          },
        },
        required: ['campaign_id', 'name', 'daily_budget'],
      },
    },
  ],
}));

// ─── Tool handlers ────────────────────────────────────────────────────────────

server.setRequestHandler(CallToolRequestSchema, async (req) => {
  const { name, arguments: args = {} } = req.params;

  try {
    switch (name) {
      // 1. Listar campanhas
      case 'get_campaigns': {
        const data = await metaGet<{ data: unknown[] }>(
          `/${AD_ACCOUNT()}/campaigns`,
          { fields: 'id,name,status,objective,created_time,daily_budget,lifetime_budget' }
        );
        return { content: [{ type: 'text', text: JSON.stringify(data.data, null, 2) }] };
      }

      // 2. Insights por campanha
      case 'get_campaign_insights': {
        const { campaign_id, date_range, since, until } = args as {
          campaign_id: string;
          date_range?: string;
          since?: string;
          until?: string;
        };

        const params: Record<string, string> = {
          fields: 'impressions,clicks,spend,ctr,cpc,reach,actions,cost_per_action_type',
        };

        if (since && until) {
          params['time_range'] = JSON.stringify({ since, until });
        } else {
          params['date_preset'] = date_range ?? 'last_30d';
        }

        const data = await metaGet(`/${campaign_id}/insights`, params);
        return { content: [{ type: 'text', text: JSON.stringify(data, null, 2) }] };
      }

      // 3. Listar anúncios
      case 'list_ads': {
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
        return { content: [{ type: 'text', text: JSON.stringify(data.data, null, 2) }] };
      }

      // 4. Pausar/ativar anúncio
      case 'toggle_ad': {
        const { ad_id, action } = args as { ad_id: string; action: 'pause' | 'enable' };
        const newStatus = action === 'pause' ? 'PAUSED' : 'ACTIVE';
        const result = await metaPost(`/${ad_id}`, { status: newStatus });
        return {
          content: [
            {
              type: 'text',
              text: `Anúncio ${ad_id} → ${newStatus}\n${JSON.stringify(result, null, 2)}`,
            },
          ],
        };
      }

      // 5. Criar anúncio
      case 'create_ad': {
        const {
          adset_id,
          creative_url,
          image_hash,
          headline,
          body,
          page_id,
          link_url = 'https://vivronline24.com',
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
          throw new Error(
            'page_id obrigatório: passe como parâmetro ou defina META_PAGE_ID no .env'
          );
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

        // Etapa 1: criar criativo (token no body — obrigatório para adcreatives)
        const objectStorySpec = JSON.stringify({
          page_id: pageId,
          link_data: linkData,
        });

        const creative = await metaPostFieldsWithToken<{ id: string }>(`/${AD_ACCOUNT()}/adcreatives`, {
          name: `Creative ${headline}`,
          object_story_spec: objectStorySpec,
        });

        // Etapa 2: criar anúncio (token no body)
        const ad = await metaPostFieldsWithToken<{ id: string }>(`/${AD_ACCOUNT()}/ads`, {
          name: ad_name ?? `Ad ${headline}`,
          adset_id,
          creative: JSON.stringify({ creative_id: creative.id }),
          status: 'PAUSED',
        });

        return {
          content: [
            {
              type: 'text',
              text: [
                `✓ Criativo criado: ${creative.id}`,
                `✓ Anúncio criado: ${ad.id} (status: PAUSED)`,
                `  Ative com toggle_ad(${ad.id}, "enable") quando pronto.`,
              ].join('\n'),
            },
          ],
        };
      }

      // 6. Upload de imagem local
      case 'upload_image': {
        const { file_path } = args as { file_path: string };

        const fileBuffer = readFileSync(file_path);
        const base64 = fileBuffer.toString('base64');
        const filename = basename(file_path);

        const data = await metaPostForm<{ images: Record<string, { hash: string; url: string }> }>(
          `/${AD_ACCOUNT()}/adimages`,
          { [filename]: base64 }
        );

        const imageData = Object.values(data.images)[0];
        return {
          content: [
            {
              type: 'text',
              text: JSON.stringify({ hash: imageData.hash, url: imageData.url, filename }, null, 2),
            },
          ],
        };
      }

      // 7. Criar Ad Set
      case 'create_adset': {
        const {
          campaign_id,
          name,
          daily_budget,
          billing_event = 'LINK_CLICKS',
          optimization_goal = 'LINK_CLICKS',
          countries = ['BR'],
          age_min = 18,
          age_max = 45,
          start_time,
          status = 'PAUSED',
        } = args as {
          campaign_id: string;
          name: string;
          daily_budget: number;
          billing_event?: string;
          optimization_goal?: string;
          countries?: string[];
          age_min?: number;
          age_max?: number;
          start_time?: string;
          status?: string;
        };

        const fields: Record<string, string> = {
          name,
          campaign_id,
          daily_budget: String(daily_budget),
          billing_event,
          optimization_goal,
          destination_type: 'WEBSITE',
          bid_strategy: 'LOWEST_COST_WITHOUT_CAP',
          targeting: JSON.stringify({
            geo_locations: { countries },
            age_min,
            age_max,
            targeting_automation: { advantage_audience: 0 },
          }),
          status,
        };

        if (start_time) fields['start_time'] = start_time;

        const adset = await metaPostFields<{ id: string }>(`/${AD_ACCOUNT()}/adsets`, fields);

        return {
          content: [
            {
              type: 'text',
              text: `✓ Ad Set criado: ${adset.id}\n  Nome: ${name}\n  Status: ${status}\n  Orçamento diário: R$${(daily_budget / 100).toFixed(2)}`,
            },
          ],
        };
      }

      default:
        throw new Error(`Tool desconhecida: ${name}`);
    }
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    return { content: [{ type: 'text', text: `Erro: ${msg}` }], isError: true };
  }
});

// ─── Start ────────────────────────────────────────────────────────────────────

const transport = new StdioServerTransport();
await server.connect(transport);
