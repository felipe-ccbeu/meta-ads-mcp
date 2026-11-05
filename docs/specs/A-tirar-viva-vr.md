# Spec A — Tirar o contexto da Viva VR do código

Objetivo: o código não pode conhecer nenhum produto. Tudo o que é de produto vem de variáveis de ambiente.

## A1. Link de destino vem da configuração

- Variável: `DEFAULT_LINK_URL` (opcional).
- `create_ad`: usa `link_url` se informado; senão `DEFAULT_LINK_URL`; senão **erro** citando `link_url` e `DEFAULT_LINK_URL`, **sem** chamar a Meta.
- `update_ad`: usa `link_url` se informado; senão o link do criativo atual; senão `DEFAULT_LINK_URL`; senão erro.
- Nenhum endereço de produto escrito no código.

## A2. Sem idade fixa

- `create_adset` só envia `age_min`/`age_max` no targeting se forem informados. Sem eles, vale o padrão da Meta.

## A3. País vem da configuração

- Variável: `DEFAULT_COUNTRIES` (lista ISO-2 separada por vírgula, opcional).
- `create_adset`: `countries` informado vence; senão `DEFAULT_COUNTRIES`; senão `["BR"]`.

## A4. Nomes e restos

- `package.json` e `package-lock.json`: nome `meta-ads-mcp`.
- O servidor se anuncia como `meta-ads-mcp` (constante `SERVER_NAME` em `src/config.ts`).
- Nenhuma menção a Vivr / Viva VR em `src/`, `README.md`, `.env.example`, `package.json`, `package-lock.json`, `.claude/settings.json`.
- O script `upload-to-correct-account.mjs` deixa de existir.

## Fora do escopo deste ciclo

Validação de configuração na partida, `whoami`, travas, CTA/UTM e token no cabeçalho (ciclos B, C e D).
