import { Room, RoomEvent, Track, VideoPresets, createAudioAnalyser, createLocalVideoTrack } from '/livekit-client.mjs';
import { canListen, createListener, isStop, phone } from '/fala.js';
import { createRecorder } from '/escuta.js';
import { createFly, createLango } from '/lango.js';
import { MUNDO, islandSvg } from '/mundo.js';

const $ = (id) => document.getElementById(id);
const all = (q) => document.querySelectorAll(q);
const LINK = /\/(sala|voz)\/([a-z0-9-]{6,40})\/?$/;
const newCode = () => [...crypto.getRandomValues(new Uint8Array(12))].map((x) => 'abcdefghijkmnpqrstuvwxyz23456789'[x % 32]).join('').match(/.{4}/g).join('-');
if (['/leo', '/langu'].includes(location.pathname)) history.replaceState(null, '', '/lango'); // endereço antigo
const direct = location.pathname === '/lango'; // só a pessoa e o Lango, em uma sala de voz que ninguém mais conhece
const [, path, roomId] = direct ? [, 'voz', newCode()] : location.pathname.match(LINK) ?? [];
const type = path === 'voz' ? 'voz' : 'video';

let ackTimer; // avisa se o assistente não confirmar a pergunta
let token = null, assistantEnabled = false;
let room = null, leaving = false, preview = null;
const want = { mic: false, cam: false };
/* Com o ouvido do servidor, a fala sai do microfone da chamada. Sem ele, o celular só deixa um programa usar o
   microfone por vez: enquanto o Lango escuta, a chamada empresta o dela, e cada pergunta começa com um toque. */
let ears = null;
const useEars = () => !!ears && (phone || !canListen);
const borrow = () => phone && !ears;
let lent = false, hush = false, giveBack = false, quiet = false;
const micOn = () => (lent ? !hush : !!room?.localParticipant.isMicrophoneEnabled);
const tiles = new Map(); // identidade -> bloco na tela
const HUES = ['#8fd63f', '#ffa13d', '#5fb8f2', '#ff9cc0', '#f4cf3a'];
let micId = localStorage.getItem('microfone') || undefined;
let headset = localStorage.getItem('fone') === 'sim';
/* Com fone não há eco para cancelar, e sem esse filtro a sua voz chega inteira mesmo com o assistente falando. */
const micOptions = () => ({ deviceId: micId, echoCancellation: !headset, voiceIsolation: !headset, noiseSuppression: true, autoGainControl: true });
const icon = (name) => {
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg'), use = document.createElementNS('http://www.w3.org/2000/svg', 'use');
  use.setAttribute('href', `#i-${name}`);
  svg.append(use);
  return svg;
};
const label = (button, text) => { (button.querySelector('span') ?? button).textContent = text; };

/* Mede o volume de uma faixa de áudio, de 0 a 1. */
function meter(stream) {
  const ctx = new AudioContext(), node = ctx.createAnalyser(), data = new Float32Array(1024);
  node.fftSize = 1024;
  ctx.createMediaStreamSource(stream).connect(node);
  return {
    level() {
      node.getFloatTimeDomainData(data);
      return Math.min(1, Math.sqrt(data.reduce((sum, x) => sum + x * x, 0) / data.length) * 6);
    },
    close: () => ctx.close(),
  };
}

/* ---------- antes de entrar ---------- */
const CAMERA = { resolution: VideoPresets.h720.resolution };
function mediaMessage(e) {
  if (e.name === 'NotAllowedError') return 'O navegador bloqueou o acesso. Libere câmera e microfone no cadeado da barra de endereço.';
  if (e.name === 'NotFoundError') return 'Câmera ou microfone não encontrado. Você ainda pode entrar para acompanhar.';
  if (e.name === 'NotReadableError') return 'A câmera ou o microfone está em uso por outro programa.';
  return 'Não foi possível acessar câmera ou microfone.';
}

function stopPreview() {
  preview?.detach();
  preview?.stop();
  preview = null;
}

/* As barrinhas da entrada mostram se o microfone está mesmo captando. */
const check = { stream: null, meter: null, level: 0, best: 0, since: 0 };
function stopCheck() {
  check.meter?.close();
  check.stream?.getTracks().forEach((t) => t.stop());
  check.meter = check.stream = null;
  check.level = check.best = 0;
}
async function startCheck() {
  stopCheck();
  check.stream = await navigator.mediaDevices.getUserMedia({ audio: micOptions() });
  check.meter = meter(check.stream);
  check.since = Date.now();
  await listMics();
}
function micHint() {
  if (room || $('lobby').hidden) return;
  if (check.meter) {
    check.level = check.meter.level();
    check.best = Math.max(check.best, check.level);
  }
  lobbyLango.voice(check.level * 2.2); // o Lango imita a sua voz
  const quiet = Date.now() - check.since > 6000;
  $('micHint').textContent = !check.meter ? 'Microfone desligado.'
    : check.best > 0.12 ? 'Ouvi direitinho! Pode entrar.'
      : check.best > 0.04 && quiet ? 'Sua voz está baixa. Chegue mais perto ou troque o microfone.'
        : quiet ? 'Não ouço nada. Fale alguma coisa ou troque o microfone acima.' : 'Fale alguma coisa: o Lango imita você.';
}

async function listMics() {
  const mics = (await navigator.mediaDevices.enumerateDevices()).filter((d) => d.kind === 'audioinput' && d.deviceId);
  if (!mics.some((d) => d.deviceId === micId)) micId = undefined;
  all('.micSelect').forEach((select) => {
    select.replaceChildren(...mics.map((d) => new Option(d.label || 'Microfone', d.deviceId)));
    select.value = micId ?? mics[0]?.deviceId ?? '';
    select.hidden = !mics.length;
    document.querySelector(`label[for=${select.id}]`).hidden = !mics.length;
  });
}

async function applyMic() {
  try {
    if (room) {
      room.options.audioCaptureDefaults = micOptions();
      await room.localParticipant.getTrackPublication(Track.Source.Microphone)?.track?.restartTrack(micOptions());
      render();
    }
    else if (want.mic) await startCheck();
  } catch (e) { if (room) setStatus(mediaMessage(e)); else $('mediaError').textContent = mediaMessage(e); }
}

async function lobbyToggle(kind) {
  if (want[kind]) {
    want[kind] = false;
    if (kind === 'cam') stopPreview(); else stopCheck();
    return;
  }
  if (!navigator.mediaDevices) throw new Error('A captura exige HTTPS');
  if (kind === 'mic') await startCheck();
  else (preview = await createLocalVideoTrack(CAMERA)).attach($('preview'));
  want[kind] = true;
}

async function toggle(kind) {
  if (room && kind === 'mic' && lent) { hush = !hush; return render(); }
  if (room && kind === 'mic' && borrow() && direct) return listen('conversa'); // a sós, o microfone é só do Lango
  const buttons = all(`[data-toggle=${kind}]`);
  buttons.forEach((b) => { b.disabled = true; });
  try {
    if (!room) { await lobbyToggle(kind); $('mediaError').textContent = ''; }
    else {
      const me = room.localParticipant;
      if (kind === 'mic') await me.setMicrophoneEnabled(!me.isMicrophoneEnabled);
      else await me.setCameraEnabled(!me.isCameraEnabled);
    }
  } catch (e) {
    if (room) setStatus(mediaMessage(e)); else $('mediaError').textContent = mediaMessage(e);
  }
  buttons.forEach((b) => { b.disabled = false; });
  render();
}

/* ---------- interface da chamada ---------- */
let noticeTimer;
const setStatus = (text) => { clearTimeout(noticeTimer); $('status').textContent = text; };
/* Aviso passageiro: some sozinho e volta a mostrar quem está na sala. */
const notice = (text) => { setStatus(text); noticeTimer = setTimeout(() => room && countStatus(), 6000); };
function countStatus() {
  if (direct) return setStatus('Só você e o Lango');
  const n = [...room.remoteParticipants.keys()].filter((id) => id !== 'assistente').length + 1;
  setStatus(n === 1 ? 'Só você está aqui. Envie o link para alguém entrar.' : `${n} pessoas na sala`);
}

const newVideo = () => {
  const video = document.createElement('video');
  video.autoplay = video.playsInline = video.muted = true; // o áudio toca em elementos próprios
  return video;
};
const tool = (name, text, action) => {
  const b = Object.assign(document.createElement('button'), { type: 'button', title: text, onclick: action });
  b.setAttribute('aria-label', text);
  b.append(icon(name));
  return b;
};

function createTile(key) {
  const root = document.createElement('div'), video = newVideo();
  const avatar = document.createElement('span'), letter = document.createElement('i');
  const caption = document.createElement('span'), nameTag = document.createElement('span'), tools = document.createElement('span');
  const muted = icon('mic-off');
  muted.setAttribute('role', 'img');
  muted.setAttribute('aria-label', 'Microfone desligado');
  const tile = { root, video, letter, nameTag, muted, track: null };
  tile.expand = tool('expand', 'Expandir', () => { focus = focus === key ? null : key; render(); });
  tools.append(tile.expand, tool('full', 'Tela cheia', () => fullscreen(tile)));
  root.className = 'tile new'; avatar.className = 'avatar'; caption.className = 'caption'; tools.className = 'tools';
  avatar.append(letter);
  caption.append(muted, nameTag);
  root.append(video, avatar, caption, tools);
  root.onclick = (e) => { // no toque, a miniatura inteira é o botão de expandir
    if (!touch.matches || e.target.closest('button') || document.fullscreenElement || root.clientHeight > 190) return;
    focus = focus === key ? null : key; render();
  };
  root.ondblclick = (e) => { if (!e.target.closest('button')) fullscreen(tile); };
  root.onpointermove = () => { // na tela cheia, nome e botões somem quando o mouse para
    root.classList.remove('idle');
    clearTimeout(tile.rest);
    tile.rest = setTimeout(() => root.classList.add('idle'), 1800);
  };
  $('grid').append(root);
  return tile;
}

const touch = matchMedia('(hover: none)');
let focus = null; // bloco que a pessoa expandiu
async function fullscreen(tile) {
  if (document.fullscreenElement) return document.exitFullscreen();
  tile.root.classList.add('idle');
  try {
    if (tile.root.requestFullscreen) await tile.root.requestFullscreen({ navigationUI: 'hide' });
    else if (tile.track && tile.video.webkitEnterFullscreen) tile.video.webkitEnterFullscreen(); // iPhone só abre o vídeo
    else throw 0;
  } catch { notice('Este navegador não abriu a tela cheia. Use o botão de expandir.'); }
}
document.addEventListener('fullscreenchange', () => { layout(); });

/* Cada faixa ganha um elemento de vídeo novo: reaproveitar o antigo deixava a tela preta. A inicial fica até a imagem chegar. */
function show(tile, track) {
  if (tile.track === track) return;
  tile.track?.detach(tile.video);
  tile.track = track;
  const video = newVideo();
  tile.root.classList.remove('live');
  video.onloadeddata = () => { if (tile.video === video) tile.root.classList.add('live'); };
  tile.video.replaceWith(video);
  tile.video = video;
  track?.attach(video);
}

const SCREEN = '#tela';
function paint(p) {
  const self = p === room.localParticipant, name = self ? 'Você' : p.name || 'Convidado';
  const live = (source) => {
    const pub = p.getTrackPublication(source);
    return (pub && !pub.isMuted && pub.videoTrack) || null;
  };
  const draw = (key, track, screen) => {
    if (!tiles.has(key)) tiles.set(key, createTile(key));
    const tile = tiles.get(key), c = tile.root.classList;
    show(tile, track);
    tile.letter.textContent = [...(self ? p.name || 'V' : name)][0].toUpperCase();
    tile.nameTag.textContent = screen ? `${name} · tela` : name;
    tile.muted.toggleAttribute('hidden', screen || p.isMicrophoneEnabled || (self && lent && !hush));
    tile.root.style.setProperty('--hue', HUES[[...p.identity].reduce((sum, x) => sum + x.charCodeAt(0), 0) % HUES.length]);
    c.toggle('screen', screen);
    c.toggle('mirror', self && !screen);
    c.toggle('speaking', !screen && p.isSpeaking);
    c.toggle('big', focus === key);
    const text = focus === key ? 'Voltar ao normal' : 'Expandir';
    tile.expand.title = text; tile.expand.setAttribute('aria-label', text);
    tile.expand.querySelector('use').setAttribute('href', focus === key ? '#i-shrink' : '#i-expand');
  };
  draw(p.identity, live(Track.Source.Camera), false);
  const screen = live(Track.Source.ScreenShare);
  if (screen) draw(p.identity + SCREEN, screen, true); else removeTile(p.identity + SCREEN);
}
function removeTile(key) {
  const tile = tiles.get(key);
  if (!tile) return;
  tile.track?.detach(tile.video);
  tile.root.remove();
  tiles.delete(key);
  if (focus === key) focus = null;
}

/* Redesenha tudo a partir do estado da sala; chamado a cada evento. */
function render() {
  const me = room?.localParticipant;
  const on = me ? { mic: micOn(), cam: me.isCameraEnabled } : want;
  for (const kind of ['mic', 'cam']) all(`[data-toggle=${kind}]`).forEach((b) => {
    b.setAttribute('aria-pressed', on[kind]);
    b.querySelector('use').setAttribute('href', on[kind] ? `#i-${kind}` : `#i-${kind}-off`);
  });
  if (!room) {
    $('previewOff').hidden = !!preview;
    return;
  }
  $('screen').setAttribute('aria-pressed', me.isScreenShareEnabled);
  $('screen').setAttribute('aria-label', me.isScreenShareEnabled ? 'Parar de mostrar a tela' : 'Mostrar tela');
  const helper = room.remoteParticipants.has('assistente');
  $('assistant').hidden = !assistantEnabled || arriving;
  $('assistant').setAttribute('aria-pressed', helper);
  label($('assistant'), helper ? 'Dispensar o Lango' : 'Chamar o Lango');
  if (!helper && listener) listener.stop();
  if (!helper) bot = { ...IDLE };
  listener?.sync(!micOn() || (borrow() && !headset && bot.estado === 'falando')); // sem fone, o celular ouviria o próprio Lango
  const people = [me, ...room.remoteParticipants.values()].filter((p) => p.identity !== 'assistente');
  paintLine(helper);
  const present = new Set(people.map((p) => p.identity));
  for (const key of [...tiles.keys()]) if (!present.has(key.replace(SCREEN, ''))) removeTile(key);
  people.forEach(paint);
  layout();
}

/* Maior tamanho em que n blocos cabem na área, sem espremer nem cortar o rosto. */
const GAP = 10;
function fit(n, W, H, ratios, min = 0, max = Infinity) {
  let best = { w: 0, h: 0, cols: 1 };
  for (const ratio of ratios) for (let cols = 1; cols <= n; cols++) {
    const rows = Math.ceil(n / cols);
    const w = Math.min((W - GAP * (cols - 1)) / cols, (H - GAP * (rows - 1)) / rows * ratio, max);
    if (w * w / ratio > best.w * best.h) best = { w, h: w / ratio, cols };
  }
  if (best.w >= min) return best;
  const cols = Math.max(1, Math.floor((W + GAP) / (min + GAP))), w = (W - GAP * (cols - 1)) / cols; // gente demais: rola
  return { w, h: w / ratios[0], cols };
}
function place(list, x0, W, y0, H, ratios, min, max) {
  if (!list.length) return;
  const { w, h, cols } = fit(list.length, W, H, ratios, min, max);
  const rows = Math.ceil(list.length / cols), top = y0 + Math.max(0, (H - rows * h - (rows - 1) * GAP) / 2);
  list.forEach((el, i) => {
    const row = Math.floor(i / cols), inRow = Math.min(cols, list.length - row * cols);
    const left = x0 + (W - inRow * w - (inRow - 1) * GAP) / 2 + (i % cols) * (w + GAP);
    Object.assign(el.style, { left: `${left}px`, top: `${top + row * (h + GAP)}px`, width: `${w}px`, height: `${h}px` });
    if (el.classList.contains('new')) requestAnimationFrame(() => el.classList.remove('new'));
  });
}
function layout() {
  const W = $('grid').clientWidth, H = $('grid').clientHeight;
  if (!W || !H) return;
  const list = [...tiles.values()].map((t) => t.root), narrow = W < 700;
  const big = list.filter((el) => el.classList.contains('big'));
  const screens = big.length ? big : list.filter((el) => el.classList.contains('screen')), others = list.filter((el) => !screens.includes(el));
  if (screens.length && narrow && !big.length) { // celular em pé: a tela em cima, na largura toda, e as pessoas embaixo
    const h = others.length ? Math.min(H * 0.55, (W * 9 / 16 + GAP) * screens.length - GAP) : H;
    place(screens, 0, W, 0, h, [16 / 9]);
    place(others, 0, W, h + GAP, H - h - GAP, [16 / 9, 4 / 3, 1, 3 / 4], 84);
  } else if (screens.length) { // a tela fica grande e as pessoas vão para o lado
    const side = !others.length ? 0 : narrow ? Math.min(110, H * 0.25) : Math.min(230, W * 0.2), g = side && GAP;
    place(screens, 0, narrow ? W : W - side - g, 0, narrow ? H - side - g : H, [16 / 9]);
    place(others, narrow ? 0 : W - side, narrow ? W : side, narrow ? H - side : 0, narrow ? side : H, [16 / 9, 4 / 3, 1]);
  } else if (type === 'voz') place(others, 0, W, 0, H, [1], narrow ? 104 : 130, 250);
  else place(others, 0, W, 0, H, narrow ? [16 / 9, 4 / 3, 1, 3 / 4] : [16 / 9, 4 / 3], narrow ? 140 : 200);
}
new ResizeObserver(layout).observe($('grid'));

function addMessage(name, text) {
  const li = document.createElement('li');
  const b = document.createElement('b');
  b.textContent = name;
  li.append(b, text);
  $('messages').append(li);
  li.scrollIntoView({ block: 'nearest' });
}

/* Reações: sobem do quadro de quem mandou. */
const calm = matchMedia('(prefers-reduced-motion: reduce)');
const EMOJIS = ['👏', '😂', '❤️', '😮', '👋', '🔥'];
function react(identity, emoji) {
  const tile = tiles.get(identity)?.root;
  if (!EMOJIS.includes(emoji) || !tile) return;
  for (const old of [...tile.querySelectorAll('.float')].slice(0, -15)) old.remove();
  for (let i = 0; i < (calm.matches ? 1 : 5); i++) { // com as animações do sistema desligadas, aparece um só e some
    const bit = document.createElement('span');
    bit.className = 'float'; bit.textContent = emoji;
    bit.style.left = `${calm.matches ? 45 : 22 + Math.random() * 50}%`; bit.style.animationDelay = `${i * 130}ms`;
    bit.style.setProperty('--dx', `${(Math.random() - 0.5) * 90}px`);
    setTimeout(() => bit.remove(), calm.matches ? 1500 : 2100 + i * 130); // não depende do fim da animação
    tile.append(bit);
  }
  lango.hop();
}

/* ---------- sala ---------- */
function createRoom() {
  const r = new Room({
    adaptiveStream: { pixelDensity: 'screen' }, // baixa só a qualidade que cabe no tamanho exibido, contando a densidade da tela
    dynacast: true, // não envia qualidades que ninguém está vendo
    audioCaptureDefaults: micOptions(),
    videoCaptureDefaults: CAMERA,
    publishDefaults: { videoEncoding: { maxBitrate: 2_500_000, maxFramerate: 30 }, stopMicTrackOnMute: phone },
  });
  const redraw = () => room === r && render();
  for (const e of ['TrackMuted', 'TrackUnmuted', 'TrackUnsubscribed', 'TrackUnpublished', 'LocalTrackPublished', 'LocalTrackUnpublished', 'ActiveSpeakersChanged'])
    r.on(RoomEvent[e], redraw);
  for (const e of ['ParticipantConnected', 'ParticipantDisconnected'])
    r.on(RoomEvent[e], () => { if (room === r) { render(); countStatus(); } });
  r.on(RoomEvent.TrackSubscribed, (track, _pub, p) => {
    if (track.kind === Track.Kind.Audio) $('audio').append(track.attach());
    if (p.identity === 'assistente') { botMeter?.cleanup(); botMeter = createAudioAnalyser(track); }
    redraw();
  });
  r.on(RoomEvent.TrackUnsubscribed, (track) => {
    if (track.kind === Track.Kind.Audio) track.detach().forEach((el) => el.remove());
  });
  r.on(RoomEvent.AudioPlaybackStatusChanged, () => {
    if (!r.canPlaybackAudio) {
      setStatus('Clique em qualquer lugar para ouvir a sala.');
      document.addEventListener('click', () => r.startAudio().then(countStatus), { once: true });
    }
  });
  r.on(RoomEvent.DataReceived, (bytes, from, _kind, topic) => {
    if (topic === 'assistente-estado' && from?.identity === 'assistente') return botState(JSON.parse(new TextDecoder().decode(bytes)));
    if (topic === 'reacao' && from) return react(from.identity, new TextDecoder().decode(bytes));
    if (topic !== 'chat' || !from) return;
    addMessage(from.name || 'Convidado', new TextDecoder().decode(bytes).slice(0, 1000));
    if ($('chat').hidden) { $('chatToggle').classList.add('new'); $('chatToggle').setAttribute('aria-label', 'Chat: mensagem nova'); }
  });
  r.on(RoomEvent.Reconnecting, () => setStatus('Conexão instável. Reconectando…'));
  r.on(RoomEvent.Reconnected, countStatus);
  r.on(RoomEvent.Disconnected, () => { if (!leaving && room === r) backToLobby('A conexão com a sala foi encerrada. Entre de novo.'); });
  return r;
}

function backToLobby(message) {
  listener?.stop();
  myMeter?.close(); myMeter = null;
  [...tiles.keys()].forEach(removeTile);
  lent = hush = false;
  $('audio').replaceChildren();
  room = null;
  want.mic = want.cam = false;
  $('call').hidden = true;
  $('lobby').hidden = false;
  $('joinError').textContent = message;
  render();
}

async function join(name) {
  await limits.catch(() => {});
  const res = await fetch('/api/entrar', { method: 'POST', body: JSON.stringify({ type, room: roomId, name }) });
  const data = await res.json();
  if (!res.ok) throw Object.assign(new Error(data.error), { friendly: true });
  token = data.token;
  const r = createRoom();
  await r.connect(data.url, data.token);
  room = r;
  const camera = preview; // a mesma câmera segue na chamada: fechar e reabrir em seguida às vezes a deixava sem imagem
  camera?.detach();
  preview = null;
  stopCheck();
  $('lobby').hidden = true;
  $('call').hidden = false;
  countStatus();
  render();
  r.startAudio().catch(() => {});
  for (const [on, enable] of [
    [want.mic && !(borrow() && direct), () => r.localParticipant.setMicrophoneEnabled(true)],
    [camera, () => r.localParticipant.publishTrack(camera, { source: Track.Source.Camera })],
  ]) if (on) try { await enable(); } catch (e) { setStatus(mediaMessage(e)); }
  if (room === r) render();
}

/* ---------- assistente ---------- */
const NO_SPEECH = 'Este navegador não conseguiu transcrever a sua voz. Abra a sala no Chrome ou escreva no chat começando com “Lango”.';
const IDLE = { estado: 'aguardando', texto: '', desde: 0 };
let bot = { ...IDLE };
let listener = null, mode = null; // null, 'conversa' ou 'pergunta'
let myMeter = null, myTrack = null, botMeter = null, voiceAt = 0, loud = 0, floor = 0.02, ducked = 0, guard = 1;

const micTrack = () => room?.localParticipant.getTrackPublication(Track.Source.Microphone)?.track?.mediaStreamTrack;
const publish = (topic, text) => room.localParticipant.publishData(new TextEncoder().encode(text), { reliable: true, topic });

/* O que o assistente diz agora ou acabou de dizer, para não confundir o eco com a sua voz. */
const spokenNow = () => (bot.estado === 'falando' || Date.now() - bot.desde < 1200 ? bot.texto : '');

function duck(on) {
  if (!!ducked === on) return;
  ducked = on ? Date.now() : 0;
  room?.remoteParticipants.get('assistente')?.setVolume(on ? 0.05 : 1);
}

function botState({ estado, texto }) {
  clearTimeout(ackTimer);
  if (estado === 'pensando') $('said').textContent = '';
  if (estado === 'falando') { $('said').textContent = texto; $('line').dataset.show = 'said'; }
  bot = { estado, texto: estado === 'falando' ? texto : bot.texto, desde: Date.now() };
  if (estado !== 'falando') duck(false);
  render();
}

function interrupt() {
  if (bot.estado === 'aguardando') return;
  bot = { ...bot, estado: 'aguardando', desde: Date.now() };
  lango.hop(); // leva um susto
  duck(true); // silencia já; o servidor corta em seguida
  setTimeout(() => duck(false), 500);
  publish('assistente-parar', '{}').catch(() => {});
  render();
}

let arriving = false;
function paintLine(helper) {
  $('line').hidden = !helper && !direct;
  document.body.classList.toggle('toque', borrow());
  $('line').classList.toggle('espera', !helper); // a sós, a ilha aparece antes de ele chegar
  if (!helper) {
    $('said').textContent = $('heard').textContent = '';
    $('lineState').textContent = arriving ? 'O Lango está chegando…' : 'O Lango não está aqui. Toque em “Chamar o Lango”.';
    return;
  }
  const muted = !micOn();
  $('talk').textContent = borrow() ? (mode ? 'Cancelar' : 'Falar') : mode === 'conversa' ? 'Pausar' : 'Conversar';
  $('talk').setAttribute('aria-pressed', !!mode);
  $('once').textContent = mode === 'pergunta' ? 'Cancelar pergunta' : 'Só uma pergunta';
  $('once').hidden = borrow() || mode === 'conversa' || bot.estado !== 'aguardando';
  $('cut').hidden = bot.estado === 'aguardando';
  $('lineState').textContent = mode && muted ? 'Seu microfone está mudo. Ligue para ele ouvir você.'
    : bot.estado === 'pensando' ? 'Pensando…'
      : bot.estado === 'falando' ? (mode !== 'conversa' ? 'Falando' : borrow() ? 'Falando. Toque em “Falar” para cortar.' : 'Falando. É só falar por cima para interromper.')
        : mode && quiet ? 'Não ouvi nada. Fale mais perto ou escreva no chat.'
          : mode ? (lent && !direct ? 'Ouvindo você. Os outros não ouvem enquanto isso.' : 'Ouvindo você. Pode falar.')
            : borrow() ? 'Toque em “Falar” e pergunte.' : 'Lango';
  lango.mood = bot.estado === 'pensando' ? 'pensando' : bot.estado === 'falando' ? 'falando' : mode && !muted ? 'ouvindo' : 'parado';
}

async function sendChat(text) {
  await publish('chat', text);
  addMessage('Você', text);
}

async function ask(texto, extra = { origem: 'chat' }) {
  await publish('assistente', JSON.stringify({ texto, ...extra }));
  clearTimeout(ackTimer);
  ackTimer = setTimeout(() => notice('O Lango ainda não confirmou. Ele pode estar terminando outra resposta.'), 8000);
}

async function transcribe(audio, lang) {
  const res = await fetch(`/api/ouvir?lingua=${lang}`, { method: 'POST', headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'audio/wav' }, body: audio });
  if (res.status === 429 || res.status === 502) { notice((await res.json()).error); return ''; } // passa: a conversa segue aberta
  if (!res.ok) throw new Error('ouvido');
  return (await res.json()).texto;
}

async function listen(kind) {
  const same = mode === kind;
  listener?.stop();
  if (same) return;
  if (!canListen && !ears) return setStatus(NO_SPEECH);
  if (borrow()) {
    interrupt();
    giveBack = room.localParticipant.isMicrophoneEnabled;
    if (giveBack) {
      await room.localParticipant.setMicrophoneEnabled(false); // para a captura e solta o aparelho
      await new Promise((r) => setTimeout(r, 350));
      if (!room) return;
    }
    lent = true; hush = quiet = false;
  } else if (!room.localParticipant.isMicrophoneEnabled) {
    await toggle('mic');
    if (!room?.localParticipant.isMicrophoneEnabled) return;
  }
  mode = kind;
  guard = 1;
  if (kind === 'pergunta') interrupt();
  const mine = listener = (useEars() ? createRecorder : createListener)({
    getTrack: borrow() ? () => null : micTrack, getSpoken: spokenNow, lang: $('lang').value, once: kind === 'pergunta' || borrow(),
    isSpeaking: () => bot.estado === 'falando', transcribe,
    onInterim(text) { $('line').dataset.show = 'heard'; $('heard').textContent = text; $('heard').className = 'draft'; },
    onVoice() { quiet = false; interrupt(); },
    onQuiet() { quiet = true; if (room) render(); },
    async onTurn({ texto, alternativas, confianca }) {
      $('line').dataset.show = 'heard';
      $('heard').textContent = texto;
      $('heard').className = '';
      if (isStop(texto) || !room) return; // “para”, “espera”: só interrompe
      try {
        await sendChat(texto);
        await ask(texto, { origem: 'voz', conversa: true, alternativas, confianca, transcricaoMs: voiceAt ? Date.now() - voiceAt : null });
      } catch { setStatus('A fala não foi enviada. Tente de novo.'); }
    },
    onStop(error) {
      if (listener !== mine) return;
      listener = null; mode = null;
      if (lent) {
        lent = false;
        if (giveBack && !hush) room?.localParticipant.setMicrophoneEnabled(true).catch((e) => setStatus(mediaMessage(e))).then(() => room && render());
      }
      duck(false);
      if (error) setStatus({
        'no-speech': 'Não ouvi nada. Toque em “Falar” e tente de novo.',
        'not-allowed': phone ? 'Toque em “Falar” para o Lango ouvir você. Se não funcionar, libere o microfone nas permissões do site.' : 'Libere o microfone no cadeado da barra de endereço para falar com o Lango.',
        'audio-capture': 'O navegador não encontrou o microfone.',
        network: NO_SPEECH, 'service-not-allowed': NO_SPEECH,
      }[error] ?? `A transcrição falhou (${error}). Escreva no chat começando com “Lango”.`);
      if (room) render();
    },
  });
  render();
}

/* 20 vezes por segundo: mede as vozes, dá voz ao Lango e baixa o volume dele assim que você começa a falar. */
let myLevel = 0, botLevel = 0, firm = 0;
setInterval(() => {
  micHint();
  if (!room) return;
  const track = room.localParticipant.isMicrophoneEnabled ? micTrack() : null;
  if (track !== myTrack) {
    myMeter?.close();
    myTrack = track ?? null;
    myMeter = track ? meter(new MediaStream([track])) : null;
  }
  myLevel = myMeter?.level() ?? 0;
  botLevel = bot.estado === 'falando' ? Math.min(1, (botMeter?.calculateVolume() ?? 0) * 2) : 0;
  // com os dois falando, o cancelador de eco abafa a sua voz: o limiar cai para baixar o assistente logo
  const over = mode === 'conversa' && bot.estado === 'falando' && !ducked;
  const voice = myLevel > (over ? Math.max(0.02, floor * 2.5) * guard : Math.max(0.06, floor * 3));
  if (voice) voiceAt = Date.now(); else floor += (myLevel - floor) * 0.05;
  loud = voice ? loud + 1 : 0;
  if (mode === 'conversa' && bot.estado === 'falando') {
    if (loud >= 2) duck(true);
    firm = myLevel > Math.max(0.12, floor * 5) * guard ? firm + 1 : Math.max(0, firm - 2);
    if (firm >= 8) { firm = 0; guard = Math.min(5, guard * 1.25); interrupt(); } // 0,4 s de voz firme: cala de vez, sem esperar o texto
    if (ducked && Date.now() - ducked > 1300) { duck(false); loud = 0; guard = Math.min(5, guard * 1.6); } // era ruído ou eco: fica menos sensível
  }
  if (bot.estado === 'falando') lango.voice(botLevel * 1.7);
}, 50);

const lango = createLango($('lineLango'), { branch: direct });
const lobbyLango = createLango($('lobbyLango'), { branch: direct });

/* O Lango veste a cor do idioma, e o cenário vira a ilha dele. */
function dress() {
  const place = MUNDO[$('lang').value] ?? MUNDO['pt-BR'];
  for (const l of [lango, lobbyLango]) l.color(place.cor);
  if (!direct) return;
  if (!$('scene').firstChild) $('scene').innerHTML = `<i class="sun"></i><i class="cloud"></i><i class="cloud"></i><i class="waves"></i><span id="air">${'<i></i>'.repeat(18)}</span>`;
  $('line').dataset.ar = place.ar;
  place.ceu.forEach((c, i) => $('line').style.setProperty(`--ceu${i + 1}`, c));
  const olds = $('scene').querySelectorAll('.far'), far = document.createElement('span');
  olds.forEach((old) => { old.classList.add('gone'); setTimeout(() => old.remove(), 900); }); // a ilha antiga vai embora e a nova chega
  far.className = olds.length ? 'far come' : 'far';
  far.innerHTML = islandSvg($('lang').value in MUNDO ? $('lang').value : 'pt-BR');
  $('scene').append(far);
}

/* ---------- eventos ---------- */
$('talk').onclick = () => listen('conversa');
$('once').onclick = () => listen('pergunta');
$('cut').onclick = interrupt;
$('emojis').append(...EMOJIS.map((e) => {
  const b = Object.assign(document.createElement('button'), { type: 'button', textContent: e });
  b.onclick = () => { publish('reacao', e).catch(() => {}); react(room.localParticipant.identity, e); };
  return b;
}));
$('react').onclick = () => { $('emojis').hidden = !$('emojis').hidden; $('react').setAttribute('aria-expanded', !$('emojis').hidden); };
document.addEventListener('click', (e) => { if (!e.target.closest('.pop')) { $('emojis').hidden = true; $('react').setAttribute('aria-expanded', false); } });
addEventListener('keydown', (e) => { if (e.key === 'Escape' && room && !document.querySelector('dialog[open]')) interrupt(); });
let moved;
$('lang').onchange = () => {
  dress(); lango.hop(); localStorage.setItem('idioma', $('lang').value); listener?.setLang($('lang').value);
  if (!direct || !room?.remoteParticipants.has('assistente')) return;
  interrupt(); // na conversa direta, ele se cala e cumprimenta na língua da ilha nova
  clearTimeout(moved);
  moved = setTimeout(() => { $('heard').textContent = ''; publish('assistente', JSON.stringify({ ola: $('lang').value })).catch(() => {}); }, 500);
};
/* No celular, os ajustes sobem para o topo e sobra espaço para os botões de todo dia. */
const small = matchMedia('(max-width: 820px)');
const arrange = () => { if (small.matches) document.querySelector('#call header').append($('settingsOpen')); else $('assistant').before($('settingsOpen')); };
small.onchange = arrange; arrange();
$('settingsOpen').onclick = async () => { $('settings').showModal(); await listMics().catch(() => {}); };
all('.micSelect').forEach((select) => {
  select.onchange = () => {
    micId = select.value;
    localStorage.setItem('microfone', micId);
    all('.micSelect').forEach((other) => { other.value = micId; });
    applyMic();
  };
});
all('.headset').forEach((box) => {
  box.checked = headset;
  box.onchange = () => {
    headset = box.checked;
    localStorage.setItem('fone', headset ? 'sim' : 'nao');
    all('.headset').forEach((other) => { other.checked = headset; });
    applyMic();
  };
});
$('consent').onclose = () => { if ($('consent').returnValue === 'ok') callAssistant('chamar'); };
async function callAssistant(action) {
  let ok = false;
  $('assistant').disabled = true;
  try {
    const res = await fetch('/api/assistente', { method: 'POST', body: JSON.stringify({ token, action }) });
    ok = res.ok;
    if (!ok) setStatus((await res.json()).error);
    else if (action === 'chamar' && !direct) { $('said').textContent = 'Cheguei! Toque no botão amarelo e fale comigo.'; $('line').dataset.show = 'said'; }
  } catch { setStatus('Não foi possível chamar o Lango.'); }
  $('assistant').disabled = false;
  return ok;
}
$('assistant').onclick = () => {
  if (room.remoteParticipants.has('assistente')) return callAssistant('dispensar');
  if (direct) return meetLango();
  $('consent').returnValue = '';
  $('consent').showModal();
};
all('[data-create]').forEach((b) => {
  b.onclick = () => {
    location.href = `/${b.dataset.create}/${newCode()}`;
  };
});
$('linkForm').onsubmit = (e) => {
  e.preventDefault();
  const m = $('link').value.trim().toLowerCase().match(LINK);
  if (m) location.href = `/${m[1]}/${m[2]}`;
  else $('linkError').textContent = 'Cole o link completo que você recebeu.';
};
/* Conversa direta: o Lango entra, cumprimenta no idioma da ilha e a escuta já fica aberta. */
async function meetLango() {
  arriving = true;
  countStatus();
  render();
  const called = await callAssistant('chamar');
  for (let i = 0; called && i < 50 && !room?.remoteParticipants.has('assistente'); i++) await new Promise((r) => setTimeout(r, 100));
  arriving = false;
  if (!room) return;
  render();
  if (!room.remoteParticipants.has('assistente')) return;
  $('said').textContent = '';
  await publish('assistente', JSON.stringify({ ola: $('lang').value }));
  if (!borrow()) await listen('conversa');
}
$('joinForm').onsubmit = async (e) => {
  e.preventDefault();
  const name = $('name').value.trim();
  if (!name) return;
  localStorage.setItem('nome', name);
  $('joinError').textContent = '';
  $('join').disabled = true;
  try { await join(name); if (direct) await meetLango(); } catch (err) {
    console.error(err);
    $('joinError').textContent = err.friendly ? err.message : 'Não foi possível conectar à sala. Tente de novo.';
  }
  $('join').disabled = false;
};
all('[data-toggle]').forEach((b) => { b.onclick = () => toggle(b.dataset.toggle); });
/* O que se perde quando a conexão aperta: em jogo e vídeo, um pouco da nitidez; em texto, a fluidez. */
const sound = { echoCancellation: false, noiseSuppression: false, autoGainControl: false };
const share = (width, height, frameRate, contentHint, maxBitrate, degradationPreference) => () => [
  { resolution: { width, height, frameRate }, contentHint, audio: sound, systemAudio: 'exclude', selfBrowserSurface: 'exclude' },
  // VP9 manda uma cópia só e comprime melhor; quem não aceita recebe em VP8
  { videoCodec: 'vp9', simulcast: false, backupCodec: true, screenShareEncoding: { maxBitrate, maxFramerate: frameRate }, degradationPreference },
];
const SHARE = {
  movimento: share(1920, 1080, 30, 'motion', 6_000_000, 'balanced'),
  texto: share(2560, 1440, 15, 'detail', 5_000_000, 'maintain-resolution'),
};
$('shareKind').value = localStorage.getItem('tela') === 'texto' ? 'texto' : 'movimento';
$('shareKind').onchange = () => localStorage.setItem('tela', $('shareKind').value);
$('screen').onclick = async () => {
  const me = room.localParticipant;
  try { await me.setScreenShareEnabled(!me.isScreenShareEnabled, ...SHARE[$('shareKind').value]()); } catch (e) {
    if (e.name !== 'NotAllowedError') setStatus('Não foi possível compartilhar a tela neste aparelho.');
  }
  render();
};
$('leave').onclick = async () => {
  leaving = true;
  await room.disconnect();
  location.href = '/';
};
$('copy').onclick = async () => {
  try {
    await navigator.clipboard.writeText(location.href);
    label($('copy'), 'Link copiado');
    setTimeout(() => label($('copy'), 'Copiar link'), 2000);
  } catch { prompt('Copie o link da sala:', location.href); }
};
const toggleChat = () => {
  $('chat').hidden = !$('chat').hidden;
  $('chatToggle').setAttribute('aria-expanded', !$('chat').hidden);
  $('chatToggle').setAttribute('aria-label', 'Chat');
  $('chatToggle').classList.remove('new');
  if (!$('chat').hidden) $('chatText').focus();
};
$('chatToggle').onclick = toggleChat;
$('chatClose').onclick = () => { toggleChat(); $('chatToggle').focus({ focusVisible: false }); };
$('chat').onkeydown = (e) => { if (e.key === 'Escape') { e.stopPropagation(); $('chatClose').click(); } };
$('chatForm').onsubmit = async (e) => {
  e.preventDefault();
  const text = $('chatText').value.trim();
  if (!text) return;
  try {
    await sendChat(text);
    $('chatText').value = '';
    const question = text.match(/^@?(?:assistente|assistant|lango|langu|l[ée]o)(?![\p{L}])[\s,:]*(.+)/isu)?.[1] ?? (direct ? text : null);
    if (question && room.remoteParticipants.has('assistente')) await ask(question);
  } catch { setStatus('A mensagem não foi enviada. Tente de novo.'); }
};

const limits = fetch('/api/limites').then((r) => r.json());
limits.then((l) => {
  assistantEnabled = l.assistente;
  ears = l.ouvido;
  if (useEars()) all('.transcreve').forEach((el) => { el.textContent = `na ${ears}`; });
  all('.registro').forEach((el) => { el.textContent = l.registra ? 'O que vocês disserem fica registrado no computador que hospeda o site.' : 'O site guarda só tempos e contagens, não o que foi dito.'; });
  $('lang').append(...l.idiomas.map((i) => new Option(i.rotulo, i.fala)));
  const saved = localStorage.getItem('idioma');
  if (l.idiomas.some((i) => i.fala === saved)) $('lang').value = saved;
  dress();
  render();
}).catch(() => {});
if (roomId) {
  listMics().catch(() => {});
  if (direct) { document.body.classList.add('direct'); createFly($('line'), () => lango); }
  if (type === 'voz') {
    document.body.classList.add('voice');
    all('[data-video-only]').forEach((el) => { el.hidden = true; });
  } else if (!navigator.mediaDevices?.getDisplayMedia) $('screen').hidden = true;
  $('lobbyTitle').textContent = direct ? 'Conversar com o Lango' : type === 'voz' ? 'Sala de voz' : 'Sala de vídeo';
  $('lobby').hidden = false;
  $('name').value = localStorage.getItem('nome') ?? '';
  (async () => {
    if (type === 'video') await toggle('cam');
    await toggle('mic');
  })();
} else {
  $('home').hidden = false;
  const homeLango = createLango($('homeLango'));
  createFly($('sea'), () => homeLango);
  $('whale').onclick = () => { $('whale').classList.remove('blow'); void $('whale').offsetWidth; $('whale').classList.add('blow'); };
  let here = localStorage.getItem('idioma') ?? 'pt-BR';
  const islands = new Map();
  /* O Lango viaja de barco: sai de onde está, contorna as outras ilhas e atraca ao lado da escolhida. */
  const sea = $('sea'), guide = $('guide');
  const at = { x: 0, y: 0 }; // onde o barco está, em pixels do mapa
  let side = -1, trip = 0, sailing = false, talkTimers = [];
  const box = (code) => { const b = islands.get(code), w = b.offsetWidth, h = b.offsetHeight; return { x: b.offsetLeft, y: b.offsetTop - h * 0.08, w, h }; };
  const pier = (code, s) => { const b = box(code); return { x: b.x + s * (b.w * 0.5 + guide.offsetWidth * 0.42), y: b.y + b.h * 0.36 }; };
  const curve = (a, c, b, t) => ({ x: (1 - t) ** 2 * a.x + 2 * t * (1 - t) * c.x + t * t * b.x, y: (1 - t) ** 2 * a.y + 2 * t * (1 - t) * c.y + t * t * b.y });
  const mix = (a, b, t) => ({ x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t });
  const setBoat = (p, tilt = 0) => {
    Object.assign(at, p);
    guide.style.transform = `translate(${p.x}px,${p.y}px) translate(-50%,-100%)`;
    $('boat').style.transform = `rotate(${tilt}deg)`;
  };
  /* Quanto um ponto atrapalha: em cima de outra ilha ou fora do mapa. */
  const crowd = (p, skip) => {
    const g = guide.offsetWidth, out = Math.max(0, g * 0.7 - p.x, p.x - sea.clientWidth + g * 0.7, g * 1.5 - p.y, p.y - sea.clientHeight + 6);
    let sum = out / g * 6;
    for (const code of islands.keys()) if (code !== skip) {
      const b = box(code);
      sum += Math.max(0, 1 - Math.hypot((p.x - b.x) / ((b.w + g) * 0.52), (p.y - g * 0.4 - b.y) / ((b.h + g) * 0.5)));
    }
    return sum;
  };
  const plan = (code) => {
    const from = { ...at };
    let best = null;
    for (const s of [-1, 1]) {
      const to = pier(code, s), dx = to.x - from.x, dy = to.y - from.y;
      for (const bend of [0, 0.15, -0.15, 0.3, -0.3, 0.5, -0.5, 0.75, -0.75]) {
        const mid = { x: from.x + dx / 2 - dy * bend, y: from.y + dy / 2 + dx * bend };
        let cost = crowd(to, code) * 6 + Math.abs(bend) * 0.8;
        for (let t = 0.15; t < 0.95; t += 0.1) cost += crowd(curve(from, mid, to, t));
        if (!best || cost < best.cost) best = { cost, side: s, from, mid, to };
      }
    }
    return best;
  };
  const wake = () => {
    const i = Object.assign(document.createElement('i'), { className: 'wake' });
    i.style.left = `${at.x}px`; i.style.top = `${at.y}px`;
    sea.append(i); setTimeout(() => i.remove(), 1100);
  };
  const greet = () => {
    const { oi } = MUNDO[here], bubble = $('bubble');
    bubble.textContent = oi; bubble.lang = here;
    const half = bubble.offsetWidth / 2 + 10; // o balão não sai da tela
    bubble.style.setProperty('--shift', `${Math.max(half, Math.min(sea.clientWidth - half, at.x)) - at.x}px`);
    talkTimers.forEach(clearTimeout);
    homeLango.hop(); homeLango.mood = 'falando'; homeLango.voice(0.7);
    talkTimers = [[350, () => homeLango.voice(0.2)], [600, () => homeLango.voice(0.6)], [1000, () => { homeLango.mood = 'parado'; }]].map(([ms, f]) => setTimeout(f, ms));
  };
  const arrive = () => {
    trip++; sailing = false;
    $('route').firstElementChild.setAttribute('d', '');
    setBoat(pier(here, side));
    homeLango.color(MUNDO[here].cor);
    greet();
  };
  const choose = (code) => {
    here = code;
    localStorage.setItem('idioma', code);
    islands.forEach((b, c) => b.setAttribute('aria-pressed', c === code));
    $('goLang').textContent = `em ${MUNDO[code].nome}`;
    $('card').style.setProperty('--c1', MUNDO[code].cor.main); $('card').style.setProperty('--c2', MUNDO[code].cor.dark);
    $('cardIsland').innerHTML = islandSvg(code);
    $('cardIsland').classList.remove('new'); void $('cardIsland').offsetWidth; $('cardIsland').classList.add('new');
  };
  const travel = (code) => {
    if (code === here) { if (!sailing) greet(); return; }
    choose(code);
    const { side: s, from, mid, to } = plan(code), mine = ++trip;
    side = s;
    if (calm.matches) return arrive();
    sailing = true;
    talkTimers.forEach(clearTimeout);
    homeLango.mood = 'ouvindo'; $('bubble').textContent = '';
    const time = Math.min(1700, 650 + Math.hypot(to.x - from.x, to.y - from.y) * 1.3), start = performance.now();
    let foam = 0, painted = false;
    const step = (now) => {
      if (mine !== trip) return; // mudou de ideia no caminho: a viagem nova parte daqui
      const k = Math.min(1, Math.max(0, (now - start) / time)), t = k < 0.5 ? 2 * k * k : 1 - (2 - 2 * k) ** 2 / 2;
      if (k === 1) {
        arrive();
        const b = islands.get(code);
        b.classList.add('land'); setTimeout(() => b.classList.remove('land'), 600);
        return;
      }
      const p = curve(from, mid, to, t), speed = Math.sin(k * Math.PI);
      setBoat({ x: p.x, y: p.y + Math.sin(now / 110) * 2 * speed }, Math.sign(to.x - from.x) * -5 * speed + Math.sin(now / 150) * 2.5 * speed);
      const c = mix(mid, to, t);
      $('route').firstElementChild.setAttribute('d', `M${p.x} ${p.y}Q${c.x} ${c.y} ${to.x} ${to.y}`);
      if (now - foam > 75) { foam = now; wake(); }
      if (!painted && k > 0.55) { painted = true; homeLango.color(MUNDO[code].cor); }
      requestAnimationFrame(step);
    };
    requestAnimationFrame(step);
  };
  limits.then((l) => {
    for (const { fala, rotulo } of l.idiomas) if (MUNDO[fala]) {
      const b = Object.assign(document.createElement('button'), { className: 'island', type: 'button', innerHTML: islandSvg(fala) });
      const tag = document.createElement('span');
      tag.textContent = rotulo; tag.lang = fala;
      b.append(tag);
      const { x, y, celular: [cx, cy] } = MUNDO[fala];
      for (const [k, v] of Object.entries({ x, y, cx, cy })) b.style.setProperty(`--${k}`, `${v}%`);
      b.onclick = () => travel(fala);
      islands.set(fala, b);
      $('sea').append(b);
    }
    $('sea').classList.toggle('full', islands.size > 7); // com todas as ilhas, a baleia muda de lugar
    $('goLango').hidden = !l.assistente;
    choose(islands.has(here) ? here : 'pt-BR');
    side = crowd(pier(here, -1), here) <= crowd(pier(here, 1), here) ? -1 : 1;
    new ResizeObserver(arrive).observe(sea); // também posiciona o barco na abertura
  }).catch(() => {});
  $('goLango').onclick = () => { location.href = '/lango'; };
  if (location.pathname !== '/') $('linkError').textContent = 'Este link de sala não é válido.';
  limits.then((l) => {
    $('maxVideo').textContent = `até ${l.video} pessoas`;
    $('maxVoz').textContent = `até ${l.voz} pessoas`;
  }).catch(() => {});
}
