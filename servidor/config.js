// Lê e confere as variáveis de ambiente.
export function readConfig(env = process.env) {
  for (const key of ['LIVEKIT_URL', 'LIVEKIT_API_KEY', 'LIVEKIT_API_SECRET'])
    if (!env[key]) throw new Error(`Falta a variável de ambiente ${key}`);
  const limit = (key, fallback, min = 2) => {
    const n = Number(env[key] || fallback);
    if (!Number.isInteger(n) || n < min) throw new Error(`${key} precisa ser um número inteiro a partir de ${min}`);
    return n;
  };
  const chave = env.OUVIDO_CHAVE?.trim(), conta = env.OUVIDO_CONTA?.trim(); // colar no painel costuma trazer espaço junto
  return {
    publicUrl: env.LIVEKIT_URL.replace(/^http/, 'ws'),
    internalUrl: (env.LIVEKIT_INTERNAL_URL || env.LIVEKIT_URL).replace(/^ws/, 'http'),
    key: env.LIVEKIT_API_KEY,
    secret: env.LIVEKIT_API_SECRET,
    limits: { video: limit('MAX_VIDEO', 10), voz: limit('MAX_VOZ', 50) },
    proxy: env.ATRAS_DE_PROXY === 'sim', // só então o endereço vem do cabeçalho
    entradasPorMinuto: limit('ENTRADAS_MINUTO_IP', 20, 1),
    assistente: env.ASSISTENTE_MODELO ? {
      model: env.ASSISTENTE_MODELO,
      ollama: env.OLLAMA_URL || (env.OLLAMA_API_KEY ? 'https://ollama.com' : 'http://localhost:11434'),
      chave: env.OLLAMA_API_KEY,
      registra: env.REGISTRAR_CONVERSAS === 'sim',
      salas: limit('LANGO_SALAS', 6, 1),
      perguntasDia: limit('LANGO_PERGUNTAS_DIA', 500, 1),
      perguntasMinuto: limit('LANGO_PERGUNTAS_MINUTO', 15, 1),
    } : null,
    ouvido: chave ? {
      chave, conta,
      url: env.OUVIDO_URL || (conta ? 'https://api.cloudflare.com/client/v4' : 'https://api.groq.com/openai/v1'),
      modelo: env.OUVIDO_MODELO || (conta ? '@cf/openai/whisper-large-v3-turbo' : 'whisper-large-v3-turbo'),
      nome: env.OUVIDO_NOME || (conta ? 'Cloudflare' : 'Groq'),
      porMinuto: limit('OUVIDO_FALAS_MINUTO', 25, 1), // por sala
      porDia: limit('OUVIDO_FALAS_DIA', 1500, 1),
    } : null,
  };
}
