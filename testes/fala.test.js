import test from 'node:test';
import assert from 'node:assert/strict';
import { isEcho, isStop, joinTurn, pauseFor } from '../public/fala.js';

test('fala: eco, comandos de parar, pausa e leituras alternativas', () => {
  const dizendo = 'O Arizona é famoso pelo Grand Canyon e pelas paisagens do deserto.';
  assert.ok(isEcho('famoso pelo grand canyon', dizendo));
  assert.ok(isEcho('e pelas paisagens no deserto', dizendo));
  assert.ok(!isEcho('qual é a capital da França', dizendo));
  assert.ok(!isEcho('para', 'Isso serve para tudo.')); // comando vale mesmo que a palavra apareça na resposta
  assert.ok(isEcho('手伝い', 'どのようにお手伝いしましょうか'));
  assert.ok(isStop('Espera aí!') && isStop('Стой') && isStop('ストップ') && !isStop('para que serve isso'));
  assert.ok(pauseFor('eu trabalho com') > pauseFor('eu trabalho com dados'));
  assert.deepEqual(joinTurn([{ options: ['uso o', 'uso'], confidence: 0.9 }, { options: ['chá de GPT', 'ChatGPT'], confidence: 0.6 }]),
    { texto: 'uso o chá de GPT', alternativas: ['uso ChatGPT', 'uso o chá de GPT'].slice(0, 1), confianca: 0.6 });
  assert.equal(joinTurn([{ options: ['assistente por favor', 'assistente por favor me conta uma história de terror'], confidence: 0.8 }]).texto,
    'assistente por favor me conta uma história de terror'); // leitura principal cortada
});
