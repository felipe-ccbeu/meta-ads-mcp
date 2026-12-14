# meta-ads-mcp

Servidor MCP que expõe a Meta Ads API como ferramentas para o Claude: campanhas, conjuntos de anúncios, anúncios (imagem e vídeo), públicos, pixels e imagens, direto pelo chat.

O código **não conhece nenhum produto**. Tudo o que é de um produto (conta, Página, link, país, teto de orçamento) vem de variáveis de ambiente no `.mcp.json` de cada projeto. Para outro produto, registre o mesmo servidor de novo, com a conta dele.

## Requisitos

- Node.js 18+
- Conta Meta Business com acesso à Ads API
- Token com permissão `ads_management` (de preferência de usuário do sistema, que não expira)

## Instalação

```bash
npm install
npm run build
```

## Configuração por produto

O servidor **não lê `.env`**. Toda a configuração vem do bloco `env` do `.mcp.json` do projeto:

```json
{
  "mcpServers": {
    "meu-produto-ads": {
      "command": "node",
      "args": ["C:/caminho/para/meta-ads-mcp/dist/index.js"],
      "env": {
        "META_ACCESS_TOKEN": "...",
        "META_AD_ACCOUNT_ID": "act_123456789",
        "META_PAGE_ID": "123456789",
        "PRODUCT_LABEL": "Meu Produto",
        "DEFAULT_LINK_URL": "https://meuproduto.com/",
        "DEFAULT_COUNTRIES": "BR",
        "MAX_DAILY_BUDGET": "5000"
      }
    }
  }
}
```

Mantenha o `.mcp.json` fora do git, porque ele guarda o token.

| Variável | Obrigatória | Para que serve |
|---|---|---|
| `META_ACCESS_TOKEN` | sim | Token com `ads_management` |
| `META_AD_ACCOUNT_ID` | sim | Conta de anúncios, no formato `act_...` |
| `META_PAGE_ID` | sim | Página do Facebook que publica os anúncios |
| `PRODUCT_LABEL` | não | Nome do produto, mostrado em toda resposta de escrita |
| `DEFAULT_LINK_URL` | não | Destino padrão dos anúncios. Sem ele, `create_ad` exige `link_url` |
| `DEFAULT_COUNTRIES` | não | Países ISO-2 separados por vírgula. Padrão: `BR` |
| `DEFAULT_CTA` | não | Tipo do botão. Padrão: `LEARN_MORE` |
| `DEFAULT_UTM` | não | Rastreio com valores fixos, escrito dentro do link, ex.: `utm_source=meta&utm_medium=paid` |
| `DEFAULT_URL_TAGS` | não | Parâmetros de URL do criativo (campo `url_tags` da Meta). Aceita variáveis, ex.: `utm_source=meta&utm_content={{ad.name}}` |
| `MAX_DAILY_BUDGET` | não | Teto do orçamento diário, **em centavos** (`5000` = R$ 50,00) |
| `MAX_VIDEO_MB` | não | Tamanho máximo de vídeo enviado por arquivo, em MB. Padrão: `500` |

Se faltar `META_ACCESS_TOKEN`, `META_AD_ACCOUNT_ID` ou `META_PAGE_ID`, o servidor não sobe e diz o que falta.

## Como funciona: um programa, uma conta por projeto

- O **programa é um só** (`dist/index.js`, nesta pasta). Todos os produtos usam esse mesmo arquivo.
- **Quem define a conta é o projeto que chama o programa**, pelo `.mcp.json` dele. Cada projeto passa as suas credenciais de um destes jeitos:
  - bloco `env` dentro do `.mcp.json` (exemplo acima); ou
  - `--env-file=<caminho do .env do projeto>` nos `args`, que é o que o CCBEU faz: `node --env-file=D:\ccbeu-ads-claude\.env C:\...\meta-ads-mcp\dist\index.js`.
- O programa **nunca procura um `.env` sozinho**. Qualquer `.env` solto dentro desta pasta `meta-ads-mcp` **não é usado pelo servidor**. Se existir um, é sobra de algum produto e não vale para nenhum outro.
- Depois de `npm run build`, os projetos só enxergam o código novo **quando reiniciam a sessão** (o servidor em execução continua com a versão antiga).

### Como testar sem errar de conta

1. **Teste sempre pelas ferramentas do MCP, dentro do projeto do produto** (ex.: na sessão do `D:\ccbeu-ads-claude`). Assim ele já usa as credenciais certas.
2. **Chame `whoami` primeiro** e confira produto, conta e Página no retorno.
3. **Não rode o código a partir desta pasta** com `node --env-file=.env ...`: esse `.env` pode ser de outro produto. Foi assim que um teste leu anúncios da conta errada (só leitura, nada foi alterado).
4. Teste automático (`npm test`) é seguro: usa `fetch` simulado e não fala com a Meta.
5. Se precisar mesmo rodar um script real, aponte para o `.env` **do produto** (`--env-file=<pasta do produto>\.env`) e confira `whoami` antes de qualquer outra chamada.
6. Dúvida se uma credencial é do produto certo? Compare só o resultado de `whoami`/`get_account_balance` (nome da conta). Nunca cole token ou ID de conta no chat.

## Segurança

- **`whoami`**: mostra produto, conta e Página em que o servidor está operando. Use antes de criar ou alterar algo.
- Toda ação de escrita informa a conta no retorno (`Conta: Produto (act_...)`).
- **`confirm: true`** é obrigatório para: ativar anúncio (`toggle_ad`) ou campanha (`toggle_campaign`), apagar anúncio, conjunto ou campanha (`delete_ad`, `delete_adset`, `delete_campaign`; apagar conjunto ou campanha leva junto tudo o que está dentro) e criar ou ativar campanha ou conjunto já ativos. Campanha, conjunto e anúncio nascem **pausados**.
- **`MAX_DAILY_BUDGET`** bloqueia conjuntos acima do teto.
- O token vai no cabeçalho (`GET`/`DELETE`) ou no corpo (`POST`), nunca na URL.

## Ferramentas

| Área | Ferramenta | Descrição |
|---|---|---|
| Conta | `whoami` | Produto, conta e Página em uso (só leitura) |
| | `list_pixels` | Pixels da conta: ID, nome e último disparo (só leitura) |
| Pixel e sinais | `get_pixel_stats` | Eventos recebidos pelo pixel (por evento, página, origem navegador/servidor etc.), últimos 7 dias (só leitura) |
| | `get_dataset_quality` | Event Match Quality por evento, cobertura, deduplicação e frescor (só leitura; pode exigir permissões do token) |
| | `get_pixel_integration_quality` | Qualidade da integração da Conversions API (só leitura) |
| | `get_pixel_setup_quality` | Feedback da Meta sobre a configuração da CAPI (só leitura; pode exigir acesso especial) |
| | `get_owned_domains` | Domínios do Business Manager, para conferir verificação (só leitura) |
| Públicos | `search_targeting` | Busca IDs de interesses, cargos, empregadores e comportamentos (só leitura) |
| | `list_audiences` | Públicos personalizados da conta, com tamanho aproximado (só leitura) |
| | `create_audience` | Cria público de remarketing: visitantes do site pelo pixel (dias, evento, URL) ou semelhante (lookalike) |
| | `delete_audience` | Apaga um público personalizado (exige `confirm: true`) |
| Campanhas | `create_campaign` | Cria campanha (pausada por padrão) |
| | `get_campaigns` | Lista campanhas |
| | `toggle_campaign` | Pausa ou ativa a campanha inteira (ativar exige `confirm: true`) |
| | `delete_campaign` | Apaga a campanha **e tudo dentro dela**, de forma permanente (exige `confirm: true`) |
| | `get_campaign_insights` | Impressões, cliques, gasto, CTR, CPC e alcance de uma campanha (total) |
| | `get_ad_insights` | Os mesmos números **por anúncio**, filtrando por `campaign_id`, `adset_id` ou `ad_id` |
| | `get_account_balance` | Saldo, limite de gasto e status da conta |
| Conjuntos | `create_adset` | Cria conjunto com orçamento, país, idade, posicionamento, pixel e segmentação |
| | `update_adset` | Altera orçamento, status, meta, pixel e segmentação (mescla com o que já existe) |
| | `get_adsets` | Lista conjuntos |
| | `delete_adset` | Apaga o conjunto **e os anúncios dele**, de forma permanente (exige `confirm: true`) |
| Anúncios | `create_ad` | Cria anúncio pausado, de imagem ou de vídeo |
| | `update_ad` | Altera nome, título, texto, descrição, imagem, link, botão ou `url_tags` (só anúncios de imagem) |
| | `get_ad`, `list_ads` | Consulta anúncios, com `effective_status` e motivo de reprovação |
| | `get_ad_review` | Anúncios reprovados, com problema ou em análise, e o motivo (ou um `ad_id` específico) |
| | `toggle_ad` | Pausa ou ativa (ativar exige `confirm: true`) |
| | `delete_ad` | Apaga de forma permanente (exige `confirm: true`) |
| Mídia | `upload_image` | Envia imagem local e devolve o `image_hash` |
| | `upload_video` | Envia vídeo (`.mp4`/`.mov` local ou `file_url`) e devolve o `video_id` |
| | `get_video_status` | Estado do processamento do vídeo (`processing`, `ready`, `error`) |
| | `get_ad_creative_assets` | Lista os arquivos dos criativos (imagens, vídeos, cada cartão de carrossel) com endereço de download (só leitura) |
| | `download_ad_creatives` | Baixa imagens, vídeos `.mp4` e cartões de carrossel para uma pasta local, uma subpasta por anúncio (só lê da Meta) |

Placements: `feed`, `story`, `reels` ou `all` (Instagram).
Valores de orçamento são em **centavos** (mínimo 1500 = R$ 15,00).

### Criativo (`create_ad` e `update_ad`)

- `headline` (título), `body` (texto principal) e `description` (texto pequeno abaixo do título).
- `call_to_action` define o botão (`LEARN_MORE`, `SIGN_UP`...). Padrão: `DEFAULT_CTA`.
- `url_tags`: parâmetros de URL no campo oficial da Meta, com variáveis como `{{campaign.name}}` e `{{ad.name}}`. Padrão: `DEFAULT_URL_TAGS`. Diferente de `DEFAULT_UTM`, que escreve valores fixos no próprio link.
- `video_id`: transforma o anúncio em vídeo. O vídeo precisa estar `ready`. `image_hash`/`creative_url` viram a miniatura; sem eles vale a miniatura gerada pela Meta.
- `update_ad` **não edita anúncios de vídeo** (recriaria o criativo como imagem): crie um novo com `create_ad`.

### Prazo e orçamento total (`create_adset`, `update_adset`)

- `end_time` (ISO-8601, no futuro) encerra o conjunto na data.
- `lifetime_budget` (centavos) é o orçamento **total** até `end_time`; exige `end_time` e não pode ser usado junto com `daily_budget`. No `create_adset`, informe `daily_budget` **ou** `lifetime_budget`.
- O mínimo (R$15/dia) e o `MAX_DAILY_BUDGET` valem para o equivalente diário (`lifetime_budget` ÷ dias até `end_time`).
- `get_adsets` mostra `start_time`, `end_time`, `lifetime_budget` e `budget_remaining`.

### Baixar criativos (`get_ad_creative_assets`, `download_ad_creatives`)

- Sem filtro, pegam os anúncios **ATIVOS** da conta. Filtros: `ad_id`, `adset_id` ou `campaign_id` (só um), `status` e `max_ads` (padrão 100; acima disso, filtre).
- Imagem: vem da biblioteca de imagens da conta, em tamanho original. Vídeo: o arquivo `.mp4` (campo `source`). Carrossel: um arquivo por cartão. Anúncio que reaproveita um post: lê as mídias do post.
- Vídeo ou post publicado na Página: se o token de anúncios não tiver permissão (`#10`/`#100`), o MCP pede o token da Página (`GET /{META_PAGE_ID}?fields=access_token`, uma vez por rodada, só em memória) e tenta de novo. Para isso o token precisa administrar a Página e ter `pages_read_engagement`.
- Se ainda assim os vídeos falharem, tenta a mesma mídia pelo Instagram (`effective_instagram_media_id`, exige `instagram_basic`). Sem nenhum arquivo, devolve a miniatura em 1080 px (ou a pequena) e um aviso.
- Cada arquivo traz `id` e `fonte` (de onde o ID saiu), para diagnosticar erros.
- `download_ad_creatives` exige `output_dir` (caminho absoluto) e grava em `<output_dir>/<ad_id>/NN-tipo-rotulo.ext`. Só baixa de domínios da Meta (https) e não envia o token ao CDN. Vídeo respeita `MAX_VIDEO_MB`; imagem, 50 MB.
- Os endereços da Meta expiram em horas: baixe logo depois de listar.

### Listagens completas

- `get_campaigns`, `get_adsets`, `list_ads`, `get_ad_review`, `list_audiences`, `list_pixels` e `get_ad_insights` seguem a paginação da Meta (100 por página, até 5000 itens). Antes, paravam nos 25 primeiros.

### Aprovação dos anúncios

- `get_ad`/`list_ads` trazem `effective_status` (`ACTIVE`, `PAUSED`, `PENDING_REVIEW`, `DISAPPROVED`, `WITH_ISSUES`, `ADSET_PAUSED`...) e, quando existir, o motivo em `ad_review_feedback`/`issues_info`.
- `get_ad_review` resume só o que precisa de atenção. `list_ads` aceita o filtro `status` com `PENDING_REVIEW`, `DISAPPROVED` ou `WITH_ISSUES`.

### Pixel e conversão (`create_adset`, `update_adset`)

- `pixel_id` (veja `list_pixels`) e `conversion_event` em MAIÚSCULAS (`PURCHASE`, `LEAD`, `COMPLETE_REGISTRATION`...).
- A meta `OFFSITE_CONVERSIONS` exige `pixel_id` e `conversion_event`.

### Segmentação (`create_adset`, `update_adset`)

- `interests`, `job_titles`, `employers` e `behaviors` (IDs de `search_targeting`) formam **um bloco**: a pessoa entra se bater com qualquer um deles (OU).
- `flexible_spec` (avançado) recebe uma lista de blocos, combinados com E. Não use junto com os quatro acima.
- `custom_audiences` inclui públicos e `excluded_custom_audiences` exclui (IDs de `list_audiences`).
- **`update_adset` mescla**: ele lê a segmentação atual e muda só o que foi pedido. Interesses/cargos/`flexible_spec` e as listas de públicos **substituem** o valor atual; lista vazia (`[]`) remove.
- Públicos novos saem de `create_audience`: `kind=website` (pixel + `retention_days` de 1 a 180, `event` e `url_contains` opcionais) ou `kind=lookalike` (`origin_audience_id`, `country`, `ratio` de 0.01 a 0.10). O retorno traz o ID para usar em `custom_audiences`. Lista de clientes (e-mail/telefone) e engajamento ainda ficam no Ads Manager.

## Fluxos típicos

**Anúncio de imagem**

```
1. whoami                                           → confere o produto e a conta
2. upload_image(file_path)                          → image_hash
3. create_ad(adset_id, headline, body, image_hash)  → criado PAUSADO
4. toggle_ad(ad_id, "enable", confirm: true)        → ativa
```

**Anúncio de vídeo**

```
1. upload_video(file_path)                          → video_id
2. get_video_status(video_id)                       → repita até "ready"
3. create_ad(adset_id, headline, body, video_id)    → criado PAUSADO
```

**Conjunto com público e conversão**

```
1. list_pixels                                      → pixel_id
2. search_targeting(type: "job_title", query: "coordenador")  → IDs
3. list_audiences                                   → IDs de públicos
4. create_adset(..., optimization_goal: "OFFSITE_CONVERSIONS", pixel_id, conversion_event: "LEAD",
                job_titles, custom_audiences, excluded_custom_audiences)
```

## Desenvolvimento

```bash
npm run build   # compila para dist/
npm test        # compila para .test-build/ e roda os testes (sem rede)
```

Os testes usam `node:test` com o `fetch` simulado: nenhum teste fala com a Meta. Cada mudança nasce de um spec em `docs/specs/` (ciclos A a E).

```
src/
  index.ts        # servidor MCP (valida a configuração antes de subir)
  config.ts       # variáveis de ambiente e padrões do produto
  safety.ts       # teto de orçamento e confirmação
  targeting.ts    # segmentação: interesses, cargos, públicos e mesclagem
  meta.ts         # cliente HTTP da Graph API
  tools/          # uma ferramenta por arquivo de área
test/             # testes por ciclo (A–E)
docs/specs/       # specs
```
