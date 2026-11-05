import { readFileSync } from 'fs';
import { basename } from 'path';
import { metaPostForm } from '../meta.js';
import type { ToolHandlerFn } from './types.js';
import { okIn } from './types.js';

const AD_ACCOUNT = () => {
  const id = process.env.META_AD_ACCOUNT_ID;
  if (!id) throw new Error('META_AD_ACCOUNT_ID not set');
  return id;
};

export const definitions = [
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
];

export const handlers: Record<string, ToolHandlerFn> = {
  async upload_image(args) {
    const { file_path } = args as { file_path: string };

    const fileBuffer = readFileSync(file_path);
    const base64 = fileBuffer.toString('base64');
    const filename = basename(file_path);

    const data = await metaPostForm<{ images: Record<string, { hash: string; url: string }> }>(
      `/${AD_ACCOUNT()}/adimages`,
      { [filename]: base64 }
    );

    const imageData = Object.values(data.images)[0];
    return okIn(JSON.stringify({ hash: imageData.hash, url: imageData.url, filename }, null, 2));
  },
};
