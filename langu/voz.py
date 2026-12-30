"""Recebe uma linha em base64 (texto UTF-8, com cada idioma estrangeiro entre marcas, como <en> e </en>).
Devolve uma linha em base64 por frase (PCM 16 bits, mono, 22050 Hz) e uma linha vazia no fim.
Uso: voz.py pt=voz-pt.onnx [en=voz-en.onnx ...]; a primeira voz lê o texto sem marca."""
import base64
import os
import re
import sys
from collections import OrderedDict

import onnxruntime
from piper_tts import PiperVoice

MAXIMO = 3  # vozes na memória ao mesmo tempo
caminhos = dict(arg.split("=", 1) for arg in sys.argv[1:])
principal = next(iter(caminhos))
carregadas = OrderedDict()

# Em contêiner, o motor enxerga todos os núcleos da máquina, não só os liberados, e a disputa deixa a voz mais lenta.
FIOS = int(os.environ.get("VOZ_FIOS") or 0)
if FIOS:
    criar = onnxruntime.InferenceSession

    def criar_com_limite(modelo, sess_options=None, **resto):
        opcoes = sess_options or onnxruntime.SessionOptions()
        opcoes.intra_op_num_threads = FIOS
        opcoes.add_session_config_entry("session.intra_op.allow_spinning", "0")
        return criar(modelo, sess_options=opcoes, **resto)

    onnxruntime.InferenceSession = criar_com_limite


def voz(idioma):
    """Carrega a voz no primeiro uso e solta a menos usada quando passa do limite."""
    if idioma not in carregadas:
        while len(carregadas) >= MAXIMO:
            carregadas.pop(next(i for i in carregadas if i != principal))
        nova = PiperVoice.load(caminhos[idioma])
        if nova.config.sample_rate != 22050:
            raise ValueError(f"A voz {idioma} precisa ter 22050 Hz")
        carregadas[idioma] = nova
    carregadas.move_to_end(idioma)
    return carregadas[idioma]


def trechos(texto):
    """Separa o texto em pares (idioma, trecho), na ordem da fala."""
    idioma = principal
    for parte in re.split(r"(</?[a-z]{2}>)", texto, flags=re.I):
        marca = re.fullmatch(r"<(/?)([a-z]{2})>", parte, flags=re.I)
        if marca:
            codigo = marca[2].lower()
            idioma = principal if marca[1] or codigo not in caminhos else codigo
        elif re.search(r"\w", parte):
            yield idioma, parte.strip()


if __name__ == "__main__":
    for inicial in list(caminhos)[:2]:  # as duas primeiras já ficam prontas
        voz(inicial)
    for linha in sys.stdin:
        try:
            for idioma, parte in trechos(base64.b64decode(linha).decode("utf-8")):
                for audio in voz(idioma).synthesize(parte):
                    print(base64.b64encode(audio.audio_int16_bytes).decode(), flush=True)
        except Exception as erro:
            print(erro, file=sys.stderr, flush=True)
        print(flush=True)
