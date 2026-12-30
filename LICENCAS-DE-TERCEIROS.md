# Licenças de terceiros

Nada disto está copiado no repositório: tudo é baixado na instalação ou na construção da imagem.

| Componente | Uso | Licença |
|---|---|---|
| [LiveKit Server](https://github.com/livekit/livekit) | Mídia das chamadas | Apache 2.0 |
| [livekit-client](https://github.com/livekit/client-sdk-js), [livekit-server-sdk e rtc-node](https://github.com/livekit/node-sdks) | Conexão do navegador, do site e do Lango | Apache 2.0 |
| [Piper](https://github.com/OHF-Voice/piper1-gpl) | Geração da voz, em um processo separado | GPL 3.0 ou posterior |
| [pyopenjtalk-plus](https://github.com/tsukumijima/pyopenjtalk-plus) | Leitura do japonês | MIT |
| [Ollama](https://github.com/ollama/ollama) | Ponte para o modelo | MIT |

O `lango/voz.py` importa o Piper. Quem distribuir a imagem pronta precisa cumprir a GPL em relação a ele.

## Vozes

Do repositório [piper-voices](https://huggingface.co/rhasspy/piper-voices). As fichas indicam gravações em CC0 (domínio público):

| Idioma | Voz |
|---|---|
| Português | Faber |
| Inglês | Joe |
| Espanhol | Davefx |
| Italiano | Paola |
| Alemão | Thorsten |
| Russo | Dmitri |
| Japonês | Kokoro |
