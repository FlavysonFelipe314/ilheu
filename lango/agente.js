// O Lango na sala: entra como participante, entende a fala transcrita, responde com voz e aceita interrupção.
import { AccessToken, TrackSource as Grant } from 'livekit-server-sdk';
import { AudioFrame, AudioSource, LocalAudioTrack, Room, RoomEvent, TrackPublishOptions, TrackSource } from '@livekit/rtc-node';
import { IDIOMAS } from './idiomas.js';
import { CANSADO, CHEGADA, OLA, buildPrompt } from './personalidade.js';
import { RATE, createVoice, cutReply, plain, limpar } from './voz.js';
import { janela } from '../servidor/limites.js';

export const IDENTITY = 'assistente';

export function createAssistant(config, { model, ollama, chave, salas, perguntasDia, perguntasMinuto, voice, telemetry }) {
  const active = new Map(); // sala -> promessa de conexão
  const states = new Map(); // sala -> função que devolve o estado atual
  const cabeNoDia = janela(perguntasDia, 86400000), cabeNoMinuto = janela(perguntasMinuto, 60000);
  const { warm, say } = createVoice(voice);
  warm(); // carregar as vozes leva segundos: melhor com o site ligando do que na primeira conversa
  const codes = Object.keys(voice.voices);
  const PROMPT = buildPrompt(codes);

  async function think(history, stop) {
    const res = await fetch(`${ollama}/api/chat`, {
      method: 'POST',
      headers: chave ? { Authorization: `Bearer ${chave}` } : {},
      signal: AbortSignal.any([AbortSignal.timeout(30000), stop]),
      body: JSON.stringify({ model, stream: false, think: false, messages: [{ role: 'system', content: PROMPT }, ...history] }),
    });
    if (!res.ok) throw new Error(`Ollama respondeu ${res.status}`);
    const data = await res.json();
    const reply = data.message.content.replace(/^\s*(?:assistente|l[ée]o)\s*:\s*/i, '').trim();
    if (!reply) throw new Error('O modelo devolveu uma resposta vazia');
    return {
      reply,
      modeloMs: Math.round((data.total_duration ?? 0) / 1e6), // tempo dentro do Ollama; o resto é rede
      tokensEntrada: data.prompt_eval_count ?? 0,
      tokensSaida: data.eval_count ?? 0,
    };
  }

  async function connect(name) {
    const token = new AccessToken(config.key, config.secret, { identity: IDENTITY, name: 'Lango', ttl: '10m' });
    token.addGrant({ room: name, roomJoin: true, canPublish: true, canPublishData: true, canSubscribe: true, canPublishSources: [Grant.MICROPHONE] });
    const room = new Room();
    const source = new AudioSource(RATE, 1, 1000);
    const history = [];
    const turns = new Set(); // perguntas na fila, incluindo a que está sendo respondida
    let queue = Promise.resolve(), closed = false, current = null, state = 'aguardando';

    const send = (topic, text) =>
      room.localParticipant.publishData(new TextEncoder().encode(text), { reliable: true, topic });

    /* Conta a todos em que ponto o assistente está; a tela e a interrupção dependem disso. */
    const tell = (estado, texto = '') => {
      state = estado;
      if (closed) return;
      return send('assistente-estado', JSON.stringify({ estado, texto })).catch(() => {});
    };

    /* Quem está conversando pode cortar a resposta atual e as próprias perguntas que ainda esperam. */
    function interrupt(identity) {
      if (current && !current.stop.signal.aborted) {
        current.heardMs = Math.max(0, current.sentMs - source.queuedDuration);
        source.clearQueue();
      }
      for (const turn of turns) if (turn === current || turn.identity === identity) turn.stop.abort();
    }

    async function play(pcm, turn) {
      const samples = new Int16Array(pcm.buffer.slice(pcm.byteOffset, pcm.byteOffset + (pcm.length & ~1)));
      const step = RATE / 50; // quadros de 20 ms
      for (let i = 0; i < samples.length && !closed && !turn.stop.signal.aborted; i += step) {
        const part = new Int16Array(step);
        part.set(samples.subarray(i, i + step));
        await source.captureFrame(new AudioFrame(part, RATE, 1, step));
        turn.sentMs += 20;
      }
    }

    async function speak(text, turn) {
      const { item, stop: { signal } } = turn;
      const t0 = Date.now();
      let playing = Promise.resolve(), bytes = 0;
      const stopped = new Promise((resolve) => signal.addEventListener('abort', resolve, { once: true }));
      const made = say(text, (pcm) => {
        if (signal.aborted) return;
        if (!bytes) { item.vozMs = Date.now() - t0; tell('falando', plain(text)); }
        bytes += pcm.length;
        playing = playing.then(() => play(pcm, turn));
        playing.catch(() => {}); // o erro é tratado no await abaixo
      });
      made.catch(() => {});
      await Promise.race([made, stopped]);
      item.vozTotalMs = Date.now() - t0;
      item.audioMs = Math.round(bytes / 2 / RATE * 1000);
      await playing;
      if (!closed && bytes && !signal.aborted) await source.waitForPlayout();
    }

    async function answer(turn) {
      const { item, stop: { signal } } = turn;
      if (signal.aborted) return turn.ola || telemetry.record({ ...item, interrompida: true });
      current = turn;
      item.esperaMs = Date.now() - Date.parse(item.hora);
      const outras = item.alternativas?.length ? ` [outras leituras da fala: ${item.alternativas.join(' | ')}]` : '';
      if (!turn.ola) history.push({ role: 'user', content: `${item.pessoa}: ${item.pergunta}${outras}` });
      history.splice(0, Math.max(0, history.length - 20));
      const t0 = Date.now();
      let entry = null;
      try {
        await tell('pensando', item.pergunta); // confirma a todos o que foi recebido
        const { reply: bruta, ...usage } = turn.ola ? { reply: turn.ola } : await think(history, signal);
        const reply = turn.ola ? bruta : limpar(bruta, item.pessoa);
        Object.assign(item, usage, { llmMs: Date.now() - t0, resposta: plain(reply), idiomas: [...new Set([...reply.matchAll(/<([a-z]{2})>/gi)].map((m) => m[1].toLowerCase()))] });
        if (closed) throw new Error('O assistente saiu da sala antes de responder');
        if (signal.aborted) throw signal.reason;
        entry = { role: 'assistant', content: reply };
        history.push(entry);
        await send('chat', item.resposta);
        await speak(reply, turn);
      } catch (e) {
        if (!signal.aborted) {
          item.erro = e.message;
          console.error('Assistente:', e.message);
          if (!closed) await send('chat', 'Não consegui responder agora. Tente de novo em instantes.').catch(() => {});
        }
      } finally {
        if (signal.aborted) {
          item.interrompida = true;
          item.ouvidoMs = Math.round(turn.heardMs ?? 0);
          if (entry) {
            entry.content = cutReply(entry.content, item.audioMs ? item.ouvidoMs / item.audioMs : 0);
            if (!entry.content) history.splice(history.indexOf(entry), 1);
          }
        }
        current = null;
        tell('aguardando');
        if (!turn.ola) telemetry.record(item);
      }
    }

    let ilha = null; // idioma do último cumprimento
    room.on(RoomEvent.DataReceived, (bytes, from, _kind, topic) => {
      if (!from) return;
      if (topic === 'assistente-parar') return interrupt(from.identity);
      if (topic !== 'assistente') return;
      let data;
      try { data = JSON.parse(new TextDecoder().decode(bytes)); } catch { return; }
      const enqueue = (turn) => {
        turns.add(turn);
        queue = queue.then(() => answer(turn)).finally(() => { turns.delete(turn); });
      };
      const base = { identity: from.identity, stop: new AbortController(), sentMs: 0, heardMs: null };
      if (data?.ola) { // cumprimenta ao chegar e a cada troca de ilha, só quando está a sós com a pessoa
        const lingua = codes.find((c) => IDIOMAS[c].fala === data.ola) ?? 'pt', primeira = !history.length && !turns.size;
        if (lingua === ilha || (!primeira && room.remoteParticipants.size !== 1)) return;
        ilha = lingua;
        interrupt(from.identity);
        enqueue({ ...base, ola: (primeira ? OLA : CHEGADA)[lingua], item: { hora: new Date().toISOString() } });
        return;
      }
      const pergunta = String(data?.texto ?? '').trim().slice(0, 1000);
      if (!pergunta) return;
      const ms = data.transcricaoMs;
      const alternativas = (Array.isArray(data.alternativas) ? data.alternativas : [])
        .slice(0, 2).map((a) => String(a).trim().slice(0, 1000)).filter((a) => a && a !== pergunta);
      const item = {
        hora: new Date().toISOString(), sala: name, pessoa: from.name || 'Convidado', modelo: model,
        origem: data.origem === 'voz' ? 'voz' : 'chat', pergunta,
        transcricaoMs: Number.isFinite(ms) && ms >= 0 && ms < 60000 ? Math.round(ms) : null,
        ...(alternativas.length && { alternativas }),
        ...(Number.isFinite(data.confianca) && { confianca: Math.round(data.confianca * 100) / 100 }),
      };
      if (data.conversa) interrupt(from.identity); // na conversa contínua, a fala nova vale mais que a resposta antiga
      if ([...turns].filter((t) => !t.stop.signal.aborted).length >= 3) return telemetry.record({ ...item, erro: 'Fila cheia: pergunta descartada' });
      if (!cabeNoMinuto(name)) return telemetry.record({ ...item, erro: 'Muitas perguntas por minuto: descartada' });
      if (!cabeNoDia()) {
        telemetry.record({ ...item, erro: 'Limite de perguntas do dia' });
        return enqueue({ ...base, ola: CANSADO, item });
      }
      enqueue({ ...base, item });
    });
    room.on(RoomEvent.ParticipantDisconnected, () => { if (!room.remoteParticipants.size) room.disconnect(); });
    room.on(RoomEvent.Disconnected, () => { closed = true; active.delete(name); states.delete(name); });

    await room.connect(config.internalUrl.replace(/^http/, 'ws'), await token.toJwt(), { autoSubscribe: false, dynacast: false });
    const options = new TrackPublishOptions();
    options.source = TrackSource.SOURCE_MICROPHONE;
    await room.localParticipant.publishTrack(LocalAudioTrack.createAudioTrack('voz', source), options);
    states.set(name, () => state);
    return room;
  }

  return {
    idiomas: codes.map((c) => ({ rotulo: IDIOMAS[c].rotulo, fala: IDIOMAS[c].fala })),
    presente: (name) => states.has(name),
    report: () => ({ modelo: model, salas: [...states].map(([sala, get]) => ({ sala, estado: get() })), perguntas: telemetry.recent() }),
    async call(name) {
      warm();
      if (!active.has(name) && active.size >= salas) throw Object.assign(new Error('Limite de salas do Lango'), { lotado: true });
      if (!active.has(name)) active.set(name, connect(name));
      try { await active.get(name); } catch (e) { active.delete(name); throw e; }
    },
    async dismiss(name) { await (await active.get(name))?.disconnect(); active.delete(name); },
  };
}
