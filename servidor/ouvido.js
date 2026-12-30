// Transforma uma fala gravada em texto: na Cloudflare, quando há conta, ou em um serviço compatível com a API da OpenAI.
const INVENTADAS = /amara\.org|legendas? (pela|por)|thanks for watching|obrigado por assistir|subtitles by|субтитры|ご視聴ありがとう/i; // o modelo "ouve" isto no silêncio

async function enviar(url, chave, body, headers = {}) {
  const res = await fetch(url, { method: 'POST', headers: { Authorization: `Bearer ${chave}`, ...headers }, body, signal: AbortSignal.timeout(15000) });
  if (!res.ok) throw new Error(`Transcrição respondeu ${res.status}${[401, 403].includes(res.status) ? ': confira OUVIDO_CHAVE e OUVIDO_CONTA' : ''}`);
  return res.json();
}

const naCloudflare = ({ url, chave, conta, modelo }) => async (audio, lingua) => (await enviar(
  `${url}/accounts/${conta}/ai/run/${modelo}`, chave,
  JSON.stringify({ audio: audio.toString('base64'), task: 'transcribe', language: lingua, condition_on_previous_text: false, vad_filter: true }), // sem o filtro de voz, silêncio e barulho viram "Obrigado."
  { 'Content-Type': 'application/json' },
)).result;

const compativel = ({ url, chave, modelo }) => (audio, lingua) => {
  const form = new FormData();
  form.append('file', new Blob([audio], { type: 'audio/wav' }), 'fala.wav');
  form.append('model', modelo);
  form.append('language', lingua);
  form.append('response_format', 'verbose_json');
  form.append('temperature', '0');
  return enviar(`${url}/audio/transcriptions`, chave, form);
};

export function createOuvido(config) {
  const transcrever = (config.conta ? naCloudflare : compativel)(config);
  return async (audio, lingua) => {
    const { text = '', segments } = await transcrever(audio, lingua);
    const partes = segments?.length ? segments.filter((s) => !(s.no_speech_prob > 0.6)).map((s) => s.text) : [text];
    const texto = partes.join(' ').replace(/\s+/g, ' ').trim();
    return INVENTADAS.test(texto) ? '' : texto;
  };
}
