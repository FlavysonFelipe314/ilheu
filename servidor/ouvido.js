// Transforma uma fala gravada em texto, em um serviço compatível com a API de transcrição da OpenAI.
const INVENTADAS = /amara\.org|legendas? (pela|por)|thanks for watching|obrigado por assistir|subtitles by|субтитры|ご視聴ありがとう/i; // o modelo "ouve" isto no silêncio

export function createOuvido({ url, chave, modelo }) {
  return async (audio, lingua) => {
    const form = new FormData();
    form.append('file', new Blob([audio], { type: 'audio/wav' }), 'fala.wav');
    form.append('model', modelo);
    form.append('language', lingua);
    form.append('response_format', 'verbose_json');
    form.append('temperature', '0');
    const res = await fetch(`${url}/audio/transcriptions`, { method: 'POST', headers: { Authorization: `Bearer ${chave}` }, body: form, signal: AbortSignal.timeout(15000) });
    if (!res.ok) throw new Error(`Transcrição respondeu ${res.status}`);
    const { text = '', segments } = await res.json();
    const partes = segments?.length ? segments.filter((s) => !(s.no_speech_prob > 0.6)).map((s) => s.text) : [text];
    const texto = partes.join(' ').replace(/\s+/g, ' ').trim();
    return INVENTADAS.test(texto) ? '' : texto;
  };
}
