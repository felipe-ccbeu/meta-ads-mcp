import { Server } from '@modelcontextprotocol/sdk/server/index.js';
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import {
  CallToolRequestSchema,
  ListToolsRequestSchema,
} from '@modelcontextprotocol/sdk/types.js';
import { metaGet } from './meta.js';
import { SERVER_NAME, loadConfig, type Config } from './config.js';
import { allDefinitions, dispatch } from './tools/index.js';

// A configuração vem só do "env" do .mcp.json de cada produto. Sem ela completa, o servidor nem sobe.
let cfg: Config;
try {
  cfg = loadConfig();
} catch (e) {
  process.stderr.write(`[${SERVER_NAME}] ERRO de configuração: ${e instanceof Error ? e.message : e}\n`);
  process.exit(1);
}

const server = new Server(
  { name: SERVER_NAME, version: '1.0.0' },
  { capabilities: { tools: {} } }
);

server.setRequestHandler(ListToolsRequestSchema, async () => ({ tools: allDefinitions }));

server.setRequestHandler(CallToolRequestSchema, async (req) => {
  const { name, arguments: args = {} } = req.params;
  return dispatch(name, args as Record<string, unknown>);
});

const transport = new StdioServerTransport();
await server.connect(transport);

// Confere a conta na inicialização e deixa registrado em qual produto o servidor está.
const produto = cfg.productLabel ? ` [${cfg.productLabel}]` : '';
try {
  const account = await metaGet<{ name: string; account_status: number }>
    (`/${cfg.accountId}`, { fields: 'name,account_status' });
  const statusLabel = account.account_status === 1 ? 'ATIVA' : `status=${account.account_status}`;
  process.stderr.write(`[${SERVER_NAME}]${produto} Conta: "${account.name}" (${cfg.accountId}) — ${statusLabel}\n`);
} catch (e) {
  process.stderr.write(`[${SERVER_NAME}]${produto} AVISO: falha ao verificar conta — ${e instanceof Error ? e.message : e}\n`);
}
