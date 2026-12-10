# Spec H — Pixel, qualidade dos sinais e domínio (só leitura)

Por que existe: a auditoria de Meta Ads precisa saber qual pixel cada conjunto usa, que eventos o pixel recebe, quão bem a Meta casa esses eventos com pessoas (Event Match Quality), se há envio pelo servidor (Conversions API) e se o domínio do site está verificado. Antes, nada disso era legível pelo MCP.

Nenhuma ferramenta desta spec escreve na conta. Todas são `GET`.

## H1 `get_adsets` lê mais dois campos

- `promoted_object`: pixel, evento de conversão, Página, etc. do conjunto.
- `attribution_spec`: janela de atribuição (ex.: 7 dias após clique, 1 dia após visualização).

## H2 `get_pixel_stats`

- `GET /{pixel_id}/stats`. Parâmetros: `pixel_id` (obrigatório, só dígitos), `aggregation`, `start_time`, `end_time`, `event`, `event_source`.
- `aggregation` aceita só os valores da lista em `AGGREGATIONS` (padrão da Meta: `event`). Outro valor é erro, sem chamada.
- `event_source` aceita `WEB_ONLY` ou `SERVER_ONLY` (maiúsculas ou minúsculas). Outro valor é erro, sem chamada.
- Os dados cobrem no máximo os últimos 7 dias.

## H3 `get_dataset_quality`

- `GET /dataset_quality` (nó raiz, não é edge do pixel). Envia `dataset_id` = `pixel_id`, `fields` e, se informado, `agent_name`.
- `fields` padrão: `web{event_name,event_match_quality,event_coverage,dedupe_key_feedback,data_freshness}`. Pode ser trocado pelo parâmetro `fields`.
- Exige permissões do token (ver doc da Meta: `ads_read` e `ads_management` ou `business_management`; acesso "Use events dataset" ao pixel). Sem elas, a Meta devolve erro e o MCP o repassa.

## H4 `get_pixel_integration_quality` e `get_pixel_setup_quality`

- `GET /{pixel_id}/integration_quality` (parâmetros opcionais `agent_name`, `time_range`) e `GET /{pixel_id}/setup_quality` (opcional `agent_name`).
- `setup_quality` pode exigir acesso especial da Meta; se falhar, o erro da Meta é repassado.

## H5 `get_owned_domains`

- `GET /{business_id}/owned_domains`. Com `business_id` informado (só dígitos), usa ele.
- Sem `business_id`, lê `GET /{conta}?fields=business` e usa o Business dono da conta. Se a conta não tiver Business visível, é erro pedindo o `business_id`.

## Validação comum

- `pixel_id` e `business_id` precisam ser só dígitos; outro formato é erro antes de qualquer chamada à Meta.
- O token vai no cabeçalho, nunca na URL.
