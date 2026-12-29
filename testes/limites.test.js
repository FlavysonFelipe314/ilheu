import test from 'node:test';
import assert from 'node:assert/strict';
import { enderecoDe, janela } from '../servidor/limites.js';

test('limites: conta por pessoa e libera na janela seguinte', (t) => {
  t.mock.timers.enable({ apis: ['Date'] });
  const pode = janela(2, 1000);
  assert.deepEqual([pode('a'), pode('a'), pode('a'), pode('b')], [true, true, false, true]);
  t.mock.timers.tick(1000);
  assert.equal(pode('a'), true);
});

test('limites: o cabeçalho de endereço só vale atrás do proxy', () => {
  const req = { headers: { 'cf-connecting-ip': '1.1.1.1', 'x-forwarded-for': '9.9.9.9, 2.2.2.2' }, socket: { remoteAddress: '10.0.0.1' } };
  assert.equal(enderecoDe(req, false), '10.0.0.1');
  assert.equal(enderecoDe(req, true), '1.1.1.1');
  delete req.headers['cf-connecting-ip'];
  assert.equal(enderecoDe(req, true), '2.2.2.2');
});
