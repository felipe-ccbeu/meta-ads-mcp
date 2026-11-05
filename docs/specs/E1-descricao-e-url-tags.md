# Spec E1 — Descrição e parâmetros de URL (`url_tags`)

Por que existe: no Ads Manager o time preenche a "Descrição" (texto pequeno abaixo do título) e os "Parâmetros de URL" com variáveis dinâmicas (`{{campaign.name}}`). O MCP não tinha nenhum dos dois.

## E1.1 Descrição

- `create_ad` e `update_ad` ganham o parâmetro `description`, enviado como `link_data.description` do criativo.
- Sem o parâmetro, o campo **não** é enviado.
- `update_ad`: parâmetro informado, senão a descrição que o criativo atual já tem (preservada), senão nada.

## E1.2 Parâmetros de URL (`url_tags`)

- Parâmetro `url_tags` em `create_ad` e `update_ad`; variável de ambiente `DEFAULT_URL_TAGS` (opcional) para o padrão do produto.
- Formato: `chave=valor` separados por `&`. Pode ter variáveis da Meta, como `utm_content={{ad.name}}`. As chaves `{{ }}` **não** são alteradas.
- Enviado como o campo `url_tags` do criativo. Sem valor nenhum, o campo não é enviado.
- `create_ad`: `url_tags` informado, senão `DEFAULT_URL_TAGS`.
- `update_ad`: `url_tags` informado, senão o `url_tags` que o criativo atual já tem, senão `DEFAULT_URL_TAGS`. A busca do anúncio atual passa a pedir o campo `url_tags`.
- Formato inválido: erro citando `url_tags`, **sem** chamar a Meta. `loadConfig` rejeita `DEFAULT_URL_TAGS` inválido citando o nome da variável.

## Diferença para o `DEFAULT_UTM`

`DEFAULT_UTM` escreve valores fixos dentro do link. `url_tags` é o campo oficial da Meta e é o único que aceita variáveis dinâmicas. Os dois podem coexistir.
