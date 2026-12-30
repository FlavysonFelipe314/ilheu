import test from 'node:test';
import assert from 'node:assert/strict';

/* Reconhecimento de fala de mentira, com o comportamento do Chrome no Android. */
const abertos = [];
globalThis.webkitSpeechRecognition = class {
  start(track) { this.track = track; abertos.push(this); }
  stop() { this.onend(); }
  abort() {}
  ouvir(...textos) { this.onresult({ results: textos.map((t) => Object.assign([{ transcript: t, confidence: 0 }], { isFinal: true })) }); }
};
const { createListener, mergeDraft } = await import('../public/fala.js');
const espera = (ms) => new Promise((r) => setTimeout(r, ms));

test('celular: repetições do serviço viram uma frase só', () => {
  assert.equal(mergeDraft(['quero', 'quero pedir', 'quero pedir um café']), 'quero pedir um café');
  assert.equal(mergeDraft(['quero pedir', 'um café']), 'quero pedir um café');
  assert.equal(mergeDraft(['hello there', 'there']), 'hello there');
});

test('celular: ouve uma frase por vez, envia uma vez só e se cala enquanto o Lango fala', async () => {
  const turnos = [];
  let quieto = 0, fim = null;
  const l = createListener({ simple: true, getTrack: () => null, getSpoken: () => '', lang: 'pt-BR', onInterim() {}, onVoice() {}, onTurn: (t) => turnos.push(t.texto), onStop: (e) => { fim = e; }, onQuiet: () => { quieto++; } });
  const primeiro = abertos.at(-1);
  assert.equal(primeiro.continuous, false);
  assert.equal(primeiro.track, undefined); // sem faixa da chamada: o aparelho entrega o microfone direto
  primeiro.ouvir('me conta', 'me conta uma história');
  primeiro.onend();
  await espera(500);
  assert.deepEqual(turnos, ['me conta uma história']);
  const segundo = abertos.at(-1);
  assert.notEqual(segundo, primeiro); // reabriu sozinho
  l.sync(true);
  segundo.ouvir('voz do próprio Lango');
  await espera(400);
  assert.equal(turnos.length, 1);
  l.sync(false);
  for (let i = 0; i < 3; i++) { abertos.at(-1).onerror({ error: 'no-speech' }); abertos.at(-1).onend(); await espera(280); }
  assert.equal(quieto, 1);
  assert.equal(fim, null);
  l.stop();
});
