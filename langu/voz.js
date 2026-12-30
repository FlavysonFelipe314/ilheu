// A voz do Langu: um único processo gera o áudio, um pedido por vez.
import { spawn } from 'node:child_process';
import { createInterface } from 'node:readline';
import { fileURLToPath } from 'node:url';

export const RATE = 22050;
export const plain = (text) => text.replace(/<\/?[a-z]{2}>/gi, '');

/* Guarda no histórico só a parte da resposta que chegou a ser ouvida, sem deixar marca de idioma aberta. */
export function cutReply(reply, fraction) {
  const cut = reply.slice(0, Math.floor(reply.length * Math.min(1, Math.max(0, fraction)))).replace(/<[^>]*$/, '').replace(/\S*$/, '').trimEnd();
  if (!plain(cut).trim()) return '';
  const last = [...cut.matchAll(/<(\/?)([a-z]{2})>/gi)].at(-1);
  return `${cut}…${last && !last[1] ? `</${last[2]}>` : ''}`;
}

/* O modelo às vezes copia o formato das mensagens e começa com “Ana:”, ou leva o “visse” do português para outro idioma. */
export function limpar(reply, nome) {
  const n = nome.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  return reply.replace(new RegExp(`^(\\s*(?:<[a-z]{2}>)?)\\s*(?:${n}|Langu)\\s*:\\s*`, 'i'), '$1')
    .replace(/<([a-z]{2})>.*?<\/\1>/gis, (trecho) => trecho.replace(/,\s*(?:visse|oxente)\s*([?!.,])/gi, (_, fim) => (fim === ',' ? ',' : '.')).replace(/([>.!?]\s*)oxente[,!]\s*/gi, '$1'));
}

/* onAudio recebe cada frase assim que fica pronta. */
export function createVoice({ python, voices } = {}) {
  const local = (f) => fileURLToPath(new URL(f, import.meta.url));
  const modelo = (f) => fileURLToPath(new URL(`../${f}`, import.meta.url));
  let child, waiting = [];
  function start() {
    const mine = child = python
      ? spawn(python, [local('voz.py'), ...Object.entries(voices).map(([c, f]) => `${c}=${modelo(f)}`)])
      : spawn('powershell', ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', local('voz.ps1')]);
    const fail = (e) => {
      if (child !== mine) return;
      child = null;
      waiting.splice(0).forEach((w) => w.reject(e));
    };
    mine.on('error', fail);
    mine.on('exit', () => fail(new Error('O gerador de voz foi encerrado')));
    mine.stdin.on('error', () => {});
    mine.stderr.on('data', (d) => console.error('Voz:', String(d).trim()));
    createInterface({ input: mine.stdout }).on('line', (l) => {
      if (l) waiting[0]?.onAudio(Buffer.from(l, 'base64')); else waiting.shift()?.resolve();
    });
  }
  return {
    warm: () => { if (!child) start(); },
    say: (text, onAudio) => new Promise((resolve, reject) => {
      if (!child) start();
      waiting.push({ onAudio, resolve, reject });
      child.stdin.write(Buffer.from(python ? text : plain(text)).toString('base64') + '\n');
    }),
  };
}
