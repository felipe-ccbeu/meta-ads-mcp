// Ciclo E (documentação): o README precisa refletir tudo o que o ciclo E entregou.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { ROOT } from './helpers.mjs';

const readme = () => readFileSync(join(ROOT, 'README.md'), 'utf8');

test('E docs: README lista as variáveis novas', () => {
  for (const v of ['DEFAULT_URL_TAGS', 'MAX_VIDEO_MB']) assert.ok(readme().includes(v), `README sem "${v}"`);
});

test('E docs: README lista as ferramentas novas', () => {
  for (const t of ['list_pixels', 'search_targeting', 'list_audiences', 'upload_video', 'get_video_status']) {
    assert.ok(readme().includes(t), `README sem "${t}"`);
  }
});

test('E docs: README explica os parâmetros novos e os limites', () => {
  for (const termo of ['video_id', 'url_tags', 'flexible_spec', 'custom_audiences', 'excluded_custom_audiences', 'conversion_event', 'OFFSITE_CONVERSIONS']) {
    assert.ok(readme().includes(termo), `README sem "${termo}"`);
  }
  assert.match(readme(), /mescla/i, 'README não explica que update_adset mescla a segmentação');
});

test('E docs: toda ferramenta registrada aparece no README', async () => {
  const { allDefinitions } = await import('../.test-build/tools/index.js');
  const faltando = allDefinitions.map((d) => d.name).filter((n) => !readme().includes(n));
  assert.deepEqual(faltando, []);
});

test('E docs: cada ciclo tem spec em docs/specs', () => {
  const specs = readdirSync(join(ROOT, 'docs', 'specs'));
  for (const prefixo of ['A-', 'B-', 'C-', 'D-', 'E1-', 'E2-', 'E3-', 'E4-', 'F-', 'G-']) {
    assert.ok(specs.some((s) => s.startsWith(prefixo)), `sem spec ${prefixo}`);
  }
});
