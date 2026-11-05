# Spec D — Ajustes pequenos

## D1. Botão (CTA) e UTM configuráveis por produto

- `DEFAULT_CTA` (opcional): tipo do botão. Padrão `LEARN_MORE`. Aceita só letras e `_` (vira maiúsculo); outro formato dá erro no `loadConfig`.
- `DEFAULT_UTM` (opcional): parâmetros de rastreio, ex.: `utm_source=meta&utm_medium=paid`. Formato `chave=valor` separado por `&`; outro formato dá erro no `loadConfig`.
- `create_ad` e `update_ad` ganham o parâmetro `call_to_action`.
  - `create_ad`: `call_to_action` informado, senão `DEFAULT_CTA`.
  - `update_ad`: `call_to_action` informado, senão o botão que o anúncio já tem, senão `DEFAULT_CTA`.
- UTM: se `DEFAULT_UTM` existe, é acrescentado ao link final (no `link` e no link do botão). Parâmetro que já está no link **não é sobrescrito**. Sem `DEFAULT_UTM`, o link fica exatamente como veio.

## D2. `update_ad` diz o status real

- Busca o `status` do anúncio junto com o resto e mostra `Status: <valor real>`.
- A frase fixa "PAUSED (mantido)" deixa de existir.

## D3. Token fora do endereço

- `GET` e `DELETE`: token no cabeçalho `Authorization: Bearer <token>`; nada de `access_token` na URL.
- `POST` (JSON, formulário e upload de imagem): token no corpo da requisição; nada na URL.
- Nenhuma URL chamada contém o token.

## D4. Documentação

- `README.md` lista todas as variáveis de ambiente (`META_ACCESS_TOKEN`, `META_AD_ACCOUNT_ID`, `META_PAGE_ID`, `PRODUCT_LABEL`, `DEFAULT_LINK_URL`, `DEFAULT_COUNTRIES`, `DEFAULT_CTA`, `DEFAULT_UTM`, `MAX_DAILY_BUDGET`), a ferramenta `whoami` e o `confirm`, com um exemplo de `.mcp.json`.
- `.env.example` deixa de existir: o servidor não lê `.env`, então o arquivo enganaria.
