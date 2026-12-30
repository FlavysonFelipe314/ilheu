<p align="center"><img src="docs/img/icone.svg" width="110" alt="Lango, o calango do Tengu"></p>
<h1 align="center">Tengu</h1>
<p align="center">Cada idioma é uma ilha. Escolha uma no mapa, converse por voz com o Lango ou chame seus amigos.<br>
Chamadas de vídeo e voz no próprio servidor, com um calango de IA que fala sete idiomas.</p>

![Mapa com sete ilhas, uma por idioma, e o Lango no barco](docs/img/inicio.webp)

> **Tengu** vem de *tengo*, “eu tenho” em espanhol. **Lango** é o apelido de calango.
>
> Projeto em construção. As chamadas e a conversa com o Lango funcionam; contas, amigos e trilhas de estudo são os [próximos passos](#próximos-passos).

## O que ele faz

| | Como funciona |
|---|---|
| **Mapa** | Uma ilha por idioma. O Lango vai de barco até a escolhida, desvia das outras e muda de cor ao chegar. |
| **Conversa com o Lango** | Voz nos dois sentidos, sem apertar nada a cada frase. Se você fala por cima, ele para e escuta. |
| **Troca de ilha** | Dá para mudar de idioma no meio da conversa. Ele cumprimenta na língua nova e segue dali. |
| **Vídeo** | Salas por link, até 10 pessoas, com câmera e tela ao mesmo tempo, tela cheia, reações e chat. |
| **Voz** | Salas por link, até 50 pessoas. O Lango também pode ser chamado para o grupo. |

Idiomas do Lango: português, inglês, espanhol, italiano, alemão, russo e japonês.

| A caminho da Itália | Pedindo um café em Roma |
|:---:|:---:|
| <img src="docs/img/viagem.webp" width="420" alt="O Lango navegando até a ilha do italiano"> | <img src="docs/img/conversa.webp" width="420" alt="Conversa em italiano com o Lango, com o chat aberto"> |

## Como funciona

```mermaid
flowchart LR
    subgraph N[Navegador]
      E[Entrada na sala]
      T[Fala transcrita]
      R[Áudio e vídeo]
    end
    subgraph S[Servidor]
      A[servidor/]
      K[LiveKit]
      L[lango/]
      V[Piper]
      O[Ollama]
    end
    E <-->|passe de 10 min| A
    R <-->|mídia| K
    T -->|texto| K
    K <-->|participante da sala| L
    L <-->|pergunta e resposta| O
    L <-->|texto vira voz| V
    O <--> M[Modelo na nuvem]
```

O Lango não é um recurso à parte do site: ele **entra na sala como mais um participante**. Por isso a voz dele chega pelo mesmo caminho da voz das pessoas, e vale tanto a sós quanto em grupo.

| Pasta | Responsabilidade |
|---|---|
| [`servidor`](servidor) | Site, entrada nas salas, configuração e limites de uso |
| [`lango`](lango) | Conversa, interrupção, personalidade, idiomas, voz e medição |
| [`public`](public) | Mapa, chamada, desenho e animação do Lango, sem framework |
| [`testes`](testes) | Permissões, limites, eco, interrupção e privacidade do registro |
| [`docs`](docs) | [Arquitetura em detalhe](docs/ARQUITETURA.md) e [como publicar](docs/PUBLICAR.md) |

### Decisões de projeto

- **Monólito modular.** Um processo Node cuida do site e do Lango. Só a mídia (LiveKit), a voz (Piper) e o modelo (Ollama) ficam em processos separados, porque têm carga e ciclo de vida diferentes.
- **Interromper é parte da conversa.** Ao falar por cima, o áudio para e o histórico guarda só o trecho que chegou a ser ouvido. Assim o Lango não age como se você soubesse o que ele não terminou de dizer.
- **Cada trecho com a sua voz.** O modelo marca os idiomas no texto (`<en>…</en>`) e o Piper troca de voz no meio da frase, sem sotaque emprestado.
- **O Lango não escuta a si mesmo.** A fala reconhecida é comparada com o que ele está dizendo, e o eco é descartado.
- **O tipo da sala faz parte do nome.** Trocar o link não transforma uma sala de voz em vídeo.
- **Sem framework na tela.** O desenho do Lango é SVG animado por código, e o site só carrega arquivos próprios.

## Quanto demora

Medido em 176 perguntas feitas durante o desenvolvimento, em um notebook, com o `gemma4` na nuvem do Ollama:

| Etapa | Mediana | 90% em até |
|---|---:|---:|
| Resposta do modelo, com a rede | 0,5 s | 0,9 s |
| Primeira frase falada, depois da resposta | 0,3 s | 1,5 s |
| **Do texto da pergunta ao começo da voz** | **1,0 s** | **2,1 s** |

A transcrição acontece antes e fica fora dessa conta. Muitas dessas perguntas foram de testes automáticos, e um servidor compartilhado pode ser mais lento.

## Privacidade

- **Fala no computador:** quem transcreve é o navegador, e o áudio vai para o Google (Chrome) ou a Microsoft (Edge). A tela avisa antes.
- **Fala no celular e no Brave:** com `OUVIDO_CHAVE` e `OUVIDO_CONTA`, cada fala dirigida ao Lango vai para a Cloudflare virar texto. O site não guarda o áudio. Sem elas, vale o reconhecimento do aparelho.
- **Texto:** segue para o modelo, na nuvem do Ollama.
- **Registro:** publicado, o site guarda só tempos e contagens. O texto das conversas só é gravado com `REGISTRAR_CONVERSAS=sim`, pensado para o desenvolvimento, e a tela muda o aviso quando isso está ligado.
- **Chamadas:** não são gravadas, e o chat some quando a sala fecha.

## Limites de uso

Ainda não há login. Estes freios existem para ninguém gastar os recursos de quem hospeda:

| Limite | Padrão | Variável |
|---|---:|---|
| Perguntas ao Lango por dia, somando todo mundo | 500 | `LANGO_PERGUNTAS_DIA` |
| Perguntas por sala, por minuto | 15 | `LANGO_PERGUNTAS_MINUTO` |
| Falas transcritas no servidor por dia, somando todo mundo | 1500 | `OUVIDO_FALAS_DIA` |
| Falas transcritas por sala, por minuto | 25 | `OUVIDO_FALAS_MINUTO` |
| Salas com o Lango ao mesmo tempo | 6 | `LANGO_SALAS` |
| Entradas em salas por endereço IP, por minuto | 20 | `ENTRADAS_MINUTO_IP` |
| Pessoas por sala de vídeo e de voz | 10 e 50 | `MAX_VIDEO` e `MAX_VOZ` |

Os contadores ficam na memória: reiniciar o serviço zera.

## Rodar pelo código

Requer Node 22, Docker, Python 3.11 e o [Ollama](https://ollama.com) com a conta conectada (`ollama signin`).

```
git clone https://github.com/FlavysonFelipe314/ilheu
cd ilheu
npm install
cp .env.exemplo .env.dev
python -m venv .venv
.venv/Scripts/pip install -r lango/requirements.txt
sh lango/baixar-vozes.sh vozes
npm run midia
npm run dev
```

Abra http://localhost:3010 no Chrome. No Linux e no Mac, troque `.venv/Scripts` por `.venv/bin`, também no `.env.dev`. As vozes somam 440 MB.

Testes: `npm test`. Com o registro ligado, http://localhost:3010/painel mostra o tempo de cada etapa e só abre no próprio computador.

Para colocar no ar com o Coolify, veja [docs/PUBLICAR.md](docs/PUBLICAR.md).

## Limites conhecidos

- A conversa por voz foi testada no Chrome para computador. No celular, sem `OUVIDO_CHAVE`, cada pergunta começa com um toque, porque o reconhecimento do Android apita ao abrir, e os outros da sala não ouvem você durante a pergunta. Firefox e Brave não transcrevem a fala: sem `OUVIDO_CHAVE`, neles dá para escrever para o Lango no chat.
- Com caixa de som, a primeira palavra de uma interrupção pode se perder. Com fone, marque **Estou de fone de ouvido** nos ajustes.
- Redes que só liberam a porta 443 podem bloquear as chamadas: falta configurar um servidor TURN.
- O Lango erra como qualquer modelo de linguagem. Ele serve para praticar, não para corrigir uma prova.
- O chinês existe no código, mas está desligado: a voz testada tem licença desconhecida, e a alternativa livre pede outro modelo só para ler os caracteres.

## Próximos passos

1. Contas, amigos e convites.
2. Trilhas de estudo por ilha, com frases e cartões de revisão.
3. Conversas com pessoas de outros países, com denúncia, bloqueio e verificação de idade desde o primeiro dia.
4. Biblioteca com livros e PDFs.

Achou um problema ou tem uma ideia? Abra uma [issue](https://github.com/FlavysonFelipe314/ilheu/issues). Falhas de segurança têm um caminho próprio, em [SECURITY.md](SECURITY.md).

## Créditos

[LiveKit](https://livekit.io) (Apache 2.0), [Piper](https://github.com/OHF-Voice/piper1-gpl) (GPL 3.0) e vozes de domínio público (CC0). A lista completa está em [LICENCAS-DE-TERCEIROS.md](LICENCAS-DE-TERCEIROS.md).

O código está aberto para leitura, mas **não é software livre**: os direitos são reservados, como diz a [licença](LICENSE).

Feito por [Flavyson Felipe](https://www.linkedin.com/in/flavysonfelipe/), com apoio do Claude Code.
