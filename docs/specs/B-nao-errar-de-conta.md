# Spec B — Não deixar errar de conta

Objetivo: impossível operar numa conta sem saber qual é, e impossível cair numa conta "de reserva" por engano.

## B1. Configuração validada (`loadConfig`)

- `loadConfig(env)` em `src/config.ts` lê `META_ACCESS_TOKEN`, `META_AD_ACCOUNT_ID` e `META_PAGE_ID` (obrigatórias).
- Faltando qualquer uma: erro **listando todas as que faltam de uma vez**.
- `META_AD_ACCOUNT_ID` deve começar com `act_`.
- Opcionais: `PRODUCT_LABEL` (nome do produto, para mensagens), `DEFAULT_LINK_URL`, `DEFAULT_COUNTRIES` (cada item com 2 letras, senão erro).
- Retorna `{ token, accountId, pageId, productLabel, defaultLinkUrl, defaultCountries }`.

## B2. Partida do servidor sem plano B

- `index.ts` chama `loadConfig()` antes de tudo. Se falhar, escreve o erro no stderr e sai com código 1, sem conectar.
- O servidor **não lê mais `.env`**: a dependência `dotenv` sai do código, do `package.json` e do `package-lock.json`. Toda configuração vem do `env` do `.mcp.json` de cada produto.

## B3. Ferramenta `whoami`

- Sem parâmetros. Faz **uma** chamada de leitura (`GET /{conta}`) e devolve JSON com `product`, `account_id`, `account_name`, `account_status`, `page_id`.
- Nunca escreve nada na Meta.

## B4. Toda escrita diz onde aconteceu

- Os retornos de `create_campaign`, `create_adset`, `update_adset`, `create_ad`, `update_ad`, `toggle_ad`, `delete_ad` e `upload_image` incluem a linha `Conta: <PRODUCT_LABEL> (<act_id>)`.
- Sem `PRODUCT_LABEL`, a linha mostra só o `act_id`.
- `create_campaign` passa a devolver um resumo legível com o ID da campanha.
