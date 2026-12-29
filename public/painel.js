const $ = (id) => document.getElementById(id);
const STAGES = [
  ['transcricaoMs', 'Da fala até o envio (navegador)', 'var(--s1)'],
  ['esperaMs', 'Espera na fila', 'var(--s2)'],
  ['llmMs', 'LLM (modelo + rede)', 'var(--s3)'],
  ['vozMs', 'Preparar a voz', 'var(--s4)'],
];
const el = (tag, props = {}, ...children) => { const e = Object.assign(document.createElement(tag), props); e.append(...children); return e; };
const num = (n, d = 0) => n.toLocaleString('pt-BR', { minimumFractionDigits: d, maximumFractionDigits: d });
const time = (ms) => ms == null ? '–' : ms < 1000 ? `${num(ms)} ms` : `${num(ms / 1000, 1)} s`;
const total = (q) => STAGES.reduce((sum, [k]) => sum + (q[k] ?? 0), 0);
const median = (list) => {
  if (!list.length) return null;
  const s = [...list].sort((a, b) => a - b), m = s.length >> 1;
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
};

$('legend').append(...STAGES.map(([, label, color]) => {
  const swatch = el('i'); swatch.style.background = color;
  return el('li', {}, swatch, label);
}));

function details(q) {
  return [
    ...STAGES.map(([k, label]) => `${label}: ${time(q[k])}`),
    `Dentro da LLM: ${time(q.modeloMs)} no modelo e ${time(Math.max(0, q.llmMs - q.modeloMs))} de rede`,
    `Áudio falado: ${time(q.interrompida ? q.ouvidoMs : q.audioMs)}${q.interrompida ? ` de ${time(q.audioMs)}, interrompido` : ''}`,
    ...(q.confianca ? [`Certeza da transcrição: ${num(q.confianca * 100)}%`] : []),
    ...(q.alternativas ? [`Outras leituras: ${q.alternativas.join(' | ')}`] : []),
  ].join('\n');
}
function showTip(q, x, y) {
  const tip = $('tip');
  tip.textContent = details(q);
  tip.hidden = false;
  tip.style.left = `${Math.min(x + 14, innerWidth - tip.offsetWidth - 8)}px`;
  tip.style.top = `${Math.min(y + 14, innerHeight - tip.offsetHeight - 8)}px`;
}

function bar(q, max) {
  const track = el('div', { className: 'track' });
  for (const [k, , color] of STAGES) if (q[k]) {
    const part = el('i');
    part.style.background = color;
    part.style.width = `${q[k] / max * 100}%`;
    track.append(part);
  }
  const row = el('div', { className: 'bar', tabIndex: 0 },
    el('span', { className: 'q', textContent: q.pergunta }), track, el('span', { className: 'v', textContent: time(total(q)) }));
  row.setAttribute('role', 'img');
  row.setAttribute('aria-label', `${q.pergunta}. Total ${time(total(q))}. ${details(q)}`);
  row.onmousemove = (e) => showTip(q, e.clientX, e.clientY);
  row.onfocus = () => { const r = row.getBoundingClientRect(); showTip(q, r.left + 100, r.bottom - 10); };
  row.onmouseleave = row.onblur = () => { $('tip').hidden = true; };
  return row;
}

function line(q) {
  const cell = (text) => el('td', { className: 'n', textContent: text });
  return el('tr', {},
    el('td', { textContent: new Date(q.hora).toLocaleString('pt-BR', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit' }) }),
    el('td', { textContent: `${q.pessoa} (${q.origem})` }),
    el('td', {}, q.pergunta, el('p', { textContent: q.resposta ?? '' })),
    ...STAGES.map(([k]) => cell(time(q[k]))),
    cell(q.vozMs == null ? '–' : time(total(q))),
    cell(q.tokensEntrada == null ? '–' : `${num(q.tokensEntrada)} + ${num(q.tokensSaida)}`),
    el('td', { textContent: q.erro ? `⚠ ${q.erro}` : q.interrompida ? '✋ Interrompida' : '✓ Respondida' }));
}

let last = '';
async function refresh() {
  try {
    const res = await fetch('/api/telemetria');
    if (!res.ok) throw new Error(res.status);
    const { modelo, salas, perguntas } = await res.json();
    $('live').textContent = `${salas.length ? salas.map((s) => `${s.sala.replace(':', '/')}: ${s.estado}`).join(' · ') : 'Assistente fora das salas'} · ${modelo}`;
    const key = perguntas.length + (perguntas.at(-1)?.hora ?? '');
    if (key === last) return;
    last = key;
    const ok = perguntas.filter((q) => !q.erro && q.vozMs != null);
    const tiles = [
      ['Tempo típico até começar a falar (mediana)', time(median(ok.map(total)))],
      ['LLM (mediana)', time(median(ok.map((q) => q.llmMs)))],
      ['Perguntas', num(perguntas.length)],
      ['Falhas', num(perguntas.filter((q) => q.erro).length)],
      ['Interrupções', num(perguntas.filter((q) => q.interrompida).length)],
      ['Tokens usados', num(perguntas.reduce((n, q) => n + (q.tokensEntrada ?? 0) + (q.tokensSaida ?? 0), 0))],
    ];
    $('tiles').replaceChildren(...tiles.map(([label, value]) => el('div', { className: 'tile-n' }, el('span', { textContent: label }), el('strong', { textContent: value }))));
    const shown = ok.slice(-20).reverse();
    const max = Math.max(1, ...shown.map(total));
    $('chart').replaceChildren(...(shown.length ? shown.map((q) => bar(q, max)) : [el('p', { className: 'empty', textContent: 'Nenhuma pergunta ainda. Chame o assistente em uma sala e pergunte algo.' })]));
    $('rows').replaceChildren(...[...perguntas].reverse().map(line));
  } catch { $('live').textContent = 'Sem contato com o servidor. Tentando de novo…'; }
}
refresh();
setInterval(refresh, 2000);
