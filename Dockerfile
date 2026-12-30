# Vozes do Piper: 440 MB que só são baixados de novo quando a lista muda.
FROM debian:bookworm-slim AS vozes
RUN apt-get update && apt-get install -y --no-install-recommends curl ca-certificates
COPY lango/baixar-vozes.sh lango/vozes.sha256 /lango/
RUN sh /lango/baixar-vozes.sh /vozes

FROM node:22-bookworm-slim
WORKDIR /app
RUN apt-get update && apt-get install -y --no-install-recommends python3-venv ca-certificates
COPY lango/requirements.txt ./lango/
RUN python3 -m venv /opt/voz && /opt/voz/bin/pip install --no-cache-dir -r lango/requirements.txt
COPY --from=vozes /vozes ./vozes
COPY package.json package-lock.json ./
RUN npm ci --omit=dev
COPY servidor ./servidor
COPY lango ./lango
COPY public ./public
ENV NODE_ENV=production HOST=0.0.0.0 PORT=3010 \
    VOZ_FIOS=2 \
    VOZ_PYTHON=/opt/voz/bin/python \
    VOZ_MODELO=vozes/pt_BR-faber-medium.onnx \
    VOZ_MODELO_EN=vozes/en_US-joe-medium.onnx \
    VOZ_MODELO_ES=vozes/es_ES-davefx-medium.onnx \
    VOZ_MODELO_IT=vozes/it_IT-paola-medium.onnx \
    VOZ_MODELO_DE=vozes/de_DE-thorsten-medium.onnx \
    VOZ_MODELO_RU=vozes/ru_RU-dmitri-medium.onnx \
    VOZ_MODELO_JA=vozes/ja_JP-kokoro-medium.onnx
USER node
EXPOSE 3010
HEALTHCHECK --interval=15s --timeout=3s --start-period=10s CMD ["node", "-e", "fetch('http://127.0.0.1:3010/api/limites').then(r=>process.exit(r.ok?0:1),()=>process.exit(1))"]
CMD ["node", "servidor/index.js"]
