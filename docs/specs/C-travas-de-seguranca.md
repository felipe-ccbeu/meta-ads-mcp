# Spec C — Travas de segurança no próprio servidor

Objetivo: a proteção deixa de existir só como texto numa skill e passa a ser regra do servidor.

## C1. Teto de orçamento diário

- Variável: `MAX_DAILY_BUDGET` (opcional), em **centavos**, igual ao parâmetro `daily_budget` das ferramentas (ex.: `5000` = R$ 50,00).
- `loadConfig`: valor que não seja inteiro positivo dá erro citando `MAX_DAILY_BUDGET`. Vai em `config.maxDailyBudget`.
- `create_adset` e `update_adset`: `daily_budget` acima do teto dá erro citando `MAX_DAILY_BUDGET`, o valor pedido e o teto, **sem** chamar a Meta. Igual ao teto passa.
- Sem `MAX_DAILY_BUDGET`, não há teto.

## C2. Ações que gastam dinheiro ou apagam exigem `confirm: true`

Exigem `confirm: true` (booleano exato; texto `"true"` não vale):

| Ferramenta | Quando |
|---|---|
| `toggle_ad` | `action: "enable"` (pausar não exige) |
| `delete_ad` | sempre |
| `update_adset` | `status: "ACTIVE"` |
| `create_adset` | `status: "ACTIVE"` (o padrão PAUSED não exige) |
| `create_campaign` | `status: "ACTIVE"` (o padrão PAUSED não exige) |

- Sem confirmação: erro citando `confirm: true`, **sem** chamar a Meta.
- Essas cinco ferramentas passam a declarar a propriedade `confirm` (boolean) no schema.
