import { Server } from '@modelcontextprotocol/sdk/server/index.js';
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import {
  CallToolRequestSchema,
  ListToolsRequestSchema,
} from '@modelcontextprotocol/sdk/types.js';
import 'dotenv/config';
import { metaGet } from './meta.js';
import { allDefinitions, dispatch } from './tools/index.js';

const server = new Server(
  { name: 'vivr-meta-ads', version: '1.0.0' },
  { capabilities: { tools: {} } }
);

server.setRequestHandler(ListToolsRequestSchema, async () => ({ tools: allDefinitions }));

server.setRequestHandler(CallToolRequestSchema, async (req) => {
  const { name, arguments: args = {} } = req.params;
  return dispatch(name, args as Record<string, unknown>);
});

const transport = new StdioServerTransport();
await server.connect(transport);

// Valida conta na inicialização
try {
  const accountId = process.env.META_AD_ACCOUNT_ID;
  if (!accountId) throw new Error('META_AD_ACCOUNT_ID não definido');
  const account = await metaGet<{ name: string; account_status: number }>
    (`/${accountId}`, { fields: 'name,account_status' });
  const statusLabel = account.account_status === 1 ? 'ATIVA' : `status=${account.account_status}`;
  process.stderr.write(`[vivr-meta-ads] Conta: "${account.name}" (${accountId}) — ${statusLabel}\n`);
} catch (e) {
  process.stderr.write(`[vivr-meta-ads] AVISO: falha ao verificar conta — ${e instanceof Error ? e.message : e}\n`);
}
