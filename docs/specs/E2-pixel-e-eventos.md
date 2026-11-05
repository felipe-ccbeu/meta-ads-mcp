# Spec E2 — Pixel e eventos de conversão

Por que existe: campanhas de conversão (matrícula, teste grátis) precisam de um pixel e de um evento no conjunto de anúncios. Hoje só o `update_adset` aceita isso, não há como listar os pixels da conta, e um evento sem pixel era ignorado em silêncio.

## E2.1 `list_pixels` (só leitura)

- Sem parâmetros. `GET /{conta}/adspixels` com os campos `id`, `name`, `last_fired_time`, `is_unavailable`.
- Devolve o JSON da lista. Não escreve nada.
- Serve para descobrir o `pixel_id` e ver se o pixel disparou recentemente.

## E2.2 Pixel e evento no `create_adset`

- Novos parâmetros: `pixel_id` e `conversion_event`. A meta `OFFSITE_CONVERSIONS` passa a ser aceita em `optimization_goal`.
- `pixel_id` + `conversion_event` → o conjunto leva `promoted_object` com `pixel_id` e `custom_event_type`.
- `conversion_event` é normalizado para MAIÚSCULAS (a Meta usa valores como `PURCHASE`, `LEAD`, `COMPLETE_REGISTRATION`). Só letras e `_`; outro formato é erro.
- Só `pixel_id`, com meta que não é de conversão → `promoted_object` só com o pixel.
- Nenhum dos dois → o campo `promoted_object` não é enviado.
- Erros (sem chamar a Meta):
  - `OFFSITE_CONVERSIONS` sem `pixel_id` ou sem `conversion_event` → erro citando os dois nomes.
  - `conversion_event` sem `pixel_id` → erro citando `pixel_id`.

## E2.3 Mesmas regras no `update_adset`

- `conversion_event` é normalizado para maiúsculas.
- `conversion_event` sem `pixel_id` passa a ser **erro** (antes era ignorado em silêncio).
- A descrição do parâmetro deixa de mostrar `Contact, Lead, Purchase` e passa a mostrar os valores em maiúsculas.
- `OFFSITE_CONVERSIONS` sem pixel continua permitido no update, porque o conjunto pode já ter o pixel.
