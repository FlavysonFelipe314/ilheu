// O site: páginas, entrada nas salas e chamada do Lango.
import http from 'node:http';
import { readFile } from 'node:fs/promises';
import { randomUUID } from 'node:crypto';
import { AccessToken, RoomServiceClient, TokenVerifier, TrackSource } from 'livekit-server-sdk';
import { enderecoDe, janela } from './limites.js';
import { createOuvido } from './ouvido.js';

const ROOM = /^[a-z0-9-]{6,40}$/;
const FILES = {
  '/app.js': ['public/app.js', 'text/javascript'],
  '/fala.js': ['public/fala.js', 'text/javascript'],
  '/escuta.js': ['public/escuta.js', 'text/javascript'],
  '/captura.js': ['public/captura.js', 'text/javascript'],
  '/lango.js': ['public/lango.js', 'text/javascript'],
  '/mundo.js': ['public/mundo.js', 'text/javascript'],
  '/style.css': ['public/style.css', 'text/css'],
  '/onda.svg': ['public/onda.svg', 'image/svg+xml'],
  '/icone.svg': ['public/icone.svg', 'image/svg+xml'],
  '/painel': ['public/painel.html', 'text/html'],
  '/painel.js': ['public/painel.js', 'text/javascript'],
  '/painel.css': ['public/painel.css', 'text/css'],
  '/livekit-client.mjs': ['node_modules/livekit-client/dist/livekit-client.esm.mjs', 'text/javascript'],
};
const RAIZ = new URL('../', import.meta.url);

const SOURCES = {
  video: [TrackSource.MICROPHONE, TrackSource.CAMERA, TrackSource.SCREEN_SHARE, TrackSource.SCREEN_SHARE_AUDIO],
  voz: [TrackSource.MICROPHONE],
};

async function readJson(req) {
  let body = '';
  for await (const chunk of req) {
    body += chunk;
    if (body.length > 5000) throw new Error('Corpo grande demais');
  }
  return JSON.parse(body);
}

export function createServer(config, rooms = new RoomServiceClient(config.internalUrl, config.key, config.secret), assistant = null) {
  const podeEntrar = janela(config.entradasPorMinuto, 60000), podeChamar = janela(config.entradasPorMinuto, 60000);
  const ouvir = config.ouvido && assistant ? createOuvido(config.ouvido) : null;
  const falasMinuto = janela(config.ouvido?.porMinuto ?? 1, 60000), falasDia = janela(config.ouvido?.porDia ?? 1, 86400000);
  const verifier = new TokenVerifier(config.key, config.secret);
  const media = new URL(config.publicUrl).host;
  const csp = [
    "default-src 'self'",
    `connect-src 'self' ws://${media} wss://${media} http://${media} https://${media}`,
    "media-src 'self' blob:", "worker-src 'self' blob:", "frame-ancestors 'none'",
  ].join('; ');

  const replyTo = (res) => (status, data) =>
    res.writeHead(status, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' }).end(JSON.stringify(data));

  // Só quem já está na sala, com um token válido dela, pode chamar ou dispensar o assistente.
  async function assist(req, res) {
    const reply = replyTo(res);
    if (!assistant) return reply(404, { error: 'O assistente não está ativado.' });
    if (!podeChamar(enderecoDe(req, config.proxy))) return reply(429, { error: 'Muitos pedidos seguidos. Espere um minuto e tente de novo.' });
    let room, action;
    try {
      const data = await readJson(req);
      action = data.action;
      room = (await verifier.verify(data.token, '12h')).video.room;
      if (!room || !['chamar', 'dispensar'].includes(action)) throw 0;
    } catch { return reply(403, { error: 'Entre na sala de novo para usar o assistente.' }); }
    try {
      if (action === 'chamar') await assistant.call(room); else await assistant.dismiss(room);
      reply(200, { ok: true });
    } catch (e) {
      if (e.lotado) return reply(429, { error: 'O Lango está conversando com muita gente agora. Tente daqui a pouco.' });
      console.error('Assistente:', e.message);
      reply(502, { error: 'O Lango não conseguiu entrar. A sala pode estar cheia.' });
    }
  }

  // Uma fala de quem está na sala com o Lango vira texto. O áudio não é guardado.
  async function hear(req, res) {
    const reply = replyTo(res);
    if (!ouvir) return reply(404, { error: 'A transcrição não está ativada.' });
    let room;
    try { room = (await verifier.verify(req.headers.authorization?.replace('Bearer ', ''), '12h')).video.room; } catch { /* sem passe */ }
    if (!room || !assistant.presente(room)) return reply(403, { error: 'Chame o Lango para a sala antes de falar com ele.' });
    const lingua = new URL(req.url, 'http://x').searchParams.get('lingua')?.slice(0, 2);
    if (!assistant.idiomas.some((i) => i.fala.startsWith(`${lingua}-`))) return reply(400, { error: 'Idioma desconhecido.' });
    if (!falasMinuto(room) || !falasDia()) return reply(429, { error: 'Muitas falas seguidas. Espere um pouco e tente de novo.' });
    const partes = [];
    let bytes = 0;
    for await (const parte of req) {
      bytes += parte.length;
      if (bytes > 3e6) return reply(413, { error: 'A fala ficou longa demais.' });
      partes.push(parte);
    }
    try { reply(200, { texto: await ouvir(Buffer.concat(partes), lingua) }); } catch (e) {
      console.error('Ouvido:', e.message);
      reply(502, { error: 'Não consegui entender agora. Tente de novo.' });
    }
  }

  async function join(req, res) {
    const reply = replyTo(res);
    try {
      if (new URL(req.headers.origin).host !== req.headers.host) throw 0;
    } catch { return reply(403, { error: 'Origem não permitida.' }); }

    if (!podeEntrar(enderecoDe(req, config.proxy))) return reply(429, { error: 'Muitas entradas seguidas. Espere um minuto e tente de novo.' });

    let data;
    try { data = await readJson(req); } catch { return reply(400, { error: 'Pedido inválido.' }); }
    const type = data?.type;
    const name = String(data?.name ?? '').trim().slice(0, 40);
    if (!Object.hasOwn(SOURCES, type) || typeof data.room !== 'string' || !ROOM.test(data.room) || !name)
      return reply(400, { error: 'Confira o link da sala e o seu nome.' });

    // O tipo faz parte do nome: trocar o link não transforma uma sala de voz em vídeo.
    const room = `${type}:${data.room}`;
    const max = config.limits[type];
    try {
      await rooms.createRoom({ name: room, maxParticipants: max, emptyTimeout: 300, departureTimeout: 60 });
      if ((await rooms.listParticipants(room)).length >= max)
        return reply(409, { error: `Esta sala já está cheia (máximo de ${max} pessoas).` });
      const token = new AccessToken(config.key, config.secret, { identity: randomUUID(), name, ttl: '10m' });
      token.addGrant({
        room, roomJoin: true, canSubscribe: true, canPublish: true, canPublishData: true,
        canPublishSources: SOURCES[type],
      });
      reply(200, { url: config.publicUrl, token: await token.toJwt(), max });
    } catch (e) {
      console.error('LiveKit indisponível:', e.message);
      reply(502, { error: 'O servidor de chamadas não respondeu. Tente de novo.' });
    }
  }

  return http.createServer(async (req, res) => {
    const path = req.url.split('?')[0];
    if (path === '/api/entrar' && req.method === 'POST') return join(req, res);
    if (path === '/api/ouvir' && req.method === 'POST') return hear(req, res);
    if (path === '/api/assistente' && req.method === 'POST') return assist(req, res);
    if (path.startsWith('/painel') || path === '/api/telemetria') {
      // Mostra o que as pessoas disseram: só abre neste computador, e o Host impede acesso via outro site.
      const local = /^(127\.0\.0\.1|::1|::ffff:127\.0\.0\.1)$/.test(req.socket.remoteAddress)
        && /^(localhost|127\.0\.0\.1|\[::1\])(:\d+)?$/.test(req.headers.host ?? '') && !req.headers['x-forwarded-for'];
      if (!assistant || !local) return res.writeHead(404).end('Não encontrado');
      if (path === '/api/telemetria') return replyTo(res)(200, assistant.report());
    }
    if (path === '/api/limites') {
      return res.writeHead(200, { 'Content-Type': 'application/json' }).end(JSON.stringify({ ...config.limits, assistente: !!assistant, registra: !!config.assistente?.registra, ouvido: ouvir ? config.ouvido.nome : null, idiomas: assistant?.idiomas ?? [] }));
    }
    const isPage = path === '/' || ['/lango', '/langu', '/leo'].includes(path) || path.startsWith('/sala/') || path.startsWith('/voz/');
    const file = isPage ? ['public/index.html', 'text/html'] : FILES[path];
    if (!file) return res.writeHead(404).end('Não encontrado');
    try {
      const body = await readFile(new URL(file[0], RAIZ));
      res.writeHead(200, {
        'Content-Type': `${file[1]}; charset=utf-8`,
        'Cache-Control': 'no-cache',
        'X-Content-Type-Options': 'nosniff',
        'Referrer-Policy': 'no-referrer',
        'Content-Security-Policy': csp,
      }).end(body);
    } catch { res.writeHead(500).end('Erro interno'); }
  });
}

