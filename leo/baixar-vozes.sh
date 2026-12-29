#!/bin/sh
# Baixa as sete vozes do Piper para a pasta indicada e confere cada arquivo. Uso: baixar-vozes.sh <pasta>
set -eu
lista="$(cd "$(dirname "$0")" && pwd)/vozes.sha256"
base=https://huggingface.co/rhasspy/piper-voices/resolve/b35e8d70c72a6e090b48d2886a80bce91d8a9593
mkdir -p "$1"
cd "$1"
for voz in pt/pt_BR/faber en/en_US/joe es/es_ES/davefx it/it_IT/paola de/de_DE/thorsten ru/ru_RU/dmitri ja/ja_JP/kokoro; do
  arquivo="$(echo "$voz" | cut -d/ -f2-3 | tr / -)-medium.onnx"
  for f in "$arquivo" "$arquivo.json"; do
    [ -s "$f" ] || curl -fsSL --retry 3 -o "$f" "$base/$voz/medium/$f"
  done
done
sha256sum -c "$lista"
