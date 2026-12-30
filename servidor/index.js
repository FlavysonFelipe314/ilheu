// Ponto de partida: junta a configuração, o Langu (se estiver ligado) e o site.
import { readConfig } from './config.js';
import { createServer } from './site.js';

const port = Number(process.env.PORT) || 3010;
const config = readConfig();
const { assistente } = config;

let langu = null;
if (assistente) {
  const [{ createAssistant }, { readVoices }, { createTelemetry }] = await Promise.all([
    import('../langu/agente.js'), import('../langu/idiomas.js'), import('../langu/telemetria.js'),
  ]);
  langu = createAssistant(config, {
    ...assistente,
    voice: { python: process.env.VOZ_PYTHON, voices: readVoices() },
    telemetry: await createTelemetry(assistente.registra ? new URL('../telemetria/', import.meta.url) : null),
  });
}

const server = createServer(config, undefined, langu);
server.listen(port, process.env.HOST || 'localhost', () => console.log(`Tengu na porta ${port}`));
process.on('SIGTERM', () => server.close(() => process.exit(0)));
