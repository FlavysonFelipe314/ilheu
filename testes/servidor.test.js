import test from 'node:test';
import assert from 'node:assert/strict';
import { TokenVerifier } from 'livekit-server-sdk';
import { readConfig } from '../servidor/config.js';
import { createServer } from '../servidor/site.js';

const secret = 'segredo-somente-para-testes-automatizados';
const config = readConfig({ LIVEKIT_URL: 'https://midia.test', LIVEKIT_API_KEY: 'k', LIVEKIT_API_SECRET: secret });

test('entrada: permissões por tipo, limites e origem', async (t) => {
  let count = 0;
  const created = [];
  const rooms = {
    createRoom: async (o) => { created.push(o); },
    listParticipants: async () => Array(count),
  };
  const calls = [];
  const assistant = { call: async (room) => calls.push(room), dismiss: async () => {}, idiomas: [{ rotulo: 'Português', fala: 'pt-BR' }], report: () => ({ perguntas: [] }) };
  const server = createServer(config, rooms, assistant);
  await new Promise((r) => server.listen(0, 'localhost', r));
  t.after(() => { server.closeAllConnections(); server.close(); });
  const base = `http://localhost:${server.address().port}`;
  const join = (body, origin = base) => fetch(`${base}/api/entrar`, {
    method: 'POST', headers: { origin }, body: JSON.stringify({ room: 'abcd-1234', name: 'Ana', ...body }),
  });
  const grants = async (r) => (await new TokenVerifier('k', secret).verify((await r.json()).token)).video;

  const video = await grants(await join({ type: 'video' }));
  assert.equal(video.room, 'video:abcd-1234');
  assert.ok(video.canPublishSources.includes('camera'));
  const voz = await grants(await join({ type: 'voz' }));
  assert.equal(voz.room, 'voz:abcd-1234');
  assert.deepEqual(voz.canPublishSources, ['microphone']);
  assert.deepEqual(created.map((c) => c.maxParticipants), [10, 50]);

  const assist = (token) => fetch(`${base}/api/assistente`, { method: 'POST', body: JSON.stringify({ token, action: 'chamar' }) });
  assert.equal((await assist((await (await join({ type: 'voz' })).json()).token)).status, 200);
  assert.equal((await assist('token-falso')).status, 403);
  assert.deepEqual(calls, ['voz:abcd-1234']);

  assert.equal((await fetch(`${base}/api/telemetria`)).status, 200);
  assert.equal((await fetch(`${base}/api/telemetria`, { headers: { 'x-forwarded-for': '1.2.3.4' } })).status, 404);

  assert.deepEqual((await (await fetch(`${base}/api/limites`)).json()).idiomas, [{ rotulo: 'Português', fala: 'pt-BR' }]);

  count = 10;
  assert.equal((await join({ type: 'video' })).status, 409);
  assert.equal((await join({ type: 'voz' })).status, 200);
  assert.equal((await join({ type: 'constructor' })).status, 400);
  assert.equal((await join({ type: 'video', room: '../x' })).status, 400);
  assert.equal((await join({ type: 'voz' }, 'http://outro.test')).status, 403);
});

test('entrada: quem insiste demais espera um minuto', async (t) => {
  const rooms = { createRoom: async () => {}, listParticipants: async () => [] };
  const server = createServer({ ...config, entradasPorMinuto: 2 }, rooms);
  await new Promise((r) => server.listen(0, 'localhost', r));
  t.after(() => { server.closeAllConnections(); server.close(); });
  const base = `http://localhost:${server.address().port}`;
  const status = [];
  for (let i = 0; i < 3; i++) status.push((await fetch(`${base}/api/entrar`, { method: 'POST', headers: { origin: base }, body: JSON.stringify({ type: 'voz', room: 'abcd-1234', name: 'Ana' }) })).status);
  assert.deepEqual(status, [200, 200, 429]);
});
