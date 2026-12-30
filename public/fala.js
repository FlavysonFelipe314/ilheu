// Escuta contínua: junta a fala em turnos e percebe quando a pessoa interrompe o assistente.
const Recognition = globalThis.SpeechRecognition || globalThis.webkitSpeechRecognition;
export const canListen = !!Recognition && !globalThis.navigator?.brave; // o Brave bloqueia o serviço

const nav = globalThis.navigator;
export const phone = /Android|iPhone|iPad|iPod/.test(nav?.userAgent ?? '') || (/Mac/.test(nav?.platform ?? '') && nav.maxTouchPoints > 1);

const clean = (t) => t.toLowerCase().normalize('NFD').replace(/\p{M}/gu, '').replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
// comparado depois de clean(), que tira acentos (й vira и, プ vira フ)
const STOP = /^(para|pare|parar|para ai|espera|espera ai|chega|stop|wait|hold on|basta|callate|aspetta|fermati|warte|halt|стои|подожди|хватит|待って|ストッフ|停|等一下)$/;
const OPEN = /(^| )(e|ou|mas|que|de|do|da|em|no|na|um|uma|com|pra|para|por|porque|se|entao|tipo|como|e um|sao|quanto|qual|quando|is|are|and|or|but|the|a|to|of|in|for|because|so|with|y|o|pero|el|la|und|oder|aber|der|die|das|и|но|что)$/;

export const isStop = (text) => STOP.test(clean(text));

/* Quanto silêncio esperar antes de enviar: mais quando a frase parou no meio. */
export const pauseFor = (text) => (OPEN.test(clean(text)) ? 1700 : 350);

/* A fala captada é só a voz do próprio assistente voltando pelo microfone? */
export function isEcho(heard, spoken) {
  const h = clean(heard), s = clean(spoken);
  if (!h) return true;
  if (!s || isStop(heard)) return false;
  if (` ${s} `.includes(` ${h} `) || (h.length > 2 && s.replaceAll(' ', '').includes(h.replaceAll(' ', '')))) return true;
  const words = h.split(' '), known = new Set(s.split(' '));
  return words.length >= 4 && words.filter((w) => known.has(w)).length / words.length >= 0.75;
}

/* No celular, o serviço às vezes repete a frase inteira a cada palavra nova: fica só a versão mais completa. */
export function mergeDraft(texts) {
  return texts.map((t) => t.trim()).filter(Boolean).reduce((all, t) => {
    const a = clean(all), b = clean(t);
    return !a || b.startsWith(a) ? t : a.endsWith(b) ? all : `${all} ${t}`;
  }, '');
}

/* Junta os trechos finais e, se houver, até duas leituras alternativas do turno inteiro. */
export function joinTurn(parts) {
  const read = (n) => parts.map((p) => p.options[n] ?? p.options[0]).join(' ').replace(/\s+/g, ' ').trim();
  // às vezes a leitura principal vem cortada e uma alternativa traz a frase inteira
  const longer = [read(1), read(2)].find((t) => clean(t).startsWith(`${clean(read(0))} `) && t.length > read(0).length * 1.4);
  const texto = longer ?? read(0);
  const known = parts.map((p) => p.confidence).filter((c) => c > 0);
  return {
    texto,
    alternativas: [...new Set([read(1), read(2)])].filter((t) => t && t !== texto),
    confianca: known.length ? Math.min(...known) : null,
  };
}

const FATAL = ['not-allowed', 'service-not-allowed', 'audio-capture', 'language-not-supported'];

/**
 * getTrack: faixa do microfone já sem eco e ruído. getSpoken: texto que o assistente está falando ('' se calado).
 * onInterim(texto), onVoice() ao confirmar fala da pessoa, onTurn({texto, alternativas, confianca}), onStop(erro|null),
 * onQuiet() depois de três tentativas sem ouvir nada. simple: uma frase por vez, como o celular exige.
 */
export function createListener({ getTrack, getSpoken, lang, once = false, onInterim, onVoice, onTurn, onStop, onQuiet, simple = phone }) {
  let rec = null, track = null, active = true, paused = false, timer, restart, failures = 0, seen = 0, empty = 0;
  let parts = [], interim = '';

  const heardNow = () => [...parts.map((p) => p.options[0]), interim].join(' ').replace(/\s+/g, ' ').trim();

  function finish() {
    clearTimeout(timer);
    if (interim) { rec?.stop(); return; } // pede ao serviço a versão final; onend conclui
    if (!parts.length) return;
    const turn = joinTurn(parts);
    parts = [];
    if (once) stop(null);
    onTurn(turn);
  }

  function schedule() {
    clearTimeout(timer);
    if (heardNow()) timer = setTimeout(finish, interim ? 2200 : pauseFor(heardNow()));
  }

  function open() {
    if (!active || paused || rec) return;
    const mine = rec = new Recognition();
    seen = 0;
    mine.lang = lang;
    mine.continuous = !simple;
    mine.interimResults = true;
    mine.maxAlternatives = 3;
    mine.onresult = (e) => {
      if (rec !== mine) return;
      failures = 0;
      const spoken = getSpoken();
      const results = [...e.results];
      if (simple) {
        const draft = mergeDraft(results.map((r) => r[0].transcript));
        interim = draft && !(spoken && isEcho(draft, spoken)) ? draft : '';
        if (interim) { empty = 0; onVoice(); onInterim(heardNow()); }
        return schedule();
      }
      while (seen < results.length && results[seen].isFinal) {
        const options = [...results[seen]].map((r) => r.transcript.trim());
        if (options[0] && !(spoken && isEcho(options[0], spoken))) parts.push({ options, confidence: results[seen][0].confidence });
        seen++;
      }
      const draft = results.slice(seen).map((r) => r[0].transcript).join(' ').trim();
      interim = draft && !(spoken && isEcho(draft, spoken)) ? draft : '';
      if (heardNow()) { onVoice(); onInterim(heardNow()); }
      schedule();
    };
    let error = null;
    mine.onerror = (e) => { error = e.error; };
    mine.onend = () => {
      if (rec !== mine) return;
      rec = null;
      if (interim) { parts.push({ options: [interim], confidence: 0 }); interim = ''; schedule(); }
      else if (simple && !parts.length && ++empty === 3) onQuiet?.();
      if (simple && once && !parts.length && (!error || error === 'no-speech')) return stop('no-speech'); // cada abertura apita: espera a pessoa tocar de novo
      if (simple && once && parts.length) return finish(); // já ouviu a frase: não abre de novo só para esperar
      const busy = simple && error === 'audio-capture'; // o aparelho pode demorar a soltar o microfone
      if (error === 'network' || busy) failures++;
      if ((FATAL.includes(error) && !busy) || failures >= 3) return stop(error);
      clearTimeout(restart);
      if (active && !paused) restart = setTimeout(open, failures ? 1000 : simple ? 250 : 60);
    };
    track = getTrack();
    try { if (track) mine.start(track); else mine.start(); } catch {
      try { mine.start(); } catch { rec = null; stop('audio-capture'); }
    }
  }

  function close() {
    clearTimeout(restart);
    const old = rec;
    rec = null;
    old?.abort();
  }

  function stop(error = null) {
    if (!active) return;
    active = false;
    clearTimeout(timer);
    close();
    onStop(error);
  }

  open();
  return {
    stop,
    setLang(value) { lang = value; close(); open(); },
    /* Chamado quando o microfone muda: mudo pausa a escuta, outro aparelho recomeça com ele. */
    sync(muted) {
      if (!active) return;
      if (muted !== paused) { paused = muted; if (muted) { close(); clearTimeout(timer); parts = []; interim = ''; } else open(); }
      else if (!muted && rec && getTrack() !== track) { close(); open(); }
    },
  };
}
