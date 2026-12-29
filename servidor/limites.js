// Freios contra abuso. Os contadores ficam na memória: reiniciar o serviço zera.

/* Devolve uma função que diz se a chave ainda pode agir dentro da janela de tempo. */
export function janela(max, ms) {
  const contas = new Map();
  return (chave = '') => {
    const agora = Date.now();
    if (contas.size > 5000) for (const [k, c] of contas) if (agora - c.desde >= ms) contas.delete(k);
    let conta = contas.get(chave);
    if (!conta || agora - conta.desde >= ms) contas.set(chave, conta = { desde: agora, n: 0 });
    return ++conta.n <= max;
  };
}

/* Atrás do Cloudflare e do proxy do Coolify, o endereço de quem acessa vem no cabeçalho. */
export const enderecoDe = (req, proxy) =>
  (proxy && (req.headers['cf-connecting-ip'] || req.headers['x-forwarded-for']?.split(',').at(-1).trim())) || req.socket.remoteAddress;
