const BASE = 'https://graph.facebook.com/v22.0';

function token(): string {
  const t = process.env.META_ACCESS_TOKEN;
  if (!t) throw new Error('META_ACCESS_TOKEN not set');
  return t;
}

// O token nunca vai na URL (ela aparece em logs): GET/DELETE usam o cabeçalho; POST usa o corpo.
function authHeader(t: string = token()): Record<string, string> {
  return { Authorization: `Bearer ${t}` };
}

/**
 * GET na Graph API. `opcoes.token` troca o token de anúncios por outro (ex.: o token da Página, para ler vídeos e
 * posts da Página); ele também vai só no cabeçalho.
 */
export async function metaGet<T = unknown>(
  path: string,
  params: Record<string, string> = {},
  opcoes: { token?: string } = {}
): Promise<T> {
  const url = new URL(`${BASE}${path}`);
  for (const [k, v] of Object.entries(params)) url.searchParams.set(k, v);

  const res = await fetch(url.toString(), { headers: authHeader(opcoes.token ?? token()) });
  const data = (await res.json()) as { error?: { message: string; code?: number; error_subcode?: number; fbtrace_id?: string } } & T;
  if (data.error) {
    const e = data.error;
    throw new Error(`Meta API [${e.code ?? '?'}/${e.error_subcode ?? '?'}]: ${e.message} | trace: ${e.fbtrace_id ?? '-'}`);
  }
  return data;
}

/** Teto de itens por listagem paginada: evita laço infinito se a Meta repetir o cursor. */
const MAX_PAGINADO = 5000;

/**
 * Lista completa de uma edge da Meta: segue `paging.cursors.after` até acabar (a Meta devolve só 25 itens por
 * página por padrão, então um único GET cortaria a lista). Usa o cursor, não `paging.next`, para o token
 * continuar só no cabeçalho.
 */
export async function metaGetAll<T = unknown>(
  path: string,
  params: Record<string, string> = {}
): Promise<T[]> {
  const itens: T[] = [];
  let after: string | undefined;
  do {
    const pagina = await metaGet<{ data?: T[]; paging?: { cursors?: { after?: string }; next?: string } }>(path, {
      limit: '100',
      ...params,
      ...(after ? { after } : {}),
    });
    itens.push(...(pagina.data ?? []));
    const proximo = pagina.paging?.next ? pagina.paging.cursors?.after : undefined;
    after = proximo && proximo !== after ? proximo : undefined;
  } while (after && itens.length < MAX_PAGINADO);
  return itens;
}

export async function metaPost<T = unknown>(
  path: string,
  body: Record<string, unknown>
): Promise<T> {
  const url = new URL(`${BASE}${path}`);

  const res = await fetch(url.toString(), {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ ...body, access_token: token() }),
  });
  const data = (await res.json()) as { error?: { message: string; code?: number; error_subcode?: number; fbtrace_id?: string; error_user_msg?: string } } & T;
  if (data.error) {
    const e = data.error;
    throw new Error(`Meta API [${e.code ?? '?'}/${e.error_subcode ?? '?'}]: ${e.message}${e.error_user_msg ? ` | user: ${e.error_user_msg}` : ''} | trace: ${e.fbtrace_id ?? '-'}`);
  }
  return data;
}

// Envia campos como form-encoded com token no body (necessário para adcreatives/ads)
export async function metaPostFieldsWithToken<T = unknown>(
  path: string,
  fields: Record<string, string>
): Promise<T> {
  const url = new URL(`${BASE}${path}`);
  const allFields = { ...fields, access_token: token() };
  const body = Object.entries(allFields)
    .map(([k, v]) => `${encodeURIComponent(k)}=${encodeURIComponent(v)}`)
    .join('&');

  const res = await fetch(url.toString(), {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body,
  });
  const raw = await res.text();
  let data: { error?: { message: string; code?: number; error_subcode?: number; fbtrace_id?: string; error_user_msg?: string; type?: string } } & T;
  try { data = JSON.parse(raw) as typeof data; } catch {
    throw new Error(`Meta API: resposta não-JSON (HTTP ${res.status}): ${raw.slice(0, 500)}`);
  }
  if (data.error) {
    const e = data.error;
    throw new Error(
      `Meta API [${e.code ?? '?'}/${e.error_subcode ?? '?'}] type=${e.type ?? '-'}: ${e.message}` +
      (e.error_user_msg ? ` | user: ${e.error_user_msg}` : '') +
      ` | trace: ${e.fbtrace_id ?? '-'}`
    );
  }
  return data;
}

// Envia campos como form-encoded (necessário para adsets/campos complexos)
export async function metaPostFields<T = unknown>(
  path: string,
  fields: Record<string, string>
): Promise<T> {
  const url = new URL(`${BASE}${path}`);

  const body = new URLSearchParams({ ...fields, access_token: token() });

  const res = await fetch(url.toString(), {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: body.toString(),
  });
  const raw = await res.text();
  let data: { error?: { message: string; code?: number; error_subcode?: number; fbtrace_id?: string; error_user_msg?: string; error_data?: unknown; is_transient?: boolean; type?: string } } & T;
  try {
    data = JSON.parse(raw) as typeof data;
  } catch {
    throw new Error(`Meta API: resposta não-JSON (HTTP ${res.status}): ${raw.slice(0, 500)}`);
  }
  if (data.error) {
    const e = data.error;
    throw new Error(
      `Meta API [${e.code ?? '?'}/${e.error_subcode ?? '?'}] type=${e.type ?? '-'} transient=${e.is_transient ?? '-'}: ${e.message}` +
      (e.error_user_msg ? ` | user: ${e.error_user_msg}` : '') +
      (e.error_data ? ` | data: ${JSON.stringify(e.error_data)}` : '') +
      ` | trace: ${e.fbtrace_id ?? '-'}`
    );
  }
  return data;
}

export async function metaDelete<T = unknown>(path: string): Promise<T> {
  const url = new URL(`${BASE}${path}`);

  const res = await fetch(url.toString(), { method: 'DELETE', headers: authHeader() });
  const data = (await res.json()) as { error?: { message: string; code?: number; error_subcode?: number; fbtrace_id?: string } } & T;
  if (data.error) {
    const e = data.error;
    throw new Error(`Meta API [${e.code ?? '?'}/${e.error_subcode ?? '?'}]: ${e.message} | trace: ${e.fbtrace_id ?? '-'}`);
  }
  return data;
}

// Upload de imagem via multipart form (base64 bytes)
export async function metaPostForm<T = unknown>(
  path: string,
  files: Record<string, string> // filename → base64
): Promise<T> {
  const url = new URL(`${BASE}${path}`);

  const form = new FormData();
  form.append('access_token', token());
  for (const [filename, base64] of Object.entries(files)) {
    const binary = Buffer.from(base64, 'base64');
    const blob = new Blob([binary], { type: 'image/png' });
    form.append(filename, blob, filename);
  }

  const res = await fetch(url.toString(), { method: 'POST', body: form });
  const data = (await res.json()) as { error?: { message: string } } & T;
  if (data.error) throw new Error(`Meta API: ${data.error.message}`);
  return data;
}

// Envia um arquivo (multipart) direto, sem passar por base64. O token vai como campo do formulário.
export async function metaPostFile<T = unknown>(
  path: string,
  campos: Record<string, string>,
  arquivo: { campo: string; nome: string; mime: string; dados: Buffer }
): Promise<T> {
  const url = new URL(`${BASE}${path}`);

  const form = new FormData();
  form.append('access_token', token());
  for (const [k, v] of Object.entries(campos)) form.append(k, v);
  // cast: o tipo Buffer do Node não bate com BlobPart nesta versão do TypeScript; em tempo de execução é válido
  form.append(arquivo.campo, new Blob([arquivo.dados as unknown as BlobPart], { type: arquivo.mime }), arquivo.nome);

  const res = await fetch(url.toString(), { method: 'POST', body: form });
  const raw = await res.text();
  let data: { error?: { message: string; code?: number; error_subcode?: number; error_user_msg?: string; fbtrace_id?: string } } & T;
  try {
    data = JSON.parse(raw) as typeof data;
  } catch {
    throw new Error(`Meta API: resposta não-JSON (HTTP ${res.status}): ${raw.slice(0, 500)}`);
  }
  if (data.error) {
    const e = data.error;
    throw new Error(
      `Meta API [${e.code ?? '?'}/${e.error_subcode ?? '?'}]: ${e.message}` +
        (e.error_user_msg ? ` | user: ${e.error_user_msg}` : '') +
        ` | trace: ${e.fbtrace_id ?? '-'}`
    );
  }
  return data;
}
