# Publicar no Coolify

O [`docker-compose.yaml`](../docker-compose.yaml) sobe três serviços: o site com o Lango, o LiveKit e o Ollama. Os limites de memória somam 3,3 GB.

1. Crie um recurso a partir do repositório, com a estratégia **Docker Compose** e o arquivo `/docker-compose.yaml`.
2. Em **Domains**, dê um domínio a cada serviço. O número no fim é a porta interna; ninguém precisa digitá-lo:
   - `app`: `https://ilheu.exemplo.com:3010`
   - `livekit`: `https://midia.exemplo.com:7880`
3. Nas variáveis de ambiente, preencha `URL_MIDIA` com o endereço do LiveKit, sem a porta: `https://midia.exemplo.com`.
   O segredo entre o site e o LiveKit é gerado pelo Coolify.
4. No firewall do servidor e do provedor, libere **7881/TCP** e **7882/UDP**.
5. Publique. A primeira vez demora mais, porque baixa 440 MB de vozes.
6. No terminal do contêiner `ollama`, rode `ollama signin` e abra o link que aparecer. Só é preciso uma vez.
7. Para o Lango ouvir no Brave e, no celular, sem apito, abra **Workers AI** no painel da Cloudflare, escolha **Use REST API** e crie o token. Preencha `OUVIDO_CHAVE` com o token e `OUVIDO_CONTA` com o Account ID, e publique de novo. É opcional.
8. Teste com um celular fora do Wi-Fi.

## Se algo falhar

| Sinal | Confira |
|---|---|
| A sala abre, mas a conexão falha | As portas do passo 4 e o endereço que o LiveKit mostra ao ligar (`nodeIP`) |
| O endereço descoberto está errado | Informe o IPv4 público em `IP_PUBLICO` |
| O Lango entra, cumprimenta e não responde | O login do passo 6 |
| Página em branco ou erro 502 | O domínio de `app` precisa terminar em `:3010` no Coolify |

## O que fica exposto

O Cloudflare pode ficar na frente do site, mas áudio e vídeo vão direto ao servidor. Quem entra em uma chamada consegue ver o endereço IP dele.

As variáveis opcionais estão em [limites de uso](../README.md#limites-de-uso).
