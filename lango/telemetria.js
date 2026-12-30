// Mede cada pergunta feita ao Lango. Com pasta, guarda tudo (com o texto) em um arquivo por dia.
// Sem pasta, que é o padrão, só escreve tempos e contagens no registro do serviço, nunca o que foi dito.
import { appendFile, mkdir, readdir, readFile } from 'node:fs/promises';

const MAX = 200;
const PESSOAL = ['sala', 'pessoa', 'pergunta', 'alternativas', 'resposta'];

export async function createTelemetry(dir) {
  if (!dir) return {
    recent: () => [],
    record: (item) => console.log('Lango:', JSON.stringify(Object.fromEntries(Object.entries(item).filter(([k]) => !PESSOAL.includes(k))))),
  };
  await mkdir(dir, { recursive: true });
  const items = [];
  const files = (await readdir(dir)).filter((f) => f.endsWith('.jsonl')).sort().slice(-7);
  for (const file of files) {
    for (const line of (await readFile(new URL(file, dir), 'utf8')).split('\n')) {
      try { if (line) items.push(JSON.parse(line)); } catch { /* linha incompleta: ignora */ }
    }
  }
  items.splice(0, Math.max(0, items.length - MAX));
  let writing = Promise.resolve();
  return {
    recent: () => items,
    record(item) {
      items.push(item);
      if (items.length > MAX) items.shift();
      const file = new URL(`${item.hora.slice(0, 10)}.jsonl`, dir);
      writing = writing.then(() => appendFile(file, JSON.stringify(item) + '\n')).catch((e) => console.error('Telemetria:', e.message));
      return writing;
    },
  };
}
