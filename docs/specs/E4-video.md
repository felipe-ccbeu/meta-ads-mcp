# Spec E4 — Anúncios em vídeo

Por que existe: os vídeos da Skolen (Reels e stories feitos em Remotion) não tinham como entrar num anúncio pelo MCP. Só existia `upload_image`.

Fluxo: `upload_video` → `get_video_status` (esperar `ready`) → `create_ad` com `video_id`.

## E4.1 `upload_video`

- Parâmetros: `file_path` (arquivo local) **ou** `file_url` (endereço público que a Meta baixa), e `title` (opcional). Informar os dois, ou nenhum, é erro.
- `file_path`: extensão `.mp4` ou `.mov`; o arquivo precisa existir; o tamanho não pode passar de `MAX_VIDEO_MB` (padrão 500). Acima disso, erro sugerindo `file_url` ou compressão. Envio `multipart` para `POST /{conta}/advideos`, com o campo `source`.
- `file_url`: envio de formulário com `file_url` para a mesma rota.
- Em qualquer erro de validação, **nenhuma** chamada à Meta.
- Retorno: `✓ Vídeo enviado: <id>`, a dica de conferir com `get_video_status` e a linha `Conta: ...`.
- Token no corpo da requisição, nunca na URL.
- `MAX_VIDEO_MB` (opcional): número positivo; inválido dá erro no `loadConfig`.

## E4.2 `get_video_status` (só leitura)

- Parâmetro `video_id`. `GET /{video_id}` com `id`, `title`, `length`, `picture`, `status`.
- Devolve `id`, `title`, `length`, `video_status` (`processing`, `ready` ou `error`) e `thumbnail`.

## E4.3 `create_ad` com `video_id`

- Novo parâmetro `video_id`. Com ele, `image_hash` e `creative_url` deixam de ser obrigatórios e, se vierem, valem como **miniatura**.
- Antes de criar, o MCP consulta o vídeo. Se `video_status` não for `ready`, erro citando o status e o `get_video_status`, **sem** criar criativo nem anúncio.
- Miniatura: `image_hash`, senão `creative_url`, senão a `picture` do vídeo. Sem nenhuma, erro.
- O criativo usa `video_data`: `video_id`, `title` (headline), `message` (body), `link_description` (description, se houver), miniatura e `call_to_action` com o link (já com UTM). `url_tags` continua no nível do criativo.
- O anúncio nasce **pausado**, como sempre.
- Sem imagem e sem vídeo, o erro cita `video_id` também.

## E4.4 `update_ad` não mexe em anúncio de vídeo

O `update_ad` reconstrói o criativo como anúncio de imagem. Num anúncio de vídeo isso o transformaria em um anúncio sem imagem. Por isso, se o criativo atual tiver `video_data`, o `update_ad` dá erro explicando que ainda não suporta vídeo (criar um novo anúncio), **sem** enviar nada.
