# Spec I — Listagens completas e download de criativos (só leitura da Meta)

Por que existe: (1) `get_campaigns`, `get_adsets` e outras listagens paravam nos 25 primeiros itens (página padrão da Meta), escondendo campanhas e conjuntos ativos; (2) não havia como baixar as imagens, vídeos e cartões de carrossel que estão rodando.

Nenhuma ferramenta desta spec escreve na conta da Meta. Todas as chamadas são `GET`.

## I1 Paginação

- `metaGetAll` (em `src/meta.ts`) pede 100 itens por página e segue `paging.cursors.after` enquanto houver `paging.next`. Usa o cursor, não a URL `next`, para o token ficar só no cabeçalho.
- Teto de 5000 itens e parada se o cursor se repetir (sem laço infinito).
- Usam `metaGetAll`: `get_campaigns`, `get_adsets`, `list_ads`, `get_ad_review` (sem `ad_id`), `list_audiences`, `list_pixels` e `get_ad_insights`.

## I2 `get_ad_creative_assets`

- Alvo: `ad_id`, `adset_id` ou `campaign_id` (no máximo um; IDs só dígitos) ou, sem nenhum, a conta. `status` filtra (padrão `ACTIVE`; `ALL` traz todos). Acima de `max_ads` (padrão 100) é erro pedindo filtro.
- Lê do criativo: `object_story_spec` (`link_data`, `child_attachments`, `photo_data`, `video_data`), `asset_feed_spec`, `image_hash`, `image_url`, `video_id` e, para anúncios que reaproveitam um post, `effective_object_story_id`/`object_story_id`.
- Imagem: `image_hash` → `GET /{conta}/adimages?hashes=[...]` (campo `url`, tamanho original). Vídeo: `GET /{video_id}?fields=source,length` (arquivo `.mp4`). Cartão de carrossel: um arquivo por cartão, rótulo `cartao N`.
- Anúncio que reaproveita post: `GET /{post}?fields=attachments{...}`; fotos viram imagem, anexos de vídeo viram vídeo (`target.id`). Se o post não puder ser lido, vira aviso e, se houver, só a `thumbnail_url` (tipo `miniatura`).
- Capas de vídeo (`video_data.image_hash`) não entram: são miniaturas.
- Falha em um item (hash fora da biblioteca, vídeo sem `source`) vira `erro` naquele arquivo e não derruba o resto.

## I3 `download_ad_creatives`

- Mesmos filtros de I2, mais `output_dir` (obrigatório, caminho **absoluto**; criado se não existir).
- Grava em `<output_dir>/<ad_id>/NN-tipo-rotulo.ext`. Extensão pelo `content-type`, depois pela URL.
- Só baixa de `https` em `*.fbcdn.net`, `*.facebook.com`, `*.fbsbx.com` ou `*.cdninstagram.com`; o token **não** é enviado ao CDN.
- Limite: vídeo `MAX_VIDEO_MB` (padrão 500); imagem 50 MB. Falha de um arquivo vira `erro` e os demais seguem.
- O resultado traz o resumo (baixados × com problema) e a lista por anúncio, sem os endereços assinados.

## Fora do escopo

- Baixar o criativo de anúncios sem permissão de leitura do post/vídeo (a Meta devolve erro e o MCP repassa).
- Qualquer escrita (upload, criação, edição) continua nas ferramentas já existentes.
