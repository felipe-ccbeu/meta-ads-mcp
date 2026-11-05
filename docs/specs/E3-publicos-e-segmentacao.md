# Spec E3 — Interesses, cargos, público quente e exclusões

Por que existe: o time monta a segmentação no Ads Manager (interesses e cargos, públicos personalizados, exclusões). O MCP só sabia país, idade e posicionamento.

Estrutura real vista num conjunto da conta (só leitura): `flexible_spec` é uma **lista de blocos**. Dentro de um bloco, os itens são combinados com **OU** (interesse OU cargo). Blocos diferentes são combinados com **E** (refinar o público).

## E3.1 `search_targeting` (só leitura)

- Parâmetros: `type` (obrigatório: `interest`, `job_title`, `employer`, `behavior`), `query`, `limit` (padrão 10, máximo 50), `locale` (opcional, ex.: `pt_BR`).
- `GET /search`:
  - `interest` → `type=adinterest`; `job_title` → `type=adworkposition`; `employer` → `type=adworkemployer`; todos com `q=<query>`. `query` é obrigatório nesses tipos.
  - `behavior` → `type=adTargetingCategory&class=behaviors`. A Meta devolve a lista toda; se houver `query`, o MCP filtra pelo nome.
- Devolve uma lista com `id`, `name`, `audience_size_lower_bound`, `audience_size_upper_bound`, `path`, `topic`.
- `type` inválido ou `query` faltando: erro, **sem** chamar a Meta.

## E3.2 `list_audiences` (só leitura)

- Sem parâmetros. `GET /{conta}/customaudiences` com `id`, `name`, `subtype`, tamanho aproximado e status de entrega. Inclui públicos semelhantes (lookalike).
- Criar público novo **não** faz parte desta spec: o time continua criando no Ads Manager e o MCP só aplica.

## E3.3 Segmentação no `create_adset` e `update_adset`

Novos parâmetros:

| Parâmetro | Vai para | Formato |
|---|---|---|
| `interests` | `flexible_spec[0].interests` | lista de `{id, name?}` ou IDs |
| `job_titles` | `flexible_spec[0].work_positions` | idem |
| `employers` | `flexible_spec[0].employers` | idem |
| `behaviors` | `flexible_spec[0].behaviors` | idem |
| `flexible_spec` | `flexible_spec` (como veio) | avançado: lista de blocos, para combinações E |
| `custom_audiences` | `custom_audiences` | lista de `{id, name?}` ou IDs |
| `excluded_custom_audiences` | `excluded_custom_audiences` | idem |

- `interests`, `job_titles`, `employers` e `behaviors` juntos formam **um bloco** (OU). Para combinar blocos com E, use `flexible_spec`.
- `flexible_spec` junto com `interests`/`job_titles`/`employers`/`behaviors` é erro.
- IDs precisam ser numéricos; senão erro citando o parâmetro e o item, **sem** chamar a Meta.
- Listas vazias não enviam nada na criação.

## E3.4 `update_adset` passa a MESCLAR a segmentação

Antes, mexer em país, idade ou posicionamento **substituía a segmentação inteira** e apagava o resto (interesses, públicos, dispositivos). Agora:

- Se algum parâmetro de segmentação for informado, o MCP lê a segmentação atual (`GET /{adset}?fields=targeting`), aplica só o que foi pedido e envia o resultado.
- `countries` troca só a lista de países e mantém o resto de `geo_locations`.
- `placement` troca só as chaves de posicionamento (`publisher_platforms` e `*_positions`) e mantém o resto (por exemplo `device_platforms`).
- `age_min` e `age_max` trocam só a idade.
- Os blocos de interesse/cargo/comportamento (ou `flexible_spec`) **substituem** o `flexible_spec` atual por inteiro. Lista vazia remove.
- `custom_audiences` e `excluded_custom_audiences` substituem a lista atual. Lista vazia remove.
- Se a leitura da segmentação atual falhar, **nada é enviado**.
- Sem parâmetro de segmentação, não há leitura extra.
