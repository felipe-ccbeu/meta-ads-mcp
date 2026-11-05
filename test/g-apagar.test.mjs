// Ciclo G — spec: docs/specs/G-apagar-conjunto-e-campanha.md
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { setEnv, installFetch, text, loadTools } from './helpers.mjs';

const CASOS = [
  { tool: 'delete_adset', campo: 'adset_id', rotulo: /Conjunto 55 apagado/ },
  { tool: 'delete_campaign', campo: 'campaign_id', rotulo: /Campanha 55 apagada/ },
];

for (const { tool, campo, rotulo } of CASOS) {
  test(`G ${tool}: schema exige o ID e declara confirm`, async () => {
    const { allDefinitions } = await loadTools();
    const def = allDefinitions.find((d) => d.name === tool);
    assert.ok(def, `${tool} não registrada`);
    assert.deepEqual(def.inputSchema.required, [campo]);
    assert.ok(def.inputSchema.properties.confirm);
    assert.match(def.description, /irrevers/i);
  });

  test(`G ${tool}: sem confirm (ou confirm que não é true) recusa e não chama a Meta`, async () => {
    setEnv();
    const calls = installFetch();
    const { dispatch } = await loadTools();
    for (const extra of [{}, { confirm: false }, { confirm: 'true' }, { confirm: 1 }]) {
      const res = await dispatch(tool, { [campo]: '55', ...extra });
      assert.equal(res.isError, true, JSON.stringify(extra));
      assert.match(text(res), /confirm/);
    }
    assert.equal(calls.length, 0);
  });

  test(`G ${tool}: com confirm: true faz DELETE no ID, token fora da URL, conta no retorno`, async () => {
    setEnv();
    const calls = installFetch();
    const { dispatch } = await loadTools();
    const res = await dispatch(tool, { [campo]: '55', confirm: true });
    assert.notEqual(res.isError, true, text(res));
    assert.equal(calls.length, 1);
    assert.equal(calls[0].method, 'DELETE');
    assert.equal(calls[0].path, '/55');
    assert.ok(!calls[0].url.href.includes('TESTTOKEN'), 'token na URL');
    assert.equal(calls[0].headers['authorization'], 'Bearer TESTTOKEN');
    assert.match(text(res), rotulo);
    assert.match(text(res), /Conta:/);
  });

  test(`G ${tool}: ID que não é só dígitos é erro, sem chamada`, async () => {
    setEnv();
    const calls = installFetch();
    const { dispatch } = await loadTools();
    for (const ruim of ['55/ads', 'act_111', '', '../55', '55?x=1']) {
      const res = await dispatch(tool, { [campo]: ruim, confirm: true });
      assert.equal(res.isError, true, `"${ruim}"`);
    }
    assert.equal(calls.length, 0);
  });

  test(`G ${tool}: erro da Meta volta como erro`, async () => {
    setEnv();
    installFetch(() => ({ error: { message: 'Sem permissão', code: 200 } }));
    const { dispatch } = await loadTools();
    const res = await dispatch(tool, { [campo]: '55', confirm: true });
    assert.equal(res.isError, true);
    assert.match(text(res), /Sem permissão/);
  });
}
