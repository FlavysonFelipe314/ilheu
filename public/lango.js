// Lango, o calango: um desenho que olha, ouve, pensa e fala. Sem estado de conversa aqui: quem usa manda.
const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
const SVG = (branch, id) => `<svg viewBox="0 0 400 420" aria-hidden="true">
  <defs><clipPath id="boca${id}"><path data-p="mouthClip"/></clipPath><clipPath id="olho${id}"><circle cx="100" cy="138" r="37.500"/><circle cx="300" cy="138" r="37.500"/></clipPath></defs>
  ${branch ? `<g><path d="M-60 392C60 372 180 404 300 384S440 372 470 366" fill="none" stroke="#5b3a21" stroke-width="34" stroke-linecap="round"/><path d="M-50 384C70 364 180 396 300 376" fill="none" stroke="#7d5230" stroke-width="8" stroke-linecap="round"/>
    <path d="M30 372C6 340 14 312 44 298c18 30 14 54-14 74Z" fill="#3f9b57"/><path d="M362 372c8-34 34-46 64-38-8 32-30 46-64 38Z" fill="#57b565"/></g>` : ''}
  <g data-p="tail"><path class="c-main" d="M238 318C300 352 352 338 366 288 378 246 356 222 384 176 404 236 396 260 396 296 390 372 306 398 236 364Z"/><path class="c-dark line" d="M290 341l-6 30M330 334l8 27M358 308l25 14M370 270l24 4M374 232l18 0" stroke-width="7"/></g>
  <g data-p="body">
    <ellipse class="c-main" cx="200" cy="312" rx="76" ry="76"/><ellipse class="c-light" cx="200" cy="326" rx="48" ry="56"/>
    <path class="c-dark line" d="M172 306q28 12 56 0M168 330q32 14 64 0M174 354q26 10 52 0" stroke-width="5" opacity=".35"/>
  </g>
  <g><path class="c-main line" d="M142 300C108 316 104 346 122 372" stroke-width="28"/><path class="c-main line" data-p="arm" d="M258 300c34 16 38 46 20 72" stroke-width="28"/>
    <path class="c-dark line" d="M112 380v10M130 382v10" stroke-width="16"/><path class="c-dark line" data-p="hand" d="M270 382v10M288 380v10" stroke-width="16"/></g>
  <g data-p="head">
        <path class="c-main" d="M200 104c74 0 120 34 120 78 0 46-52 82-120 82S80 228 80 182c0-44 46-78 120-78Z"/>
    <path class="c-light" d="M200 200c52 0 92 6 104 18-20 28-58 46-104 46s-84-18-104-46c12-12 52-18 104-18Z"/>
    <g class="c-accent"><circle cx="160" cy="138" r="7"/><circle cx="242" cy="136" r="8"/><circle cx="200" cy="126" r="6"/><circle cx="182" cy="152" r="4"/><circle cx="222" cy="156" r="5"/></g>
    <path class="c-dark line" d="M190 180v2M210 180v2" stroke-width="7"/>
    <path d="M134 116C132 52 156 30 200 30s68 22 66 86Z" fill="#7a4526"/><path d="M58 98C76 26 134-4 200-4s124 30 142 102C300 70 252 98 200 98S100 70 58 98Z" fill="#b87340"/><path d="M78 76C98 30 144 12 200 12s102 18 122 64" fill="none" stroke="#f3cf94" stroke-width="4" stroke-dasharray="9 8" stroke-linecap="round"/>
    <path class="c-accent" d="m200 26 7.500 15.500 17 2.300-12.400 11.900 3 16.900L200 64.500l-15.100 8.100 3-16.900-12.400-11.900 17-2.300Z"/><g fill="#f3cf94"><circle cx="146" cy="56" r="8"/><circle cx="254" cy="56" r="8"/></g>
    <circle cx="98" cy="214" r="12" fill="#ff7b6b" opacity=".45"/><circle cx="302" cy="214" r="12" fill="#ff7b6b" opacity=".45"/>
    <path data-p="mouth" fill="#5a1620"/><g clip-path="url(#boca${id})"><ellipse data-p="inner" cx="200" cy="270" rx="38" ry="26" fill="#ff7d92"/></g>
    <path data-p="lip" class="c-dark line" stroke-width="7"/>
    <path data-p="tongue" fill="none" stroke="#ff6f88" stroke-width="13" stroke-linecap="round"/>
    ${[100, 300].map((x, i) => `<g><circle class="c-dark" cx="${x}" cy="138" r="54"/><circle class="c-main" cx="${x}" cy="138" r="47"/><circle cx="${x}" cy="138" r="37" fill="#fffdf4"/><g clip-path="url(#olho${id})"><g data-p="ball${i}"><circle cx="${x}" cy="138" r="19" fill="#1b1512"/><circle cx="${x + 7}" cy="130" r="6.500" fill="#fff"/><circle cx="${x - 7}" cy="146" r="3" fill="#fff" opacity=".7"/></g><path data-p="lid${i}" class="c-main"/><path data-p="low${i}" class="c-main"/><path data-p="lash${i}" class="c-dark line" stroke-width="5"/></g></g>`).join('')}
  </g>
</svg>`;

let pointer = null;
addEventListener('pointermove', (e) => { pointer = { x: e.clientX, y: e.clientY, at: performance.now() }; }, { passive: true });
let count = 0;

/** mood: 'parado', 'ouvindo', 'pensando' ou 'falando'. voice(v): 0 a 1, abre a boca. */
export function createLango(box, { branch = false } = {}) {
  box.classList.add('lango');
  box.innerHTML = SVG(branch, ++count);
  const svg = box.firstElementChild;
  const p = Object.fromEntries([...svg.querySelectorAll('[data-p]')].map((el) => [el.dataset.p, el]));
  let mood = 'parado', target = 0, open = 0, blink = 2, wink = 0, last = 0, tongue = null, hop = 0, joy = 0;
  let lid = 0.1, cheek = 0;
  const look = { x: 0, y: 0, tx: 0, ty: 0, next: 0 };

  function frame(now) {
    requestAnimationFrame(frame);
    if (now - last < 24 || !box.offsetParent && getComputedStyle(box).position !== 'fixed') return;
    const dt = Math.min(0.1, (now - last) / 1000), t = now / 1000;
    last = now;
    const r = svg.getBoundingClientRect();
    const seen = pointer && now - pointer.at < 3500 && mood !== 'pensando';
    /* Os dois olhos olham juntos para o mesmo lugar. */
    if (mood === 'pensando') { if (now > look.next) { look.tx = look.tx > 0 ? -9 : 9; look.ty = -11; look.next = now + 1500 + Math.random() * 900; } }
    else if (seen) {
      const dx = pointer.x - (r.left + r.width / 2), dy = pointer.y - (r.top + r.height * 0.33), d = Math.hypot(dx, dy) || 1, k = Math.min(14, d / 14);
      look.tx = dx / d * k; look.ty = dy / d * k;
    } else if (now > look.next) {
      const front = Math.random() < (mood === 'parado' ? 0.45 : 0.85);
      look.tx = front ? 0 : (Math.random() - 0.5) * 24; look.ty = front ? 1 : (Math.random() - 0.5) * 12;
      look.next = now + 1300 + Math.random() * 2400;
    }
    look.x += (look.tx - look.x) * Math.min(1, dt * 11); look.y += (look.ty - look.y) * Math.min(1, dt * 11);
    blink -= dt;
    if (blink < 0) { wink = 1; blink = 2.2 + Math.random() * 3.5; }
    wink = Math.max(0, wink - dt / 0.2);
    const rest = joy > 0 ? 0 : { parado: 0.1, ouvindo: 0, pensando: 0.16, falando: 0.05 }[mood];
    lid += (rest - lid) * Math.min(1, dt * 12);
    cheek += ((joy > 0 ? 0.2 : 0) - cheek) * Math.min(1, dt * 12); // sorri com os olhos
    const shut = Math.max(lid, Math.sin(wink * Math.PI)), y = 99 + shut * 74, bend = y - 14 + shut * 30, floor = 178 - cheek * 74;
    [100, 300].forEach((x, i) => {
      p[`ball${i}`].setAttribute('transform', `translate(${look.x.toFixed(1)} ${look.y.toFixed(1)})`);
      p[`lid${i}`].setAttribute('d', `M${x - 42} 90H${x + 42}V${y.toFixed(1)}Q${x} ${bend.toFixed(1)} ${x - 42} ${y.toFixed(1)}Z`);
      p[`lash${i}`].setAttribute('d', shut > 0.04 ? `M${x - 42} ${y.toFixed(1)}Q${x} ${bend.toFixed(1)} ${x + 42} ${y.toFixed(1)}` : '');
      p[`low${i}`].setAttribute('d', cheek > 0.02 ? `M${x - 42} 184H${x + 42}V${floor.toFixed(1)}Q${x} ${(floor - 22).toFixed(1)} ${x - 42} ${floor.toFixed(1)}Z` : '');
    });
    open += (Math.max(target, joy > 0 ? 0.5 : 0, tongue ? 0.35 : 0) - open) * Math.min(1, dt * 22);
    joy = Math.max(0, joy - dt);
    const v = open < 0.04 ? 0 : open, corner = 206 - v * 6, top = 232 - v * 8, low = 232 + v * 74;
    const shape = `M136 ${corner}Q200 ${top} 264 ${corner}Q${252} ${low} 200 ${low}T136 ${corner}Z`.replace(`T136 ${corner}`, `Q148 ${low} 136 ${corner}`);
    p.mouth.setAttribute('d', v ? shape : ''); p.mouthClip.setAttribute('d', v ? shape : 'M0 0');
    p.inner.setAttribute('cy', 262 + v * 14);
    p.lip.setAttribute('d', v ? `M128 ${corner - 4}Q200 ${top} 272 ${corner - 4}` : `M128 202Q200 ${mood === 'pensando' ? 222 : 246} 272 202`);
    if (tongue) {
      tongue.t += dt * 1000;
      const k = tongue.t < 130 ? tongue.t / 130 : Math.max(0, 1 - (tongue.t - 170) / 190), q = Math.min(1, k);
      p.tongue.setAttribute('d', `M200 226Q${200 + tongue.x * q * 0.5} ${226 + tongue.y * q * 0.5 + 18 * q} ${200 + tongue.x * q} ${226 + tongue.y * q}`);
      if (tongue.t >= 130 && tongue.hit) { tongue.hit(); tongue.hit = null; }
      if (tongue.t > 360) { tongue = null; p.tongue.removeAttribute('d'); joy = 0.9; }
    }
    if (calm) return;
    hop = Math.max(0, hop - dt * 2.4);
    const jump = Math.sin(hop * Math.PI) * -46;
    const tilt = { parado: Math.sin(t * 0.9) * 2, ouvindo: 7 + Math.sin(t * 1.6) * 1.5, pensando: -6 + Math.sin(t * 2) * 2, falando: Math.sin(t * 3.1) * 3 }[mood];
    const nod = mood === 'falando' ? -open * 9 : Math.sin(t * 1.7) * 2;
    svg.style.transform = jump ? `translateY(${jump / 420 * r.height}px)` : '';
    p.head.setAttribute('transform', `translate(0 ${nod.toFixed(1)}) rotate(${tilt.toFixed(2)} 200 260)`);
    p.body.setAttribute('transform', `translate(0 ${(388 * -0.012 * Math.sin(t * 1.7)).toFixed(2)}) scale(1 ${(1 + 0.012 * Math.sin(t * 1.7)).toFixed(4)})`);
    p.tail.setAttribute('transform', `rotate(${(Math.sin(t * (mood === 'parado' ? 1.1 : 2.4)) * (joy ? 12 : 5)).toFixed(2)} 246 340)`);
    const wave = joy > 0 ? 1 : 0; // comemora com a mão
    const lift = wave ? `rotate(${(-118 + Math.sin(t * 14) * 14).toFixed(1)} 262 304)` : '';
    p.arm.setAttribute('transform', lift); p.hand.setAttribute('transform', lift);
  }
  requestAnimationFrame(frame);

  const lango = {
    get mood() { return mood; },
    set mood(m) { if (m === mood) return; if (m === 'ouvindo') wink = 1; mood = m; look.next = 0; if (m !== 'falando') target = 0; },
    voice(v) { target = Math.min(1, v); },
    color(theme) { for (const [k, v] of Object.entries(theme)) box.style.setProperty(`--lango-${k}`, v); },
    hop() { hop = 1; joy = Math.max(joy, 0.8); },
    /* Joga a língua até um ponto da tela. */
    lick(x, y, hit) {
      const r = svg.getBoundingClientRect(), k = 400 / r.width;
      if (!tongue) tongue = { t: 0, x: (x - r.left) * k - 200, y: (y - r.top) * k - 226, hit };
    },
  };
  box.addEventListener('click', () => { const r = svg.getBoundingClientRect(); lango.lick(r.left + r.width * (0.5 + (Math.random() - 0.5) * 1.1), r.top - r.height * 0.05); });
  return lango;
}

/* A mosca do cenário: clicar nela faz o Lango caçar. */
export function createFly(area, getLango) {
  if (calm) return;
  const fly = Object.assign(document.createElement('button'), { className: 'fly', type: 'button', tabIndex: -1 });
  fly.setAttribute('aria-hidden', 'true');
  fly.innerHTML = '<svg viewBox="0 0 40 30"><g class="wings"><ellipse cx="14" cy="9" rx="9" ry="6"/><ellipse cx="27" cy="9" rx="9" ry="6"/></g><ellipse cx="20" cy="18" rx="10" ry="8" fill="#2a2420"/><circle cx="15" cy="15" r="3" fill="#ff6b4a"/><circle cx="25" cy="15" r="3" fill="#ff6b4a"/></svg>';
  area.append(fly);
  const seed = Math.random() * 9;
  setInterval(() => {
    if (!area.offsetParent && area !== document.body) return;
    const t = performance.now() / 1000 + seed;
    fly.style.left = `${50 + Math.sin(t * 0.37) * 34 + Math.sin(t * 1.9) * 4}%`;
    fly.style.top = `${30 + Math.sin(t * 0.53) * 17 + Math.cos(t * 2.3) * 4}%`;
  }, 120);
  fly.onclick = (e) => {
    e.stopPropagation();
    const r = fly.getBoundingClientRect();
    getLango().lick(r.left + r.width / 2, r.top + r.height / 2, () => { fly.hidden = true; setTimeout(() => { fly.hidden = false; }, 3500); });
  };
}
