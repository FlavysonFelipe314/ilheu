# Arquitetura

O caminho de uma fala, as mensagens trocadas e onde cada decisão mora no código.

## Visão geral

| Peça | Processo | Por que está separada |
|---|---|---|
| Site e Léo | Node 22 | Dividem configuração e estado pequeno; separar agora só traria rede entre os dois |
| Mídia | LiveKit | Encaminha áudio e vídeo (SFU). É o que mais usa rede e pode ganhar outro servidor |
| Voz | Python, com o Piper | Biblioteca em outra linguagem. Conversa por entrada e saída padrão, sem porta aberta |
| Modelo | Ollama | Troca de modelo sem mexer no código |

## Entrar em uma sala

```mermaid
sequenceDiagram
    participant P as Navegador
    participant S as servidor/site.js
    participant K as LiveKit
    P->>S: POST /api/entrar (sala, tipo, nome)
    S->>S: confere origem, limite por IP e formato
    S->>K: cria a sala com o máximo de pessoas
    S-->>P: endereço da mídia e passe (JWT de 10 min)
    P->>K: conecta com o passe
```

O passe diz a sala e o que a pessoa pode enviar. Em sala de voz, câmera e tela são recusadas pelo LiveKit, não só escondidas na página.

## O caminho de uma fala

```mermaid
sequenceDiagram
    participant P as Pessoa
    participant N as public/fala.js
    participant L as leo/agente.js
    participant M as Modelo
    participant V as leo/voz.py
    P->>N: fala
    N->>N: junta os trechos, espera a pausa, descarta eco
    N->>L: texto e leituras alternativas (tópico "assistente")
    L-->>N: estado "pensando"
    L->>M: histórico e instruções
    M-->>L: resposta com marcas de idioma
    L->>V: texto
    V-->>L: áudio da primeira frase
    L-->>P: começa a falar enquanto as outras frases são geradas
```

- **Pausa variável.** Uma frase que termina em "com" ou "para" espera mais do que uma frase completa.
- **Leituras alternativas.** Quando a transcrição hesita, as outras versões vão junto, e o modelo decide pelo contexto.
- **Fila por sala.** As perguntas são respondidas em ordem, no máximo três esperando.
- **Até três vozes na memória.** As outras são carregadas no primeiro uso, o que custa alguns segundos.

## Interrupção

1. A pessoa começa a falar, e o navegador envia `assistente-parar`.
2. O Léo calcula quanto do áudio já tocou e esvazia o que estava na fila.
3. O `AbortController` daquele turno cancela o modelo e a voz.
4. `cutReply` corta a resposta no ponto ouvido e fecha a marca de idioma que ficou aberta.
5. O histórico guarda a versão cortada, terminada em reticências, e o modelo sabe o que isso significa.

## Mensagens na sala

| Tópico | Sentido | Conteúdo |
|---|---|---|
| `chat` | todos | Texto |
| `assistente` | pessoa → Léo | Pergunta, leituras alternativas ou pedido de cumprimento |
| `assistente-parar` | pessoa → Léo | Interromper agora |
| `assistente-estado` | Léo → todos | `aguardando`, `pensando` ou `falando`, com o texto |

## Padrões usados

| Padrão | Onde |
|---|---|
| Injeção de dependência | `createServer` recebe o serviço de salas e o Léo; os testes passam versões falsas |
| Publicação e assinatura por tópico | Mensagens da sala |
| Máquina de estados | Estado do Léo, que move a tela e a animação |
| Fila em série com cancelamento | Turnos em `leo/agente.js` |
| Processo auxiliar | `leo/voz.js` e `leo/voz.py` |
| Registro só de acréscimo | `leo/telemetria.js` |

## O que muda quando crescer

O estado do Léo e os limites ficam na memória de um processo, então hoje roda **uma cópia** do site. A ordem prevista:

1. PostgreSQL e contas, mantendo os módulos no mesmo processo.
2. Eventos para fatos com várias consequências, gravados junto com o dado (transactional outbox).
3. Léo e processamento de arquivos em serviços próprios.
4. Redis para dividir estado entre cópias, e servidores de mídia em mais regiões.

## Vídeo e microfone

- **Tela em VP9, uma cópia só.** Comprime melhor e cabe em internet mais fraca. Navegadores sem VP9 recebem VP8.
- **Câmera em três tamanhos.** Cada pessoa baixa o que cabe no quadro que está vendo.
- **Um elemento de vídeo por faixa.** Trocar câmera por tela no mesmo elemento deixava a imagem preta.
- **A câmera da prévia segue na chamada.** Fechar e reabrir em seguida às vezes a deixava sem imagem.
- **Microfone emprestado no celular.** O Android entrega o microfone a um programa por vez. A chamada solta o dela enquanto o Léo escuta e pega de volta no fim.
