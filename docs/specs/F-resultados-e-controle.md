# Spec F — Resultados por anúncio, prazo/orçamento total, pausar campanha e status de aprovação

Por que existe: quatro lacunas apontadas depois do ciclo E.

1. `get_campaign_insights` só devolve a campanha inteira, não dá para ver qual anúncio performa.
2. Não dá para definir data de término nem orçamento total (vitalício) no conjunto.
3. Só dá para pausar anúncio e conjunto, não a campanha.
4. Não há como saber se a Meta aprovou ou reprovou um anúncio, nem o motivo.

Tudo aqui é compatível com o que já existe: nenhum parâmetro obrigatório novo em ferramenta antiga, exceto o relaxamento descrito em F2.

## F1 `get_ad_insights` (só leitura)

- Parâmetros (todos opcionais): `ad_id`, `adset_id`, `campaign_id`, mais `date_range`/`since`/`until` iguais aos de `get_campaign_insights` (padrão `last_30d`).
- Informar mais de um entre `ad_id`, `adset_id`, `campaign_id` é erro (sem chamada à Meta).
- Rota: `GET /{ad_id}/insights`, `GET /{adset_id}/insights` ou `GET /{campaign_id}/insights`; sem nenhum dos três, `GET /{conta}/insights`.
- Sempre com `level=ad`, para devolver **uma linha por anúncio**.
- Campos: `ad_id,ad_name,adset_name,campaign_name,impressions,clicks,spend,ctr,cpc,reach,actions,cost_per_action_type`.
- `since` e `until` precisam vir juntos (formato `YYYY-MM-DD`); um sozinho é erro.
- Saída: o JSON das linhas. Lista vazia vira a mensagem "Sem dados no período".

## F2 Data de término e orçamento total no conjunto

Em `create_adset` e `update_adset`:

- `end_time`: data/hora ISO-8601. Precisa ser válida e **no futuro**; em `create_adset` com `start_time`, também depois do início.
- `lifetime_budget`: orçamento total em centavos. **Exige `end_time`** na mesma chamada. Não pode ser usado junto com `daily_budget`.
- `create_adset`: `daily_budget` deixa de ser obrigatório no schema, mas é preciso informar `daily_budget` **ou** `lifetime_budget` (nenhum dos dois é erro). O mínimo de R$15,00 por dia continua valendo para `daily_budget`.
- Teto `MAX_DAILY_BUDGET`: com `lifetime_budget` vale o equivalente diário, `lifetime_budget / dias`, onde `dias` = dias inteiros (arredondado para cima, mínimo 1) entre `start_time` (ou agora) e `end_time`. Acima do teto, erro e nenhuma chamada.
- `lifetime_budget` também precisa ser inteiro positivo. Equivalente diário abaixo de 1500 centavos é erro.
- Envio à Meta: `end_time` e `lifetime_budget` como campos do conjunto. Em `create_adset` com `lifetime_budget` **não** se envia `daily_budget`.
- `get_adsets` passa a trazer `start_time,end_time,lifetime_budget,budget_remaining`.
- A resposta de `create_adset`/`update_adset` mostra o orçamento total e a data de término quando existirem.

## F3 `toggle_campaign`

- Parâmetros: `campaign_id` e `action` (`pause` | `enable`), como `toggle_ad`.
- `pause` → `PAUSED`. `enable` → `ACTIVE` e **exige `confirm: true`** (gasta dinheiro).
- Entra na lista de ferramentas com `confirm` no schema.
- Retorno: `Campanha <id> → <STATUS>` com a linha `Conta: ...`.

## F4 Status de aprovação e motivo de reprovação

- `get_ad` e `list_ads` passam a pedir `effective_status`, `configured_status`, `ad_review_feedback` e `issues_info`.
- `effective_status` é o estado real (`ACTIVE`, `PAUSED`, `PENDING_REVIEW`, `DISAPPROVED`, `WITH_ISSUES`, `CAMPAIGN_PAUSED`, `ADSET_PAUSED`...). `ad_review_feedback` e `issues_info` trazem o motivo.
- `list_ads` aceita também os filtros `PENDING_REVIEW`, `IN_PROCESS`, `DISAPPROVED` e `WITH_ISSUES`.
- Nova ferramenta de leitura `get_ad_review` (opcional `ad_id`): sem `ad_id`, lista os anúncios da conta com `effective_status` em `DISAPPROVED`, `WITH_ISSUES`, `PENDING_REVIEW` ou `IN_PROCESS` (anúncio recém-criado que a Meta ainda está processando; descoberto no teste real de 2026-11-05); com `ad_id`, só aquele. Para cada anúncio devolve uma linha legível: id, nome, estado e motivos (extraídos de `ad_review_feedback` e `issues_info`). Sem anúncios nessa situação: "Nenhum anúncio reprovado, com problema ou em análise."

## Fora do escopo

Editar campanha além de pausar/ativar, métricas por conjunto em tabela própria (use `get_ad_insights` com `adset_id`), criar público personalizado.
