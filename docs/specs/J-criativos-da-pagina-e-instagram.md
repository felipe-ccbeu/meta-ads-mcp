# Spec J — Criativos publicados na Página e no Instagram (só leitura da Meta)

Por que existe: no teste real do ciclo I, vídeos e posts publicados na Página não saíam. Com o token de anúncios, a
Meta responde `(#10) Application does not have permission for this action` ao pedir `source` do vídeo e
`(#100) Missing permissions` ao ler o post. Esses objetos só saem com o token da própria Página. Também havia
anúncio que voltava sem nenhum arquivo, nem miniatura.

Nenhuma ferramenta desta spec escreve na conta da Meta. Todas as chamadas são `GET`.

## J1 Token da Página como segunda tentativa

- Vídeo (`GET /{video_id}?fields=source,length`) e post (`GET /{post}?fields=attachments{...}`) tentam primeiro o token
  de anúncios. Se der erro ou vier sem o arquivo, o MCP pede **uma vez por rodada** `GET /{META_PAGE_ID}?fields=access_token`
  e repete a leitura com esse token.
- O token da Página vai só no cabeçalho `Authorization`, fica só na memória da rodada e nunca entra no resultado.
- Se o token da Página não vier (o token de anúncios não administra a Página ou falta `pages_read_engagement`), o erro
  do arquivo traz as duas tentativas, separadas por `||`.

## J2 Instagram como reserva

- O criativo agora traz `effective_instagram_media_id` (ou `source_instagram_media_id`).
- Se nenhum arquivo saiu, ou todos os vídeos do anúncio falharam, o MCP lê
  `GET /{ig_media}?fields=id,media_type,media_url,children{id,media_type,media_url}` (token de anúncios, depois o da
  Página). `VIDEO` vira vídeo; o resto, imagem; carrossel vira um arquivo por cartão. Fonte `instagram`.
- Exige que o token leia a conta do Instagram ligada à Página (`instagram_basic`). Falha vira aviso.

## J3 Miniatura maior

- Se ainda não houver nenhum arquivo, pede `GET /{creative_id}?fields=thumbnail_url&thumbnail_width=1080&thumbnail_height=1080`.
  Se falhar, usa a `thumbnail_url` pequena que veio com o anúncio.
- Antes só havia miniatura quando a lista estava vazia; agora também quando todos os itens deram erro (os erros
  continuam visíveis).

## J4 Diagnóstico

- Cada arquivo traz `id` (video_id, image_hash, mídia do Instagram ou criativo) e `fonte`
  (`video_data`, `criativo`, `carrossel`, `asset_feed_spec`, `link_data`, `photo_data`, `post <id>`, `instagram`).
- Erro de vídeo começa com `vídeo <id>:`.
