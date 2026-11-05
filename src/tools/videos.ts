import { existsSync, readFileSync, statSync } from 'node:fs';
import { basename, extname } from 'node:path';
import { metaGet, metaPostFields, metaPostFile } from '../meta.js';
import { loadConfig } from '../config.js';
import type { ToolHandlerFn } from './types.js';
import { ok, okIn } from './types.js';

const MIMES: Record<string, string> = {
  '.mp4': 'video/mp4',
  '.mov': 'video/quicktime',
};

export const definitions = [
  {
    name: 'upload_video',
    description:
      'Envia um vídeo para a conta de anúncios (arquivo local .mp4/.mov ou endereço público) e devolve o video_id. O vídeo é processado pela Meta: confira com get_video_status antes de usar em create_ad.',
    inputSchema: {
      type: 'object',
      properties: {
        file_path: { type: 'string', description: 'Caminho absoluto do vídeo local (.mp4 ou .mov). Use este OU file_url.' },
        file_url: { type: 'string', description: 'Endereço público (http/https) do vídeo, que a Meta baixa. Use este OU file_path.' },
        title: { type: 'string', description: 'Título do vídeo na biblioteca da conta (opcional).' },
      },
      required: [],
    },
  },
  {
    name: 'get_video_status',
    description: 'Mostra o estado de processamento de um vídeo enviado (processing, ready ou error), com duração e miniatura. Só lê.',
    inputSchema: {
      type: 'object',
      properties: {
        video_id: { type: 'string', description: 'ID do vídeo (retorno de upload_video)' },
      },
      required: ['video_id'],
    },
  },
];

export const handlers: Record<string, ToolHandlerFn> = {
  async upload_video(args) {
    const { file_path, file_url, title } = args as { file_path?: string; file_url?: string; title?: string };

    if ((file_path && file_url) || (!file_path && !file_url)) {
      throw new Error('Informe file_path (arquivo local) OU file_url (endereço público), apenas um dos dois.');
    }
    const cfg = loadConfig();
    const campos: Record<string, string> = title ? { title } : {};
    let result: { id: string };

    if (file_path) {
      const ext = extname(file_path).toLowerCase();
      const mime = MIMES[ext];
      if (!mime) throw new Error(`Formato não suportado (${ext || 'sem extensão'}): use .mp4 ou .mov.`);
      if (!existsSync(file_path)) throw new Error(`Arquivo não encontrado: ${file_path}`);

      const tamanho = statSync(file_path).size;
      if (tamanho > cfg.maxVideoMb * 1024 * 1024) {
        throw new Error(
          `O arquivo tem ${(tamanho / 1048576).toFixed(1)} MB e passa do limite MAX_VIDEO_MB (${cfg.maxVideoMb} MB). ` +
            'Comprima o vídeo ou publique-o num endereço público e use file_url.'
        );
      }
      result = await metaPostFile<{ id: string }>(`/${cfg.accountId}/advideos`, campos, {
        campo: 'source',
        nome: basename(file_path),
        mime,
        dados: readFileSync(file_path),
      });
    } else {
      if (!/^https?:\/\//i.test(file_url!)) throw new Error('file_url deve começar com http:// ou https://.');
      result = await metaPostFields<{ id: string }>(`/${cfg.accountId}/advideos`, { ...campos, file_url: file_url! });
    }

    return okIn(
      `✓ Vídeo enviado: ${result.id}\n  A Meta ainda processa o vídeo: confira com get_video_status(${result.id}) até ficar "ready".`
    );
  },

  async get_video_status(args) {
    const { video_id } = args as { video_id: string };
    if (!/^\d+$/.test(String(video_id ?? ''))) throw new Error(`video_id inválido ("${video_id}"): use o ID numérico de upload_video.`);
    const v = await metaGet<{
      id: string;
      title?: string;
      length?: number;
      picture?: string;
      status?: { video_status?: string };
    }>(`/${video_id}`, { fields: 'id,title,length,picture,status' });

    return ok(
      JSON.stringify(
        {
          id: v.id,
          title: v.title ?? null,
          length: v.length ?? null,
          video_status: v.status?.video_status ?? null,
          thumbnail: v.picture ?? null,
        },
        null,
        2
      )
    );
  },
};
