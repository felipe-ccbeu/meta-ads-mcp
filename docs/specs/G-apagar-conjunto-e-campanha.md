# Spec G — `delete_adset` e `delete_campaign`

Por que existe: no teste real de 2026-11-05 o MCP criou campanha e conjuntos, mas não tinha como apagá-los; a limpeza foi feita chamando a API direto. Anúncio já tinha `delete_ad`.

## G1 `delete_adset`

- Parâmetro obrigatório: `adset_id`.
- Exige `confirm: true` (booleano exato), como `delete_ad`. Sem isso, erro e **nenhuma** chamada à Meta.
- `adset_id` precisa ser só dígitos; qualquer outra coisa (por exemplo `123/ads`) é erro, sem chamada.
- Envia `DELETE /{adset_id}` (token no cabeçalho, nunca na URL).
- A descrição avisa que a ação é irreversível e que **apaga também os anúncios do conjunto**.
- Retorno: `✓ Conjunto <id> apagado. success=<valor>` e a linha `Conta: ...`.

## G2 `delete_campaign`

- Parâmetro obrigatório: `campaign_id`. Mesmas regras de `confirm` e de ID numérico.
- Envia `DELETE /{campaign_id}`.
- A descrição avisa que a ação é irreversível e que **apaga também todos os conjuntos e anúncios da campanha**.
- Retorno: `✓ Campanha <id> apagada. success=<valor>` e a linha `Conta: ...`.

## G3 Registro

Ambas entram na lista de ferramentas com `confirm` no schema e no README (tabela e seção Segurança).

## Fora do escopo

Apagar vídeo da biblioteca de mídia (a Meta recusa com erro de permissão) e apagar imagens enviadas.
