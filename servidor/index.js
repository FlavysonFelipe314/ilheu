// Ponto de partida: junta a configuração, o Léo (se estiver ligado) e o site.
import { readConfig } from './config.js';
import { createServer } from './site.js';

const port = Number(process.env.PORT) || 3010;
const config = readConfig();
const { assistente } = config;

let leo = null;
if (assistente) {
  const [{ createAssistant }, { readVoices }, { createTelemetry }] = await Promise.all([
    import('../leo/agente.js'), import('../leo/idiomas.js'), import('../leo/telemetria.js'),
  ]);
  leo = createAssistant(config, {
    ...assistente,
    voice: { python: process.env.VOZ_PYTHON, voices: readVoices() },
    telemetry: await createTelemetry(assistente.registra ? new URL('../telemetria/', import.meta.url) : null),
  });
}

const server = createServer(config, undefined, leo);
server.listen(port, process.env.HOST || 'localhost', () => console.log(`Ilhéu na porta ${port}`));
process.on('SIGTERM', () => server.close(() => process.exit(0)));
