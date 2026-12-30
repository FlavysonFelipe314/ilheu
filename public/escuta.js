// Escuta pelo microfone da própria chamada, que já vem sem eco. O servidor transforma cada fala em texto.
import { isEcho } from '/fala.js';

/* Decide quando a pessoa começou e terminou de falar, só pelo volume. alto: o Lango está pensando ou falando, então eco e barulho não podem contar. */
export function createDetector({ silencio = 750, maximo = 25000 } = {}) {
  let piso = 0.006, falando = false, firme = 0, quieto = 0, total = 0, voz = 0, avisou = false;
  return {
    push(volume, ms, alto = false) {
      const corte = alto ? Math.max(0.035, piso * 5) : Math.max(0.014, piso * 3);
      if (!falando) {
        if (volume > corte) firme += ms; else { firme = Math.max(0, firme - ms * 2); piso += (volume - piso) * (volume < piso ? 0.2 : 0.02); }
        if (firme < 90) return null;
        falando = true; quieto = 0; total = voz = firme; firme = 0; avisou = false;
        return 'inicio';
      }
      total += ms;
      if (volume > corte * 0.55) { voz += ms; quieto = 0; } else quieto += ms;
      if (quieto >= silencio || total >= maximo) {
        falando = false;
        return voz >= 240 ? 'fim' : 'ruido';
      }
      if (!avisou && voz >= (alto ? 320 : 200)) { avisou = true; return 'voz'; } // é fala mesmo, não um estalo
      return null;
    },
  };
}

/* Áudio em WAV mono de 16 bits, a partir dos blocos gravados. */
export function wav(blocos, taxa) {
  const n = blocos.reduce((soma, b) => soma + b.length, 0), v = new DataView(new ArrayBuffer(44 + n * 2));
  const texto = (p, s) => [...s].forEach((c, i) => v.setUint8(p + i, c.charCodeAt(0)));
  texto(0, 'RIFF'); v.setUint32(4, 36 + n * 2, true); texto(8, 'WAVEfmt '); v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, 1, true);
  v.setUint32(24, taxa, true); v.setUint32(28, taxa * 2, true); v.setUint16(32, 2, true); v.setUint16(34, 16, true); texto(36, 'data'); v.setUint32(40, n * 2, true);
  let p = 44;
  for (const b of blocos) for (const x of b) { v.setInt16(p, Math.max(-1, Math.min(1, x)) * 32767, true); p += 2; }
  return v.buffer;
}

/* Mesma forma de createListener. transcribe(wav, idioma) devolve o texto; isSpeaking() diz se o Lango está pensando ou falando. */
export function createRecorder({ getTrack, getSpoken, isSpeaking, lang, once = false, transcribe, onInterim, onVoice, onTurn, onStop }) {
  let active = true, paused = false, track = null, ctx = null, opening = 0, sending = Promise.resolve();

  function close() {
    opening++;
    ctx?.close().catch(() => {});
    ctx = track = null;
  }
  async function open() {
    close();
    track = getTrack();
    if (!active || paused || !track) return;
    const mine = opening;
    let here;
    try { here = new AudioContext({ sampleRate: 16000 }); here.createMediaStreamSource(new MediaStream([track])).disconnect(); }
    catch { here?.close(); here = new AudioContext(); } // o Firefox não converte a taxa do microfone
    ctx = here;
    try { await here.audioWorklet.addModule('/captura.js'); } catch { if (mine === opening) stop('audio-capture'); return; }
    if (mine !== opening) return;
    here.resume();
    const node = new AudioWorkletNode(here, 'captura', { numberOfOutputs: 0 }), ms = 512 / here.sampleRate * 1000;
    const detector = createDetector();
    let blocks = [], recording = false, spoken = '';
    node.port.onmessage = ({ data }) => {
      if (mine !== opening) return;
      blocks.push(data);
      const what = detector.push(Math.sqrt(data.reduce((s, x) => s + x * x, 0) / data.length), ms, isSpeaking());
      if (what === 'inicio') { recording = true; spoken = getSpoken(); }
      if (what === 'voz') { onVoice(); onInterim('…'); }
      if (!recording) { if (blocks.length * ms > 400) blocks.shift(); return; } // guarda o começo da primeira palavra
      if (what !== 'fim' && what !== 'ruido') return;
      const speech = blocks, before = spoken;
      recording = false; blocks = [];
      if (what === 'fim') sending = sending.then(() => send(wav(speech, here.sampleRate), before));
    };
    here.createMediaStreamSource(new MediaStream([track])).connect(node);
  }
  async function send(audio, spoken) {
    if (!active) return;
    let text;
    try { text = (await transcribe(audio, lang)).trim(); } catch (e) { return stop(e.message); }
    if (!active) return;
    if (!text || (spoken && isEcho(text, spoken))) return onInterim('');
    if (once) stop();
    onTurn({ texto: text, alternativas: [], confianca: null });
  }
  function stop(error = null) {
    if (!active) return;
    active = false;
    close();
    onStop(error);
  }
  open();
  return {
    stop,
    setLang(value) { lang = value; },
    sync(muted) { if (active && (muted !== paused || (!muted && getTrack() !== track))) { paused = muted; open(); } },
  };
}
