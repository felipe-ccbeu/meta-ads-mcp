# vivr-meta-ads-mcp

Servidor MCP que expõe a Meta Ads API como ferramentas para o Claude. Permite gerenciar campanhas, ad sets, anúncios e imagens diretamente pelo chat.

## Requisitos

- Node.js 18+
- Conta Meta Business com acesso à Ads API
- Token de acesso com permissão `ads_management`

## Configuração

### 1. Instalar dependências

```bash
npm install
```

### 2. Variáveis de ambiente

Copie `.env.example` para `.env` e preencha:

```env
META_ACCESS_TOKEN=     # Token com ads_management
META_AD_ACCOUNT_ID=    # act_XXXXXXXXX
META_PAGE_ID=          # ID da Página do Facebook vinculada
```

Os outros campos (`META_BUSINESS_ID`, `META_APP_ID`, `META_APP_SECRET`) são opcionais para o funcionamento do servidor.

### 3. Build

```bash
npm run build
```

### 4. Registrar no Claude

Adicione ao `claude_desktop_config.json` (ou equivalente do cliente MCP):

```json
{
  "mcpServers": {
    "vivr-meta-ads": {
      "command": "node",
      "args": ["C:/caminho/para/vivr-meta-ads-mcp/dist/index.js"]
    }
  }
}
```

---

## Ferramentas disponíveis

### Campanhas

| Ferramenta | Descrição |
|---|---|
| `get_campaigns` | Lista todas as campanhas com status, objetivo e orçamento |
| `get_campaign_insights` | Métricas de uma campanha: impressões, cliques, gasto, CTR, CPC, alcance |

**Exemplo — insights com período personalizado:**
```
get_campaign_insights(campaign_id: "123", since: "2024-01-01", until: "2024-01-31")
```

**Presets de período:** `last_7d`, `last_14d`, `last_30d`, `last_90d`, `this_month`, `last_month`

---

### Ad Sets

| Ferramenta | Descrição |
|---|---|
| `get_adsets` | Lista ad sets de uma campanha (ou todos da conta) |
| `create_adset` | Cria ad set com targeting, orçamento e placement |

**Placements suportados:** `feed`, `story`, `reels`, `all`

**Exemplo:**
```
create_adset(
  campaign_id: "123",
  name: "Público 22-38 Feed",
  daily_budget: 5000,   ← em centavos (R$50,00 — mínimo R$15,00)
  placement: "feed",
  age_min: 22,
  age_max: 38
)
```

---

### Anúncios

| Ferramenta | Descrição |
|---|---|
| `list_ads` | Lista anúncios com criativos (título, body, imagem) |
| `get_ad` | Detalhes completos de um anúncio específico |
| `create_ad` | Cria anúncio em um ad set (imagem por URL ou hash) |
| `update_ad` | Atualiza headline, body e/ou imagem sem recriar o anúncio |
| `toggle_ad` | Pausa (`pause`) ou ativa (`enable`) um anúncio |
| `delete_ad` | Apaga permanentemente um anúncio |

**Fluxo típico de criação:**
```
1. upload_image(file_path: "/caminho/imagem.jpg")    → retorna image_hash
2. create_ad(adset_id, headline, body, image_hash)    → cria em status PAUSED
3. toggle_ad(ad_id, action: "enable")                 → ativa
```

Também é possível criar direto com URL pública passando `creative_url` em vez de `image_hash`.

---

### Imagens

| Ferramenta | Descrição |
|---|---|
| `upload_image` | Faz upload de imagem local (PNG/JPG) e retorna o `image_hash` |

---

## Desenvolvimento

```bash
npm run dev     # watch mode — recompila ao salvar
npm run build   # build de produção
npm start       # executa dist/index.js
```

### Estrutura do projeto

```
src/
  index.ts          # Inicialização do servidor MCP
  meta.ts           # Cliente HTTP da Meta Graph API
  tools/
    types.ts        # Tipos e helpers compartilhados
    campaigns.ts    # Tools de campanhas
    ads.ts          # Tools de anúncios
    adsets.ts       # Tools de ad sets
    images.ts       # Tool de upload de imagem
    index.ts        # Agrega definições e dispatcher
```
