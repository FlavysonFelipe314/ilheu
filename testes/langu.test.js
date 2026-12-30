import test from 'node:test';
import assert from 'node:assert/strict';
import { readVoices } from '../langu/idiomas.js';
import { createTelemetry } from '../langu/telemetria.js';
import { cutReply } from '../langu/voz.js';

test('idiomas: só entram os que têm arquivo de voz', () => {
  assert.deepEqual(readVoices({}), { pt: null });
  assert.deepEqual(readVoices({ VOZ_PYTHON: 'p', VOZ_MODELO: 'a.onnx', VOZ_MODELO_RU: 'nao-existe.onnx', VOZ_MODELO_IT: 'package.json' }),
    { pt: 'a.onnx', it: 'package.json' });
});

test('interrupção: o histórico guarda só o que foi ouvido', () => {
  assert.equal(cutReply('Um dois três quatro', 0.5), 'Um dois…');
  assert.equal(cutReply('<en>Nice to meet you</en> amigo', 0.5), '<en>Nice to…</en>');
  assert.equal(cutReply('<en>Nice</en>', 0.2), '');
});

test('registro: sem pasta, o que foi dito nunca é escrito', async (t) => {
  const linhas = [];
  t.mock.method(console, 'log', (...a) => linhas.push(a.join(' ')));
  const telemetria = await createTelemetry(null);
  telemetria.record({ hora: 'h', sala: 'voz:segredo', pessoa: 'Ana', pergunta: 'segredo', alternativas: ['segredo'], resposta: 'segredo', llmMs: 900 });
  assert.match(linhas[0], /"llmMs":900/);
  assert.doesNotMatch(linhas[0], /segredo|Ana/);
  assert.deepEqual(telemetria.recent(), []);
});
