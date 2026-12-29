// Idiomas do assistente. Só entram em uso os que têm voz configurada e baixada.
import { existsSync } from 'node:fs';

export const IDIOMAS = {
  pt: { nome: 'português do Brasil', rotulo: 'Português', fala: 'pt-BR', env: 'VOZ_MODELO' },
  en: { nome: 'inglês', rotulo: 'English', fala: 'en-US', env: 'VOZ_MODELO_EN' },
  es: { nome: 'espanhol', rotulo: 'Español', fala: 'es-ES', env: 'VOZ_MODELO_ES' },
  it: { nome: 'italiano', rotulo: 'Italiano', fala: 'it-IT', env: 'VOZ_MODELO_IT' },
  de: { nome: 'alemão', rotulo: 'Deutsch', fala: 'de-DE', env: 'VOZ_MODELO_DE' },
  ru: { nome: 'russo', rotulo: 'Русский', fala: 'ru-RU', env: 'VOZ_MODELO_RU' },
  ja: { nome: 'japonês', rotulo: '日本語', fala: 'ja-JP', env: 'VOZ_MODELO_JA' },
  zh: { nome: 'chinês mandarim', rotulo: '中文', fala: 'zh-CN', env: 'VOZ_MODELO_ZH' },
};

/* { pt: 'vozes/...', en: 'vozes/...' }; avisa e ignora arquivo que falta. */
export function readVoices(env = process.env) {
  if (!env.VOZ_PYTHON) return { pt: null }; // voz do Windows
  return Object.fromEntries(Object.entries(IDIOMAS).flatMap(([codigo, { env: chave }]) => {
    if (!env[chave]) return [];
    if (existsSync(new URL(`../${env[chave]}`, import.meta.url)) || codigo === 'pt') return [[codigo, env[chave]]];
    console.warn(`Idioma ${codigo} desligado: falta o arquivo ${env[chave]}`);
    return [];
  }));
}
