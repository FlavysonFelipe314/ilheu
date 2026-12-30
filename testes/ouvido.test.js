import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { registerHooks } from 'node:module';
import { readConfig } from '../servidor/config.js';
import { createServer } from '../servidor/site.js';
import { createOuvido } from '../servidor/ouvido.js';

registerHooks({ resolve: (s, c, next) => next(s === '/fala.js' ? new URL('../public/fala.js', import.meta.url).href : s, c) });
const { createDetector, wav } = await import('../public/escuta.js');
const passa = (d, volume, ms, alto) => { const r = []; for (let t = 0; t < ms; t += 32) { const e = d.push(volume, 32, alto); if (e) r.push(e); } return r; };

test('ouvido: separa fala, estalo e eco do Lango', () => {
  const d = createDetector();
  assert.deepEqual(passa(d, 0.004, 1000), []);
  assert.deepEqual(passa(d, 0.08, 900), ['inicio', 'voz']);
  assert.deepEqual(passa(d, 0.004, 400), []); // pausa curta no meio da frase
  assert.deepEqual(passa(d, 0.08, 400), []);
  assert.deepEqual(passa(d, 0.004, 900), ['fim']);
  passa(d, 0.2, 100);
  assert.deepEqual(passa(d, 0.004, 900), ['ruido']); // porta batendo não vira pergunta
  assert.deepEqual(passa(d, 0.025, 1500, true), []); // resto de eco enquanto ele fala
  assert.deepEqual(passa(d, 0.09, 500, true), ['inicio', 'voz']); // a pessoa fala por cima
  const v = new DataView(wav([new Float32Array([0, 1, -1])], 16000));
  assert.equal(v.byteLength, 50);
  assert.equal(v.getInt16(46, true), 32767);
});

test('ouvido: só transcreve para quem está na sala com o Lango', async (t) => {
  const pedidos = [];
  let resposta = { text: 'x', segments: [{ text: ' Oi, tudo bem?', no_speech_prob: 0.1 }, { text: ' lixo', no_speech_prob: 0.9 }] };
  const falso = http.createServer(async (req, res) => { let b = ''; for await (const c of req) b += c.toString('latin1'); pedidos.push({ url: req.url, auth: req.headers.authorization, b }); res.end(JSON.stringify(resposta)); });
  await new Promise((r) => falso.listen(0, '127.0.0.1', r));
  const config = readConfig({ LIVEKIT_URL: 'https://midia.test', LIVEKIT_API_KEY: 'k', LIVEKIT_API_SECRET: 'segredo-somente-para-testes-automatizados', OUVIDO_CHAVE: 'chave-de-teste', OUVIDO_URL: `http://127.0.0.1:${falso.address().port}`, OUVIDO_FALAS_MINUTO: '3' });
  let dentro = false;
  const server = createServer(config, { createRoom: async () => {}, listParticipants: async () => [] }, { idiomas: [{ fala: 'pt-BR' }], presente: () => dentro });
  await new Promise((r) => server.listen(0, 'localhost', r));
  t.after(() => { for (const s of [server, falso]) { s.closeAllConnections(); s.close(); } });
  const base = `http://localhost:${server.address().port}`;
  const { token } = await (await fetch(`${base}/api/entrar`, { method: 'POST', headers: { origin: base }, body: JSON.stringify({ type: 'voz', room: 'abcd-1234', name: 'Ana' }) })).json();
  const ouvir = (passe, lingua = 'pt-BR') => fetch(`${base}/api/ouvir?lingua=${lingua}`, { method: 'POST', headers: { authorization: `Bearer ${passe}` }, body: Buffer.from('RIFF') });
  assert.equal((await ouvir('falso')).status, 403);
  assert.equal((await ouvir(token)).status, 403); // o Lango ainda não chegou
  dentro = true;
  assert.equal((await ouvir(token, 'xx')).status, 400);
  assert.deepEqual(await (await ouvir(token)).json(), { texto: 'Oi, tudo bem?' });
  assert.equal(pedidos[0].url, '/audio/transcriptions');
  assert.equal(pedidos[0].auth, 'Bearer chave-de-teste');
  assert.match(pedidos[0].b, /name="language"\r\n\r\npt/);
  resposta = { text: 'Legendas pela comunidade Amara.org' };
  assert.deepEqual(await (await ouvir(token)).json(), { texto: '' });
  await ouvir(token);
  assert.equal((await ouvir(token)).status, 429);
  assert.equal((await (await fetch(`${base}/api/limites`)).json()).ouvido, 'Groq');
});

test('ouvido: na Cloudflare, manda o áudio no formato dela', async (t) => {
  let pedido, status = 200;
  const falso = http.createServer(async (req, res) => { let b = ''; for await (const c of req) b += c; pedido = { url: req.url, auth: req.headers.authorization, ...JSON.parse(b) }; res.writeHead(status).end(JSON.stringify({ success: true, result: { text: ' Olá, Lango. ', segments: [{ text: ' Olá, Lango.', no_speech_prob: 0.01 }] } })); });
  await new Promise((r) => falso.listen(0, '127.0.0.1', r));
  t.after(() => { falso.closeAllConnections(); falso.close(); });
  const base = { LIVEKIT_URL: 'https://midia.test', LIVEKIT_API_KEY: 'k', LIVEKIT_API_SECRET: 'segredo-somente-para-testes-automatizados', OUVIDO_CHAVE: ' token-de-teste\n' };
  const { ouvido } = readConfig({ ...base, OUVIDO_CONTA: ' abc123 ' });
  assert.equal(ouvido.url, 'https://api.cloudflare.com/client/v4');
  assert.equal(ouvido.nome, 'Cloudflare');
  assert.equal(readConfig(base).ouvido.nome, 'Groq');
  const ouvir = createOuvido({ ...ouvido, url: `http://127.0.0.1:${falso.address().port}` });
  assert.equal(await ouvir(Buffer.from('RIFF'), 'pt'), 'Olá, Lango.');
  assert.equal(pedido.url, '/accounts/abc123/ai/run/@cf/openai/whisper-large-v3-turbo');
  assert.equal(pedido.auth, 'Bearer token-de-teste');
  assert.equal(pedido.audio, Buffer.from('RIFF').toString('base64'));
  assert.equal(pedido.language, 'pt');
  assert.equal(pedido.vad_filter, true);
  status = 403;
  await assert.rejects(ouvir(Buffer.from('RIFF'), 'pt'), /OUVIDO_CONTA/);
});
