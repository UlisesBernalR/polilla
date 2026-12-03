'use strict';
const TOTAL = 15, ITER = 150000, SAVE = 'polilla-v1';
const $ = s => document.querySelector(s);
const el = (tag, props = {}) => Object.assign(document.createElement(tag), props);
const norm = s => s.toLowerCase().normalize('NFD').replace(/[^a-z0-9]/g, '');
const bytes = b => Uint8Array.from(atob(b), c => c.charCodeAt(0));
const pad = n => String(n).padStart(2, '0');

const chapters = [];          // capítulos ya abiertos
let keys = [];                // llaves escritas por el jugador
let urls = [];

const store = {
  get() { try { return JSON.parse(localStorage.getItem(SAVE)) || {}; } catch { return {}; } },
  set(patch) { try { localStorage.setItem(SAVE, JSON.stringify({ ...this.get(), ...patch })); } catch {} },
  clear() { try { localStorage.removeItem(SAVE); } catch {} }
};

function load(n) {
  const id = pad(n);
  if (window.SEALED && SEALED[id]) return Promise.resolve(SEALED[id]);
  return new Promise((ok, no) => {
    const s = el('script', { src: `f/${id}.js` });
    s.onload = () => ok(SEALED[id]);
    s.onerror = () => { s.remove(); no(new Error('red')); };
    document.head.append(s);
  });
}

async function open(n, secret) {
  const box = await load(n);
  const base = await crypto.subtle.importKey('raw', new TextEncoder().encode(secret), 'PBKDF2', false, ['deriveKey']);
  const key = await crypto.subtle.deriveKey(
    { name: 'PBKDF2', hash: 'SHA-256', salt: bytes(box.s), iterations: ITER },
    base, { name: 'AES-GCM', length: 256 }, false, ['decrypt']);
  const plain = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: bytes(box.i) }, key, bytes(box.d));
  return JSON.parse(new TextDecoder().decode(plain));
}

function nav(current) {
  $('#nav').replaceChildren(...chapters.map((c, i) => {
    const b = el('button', { textContent: i === TOTAL - 1 ? '☀' : i + 1, title: c.title, onclick: () => show(i) });
    b.setAttribute('aria-current', i === current);
    return b;
  }));
}

function show(i) {
  const c = chapters[i], main = $('#main');
  urls.forEach(URL.revokeObjectURL); urls = [];
  store.set({ at: i });
  nav(i);
  main.replaceChildren(el('h2', { textContent: c.title }));
  if (c.specimen) main.append(el('p', { className: 'ej', textContent: `Ejemplar n.º ${c.specimen}` }));
  const story = el('div', { innerHTML: c.html });
  main.append(story);

  const box = el('div'); main.append(box);
  const assets = () => c.assets.forEach(a => {
    const url = URL.createObjectURL(new Blob([bytes(a.b64)], { type: a.mime }));
    urls.push(url);
    const f = el('figure');
    if (a.kind === 'image') f.append(el('img', { src: url, alt: a.name }));
    if (a.kind === 'audio') f.append(el('audio', { src: url, controls: true }));
    f.append(el('a', { className: 'dl', href: url, download: a.name, textContent: `Descargar ${a.name}` }));
    box.append(f);
  });
  if (c.gadget === 'night' && new Date().getHours() < 19) {
    box.append(el('p', { className: 'aviso', textContent: 'La cinta guarda silencio. Vuelve entre las 7 de la tarde y la medianoche.' }));
  } else assets();
  if (c.gadget === 'walk') walk(box, c.wings);

  if (c.hints.length) hints(main, c, i);
  if (i === TOTAL - 1) return;
  if (chapters[i + 1]) {
    main.append(el('p', { className: 'aviso', textContent: 'Frasco abierto.' }));
    return;
  }
  const form = el('form');
  const input = el('input', { placeholder: 'Escribe la llave', autocomplete: 'off', autocapitalize: 'off', spellcheck: false });
  input.setAttribute('aria-label', 'Llave');
  const btn = el('button', { textContent: 'Abrir' });
  const msg = el('p', { id: 'msg' });
  msg.setAttribute('role', 'status');
  form.append(input, btn); main.append(form, msg);
  form.onsubmit = async e => {
    e.preventDefault();
    const k = norm(input.value);
    if (!k) return;
    btn.disabled = true; msg.textContent = 'Probando la llave…';
    try {
      chapters[i + 1] = await open(i + 2, k);
      keys[i] = k; store.set({ keys });
      show(i + 1); scrollTo(0, 0);
    } catch (err) {
      btn.disabled = false;
      msg.textContent = err.message === 'red' ? 'No pude cargar el frasco. Revisa tu conexión.' : 'La cerradura no se mueve.';
    }
  };
}

function hints(main, c, i) {
  const wrap = el('div', { className: 'hints' });
  const used = store.get().hints || {};
  let n = used[i] || 0, sure = false;
  const btn = el('button', { className: 'link' });
  const all = [...c.hints, `La llave es ${c.solution}.`];
  const paint = () => {
    wrap.replaceChildren(...all.slice(0, n).map(t => el('p', { textContent: t })));
    btn.textContent = n >= all.length ? '' : n === all.length - 1
      ? (sure ? '¿Seguro? Toca otra vez para ver la solución' : 'Rendirme en este frasco') : `Pedir pista ${n + 1} de ${all.length - 1}`;
    btn.hidden = n >= all.length;
    wrap.append(btn);
  };
  btn.onclick = () => {
    if (n === all.length - 1 && !sure) { sure = true; return paint(); }
    n++; sure = false; used[i] = n; store.set({ hints: used }); paint();
  };
  paint(); main.append(wrap);
}

function walk(box, [A, B]) {
  const state = () => store.get().walk || {};
  const out = el('div'), status = el('p', { className: 'aviso' }), btn = el('button');
  status.setAttribute('role', 'status');
  const dist = (a, b) => {
    const r = Math.PI / 180, dLat = (b.lat - a.lat) * r, dLon = (b.lon - a.lon) * r;
    const h = Math.sin(dLat / 2) ** 2 + Math.cos(a.lat * r) * Math.cos(b.lat * r) * Math.sin(dLon / 2) ** 2;
    return 12742000 * Math.asin(Math.sqrt(h));
  };
  const paint = () => {
    const w = state();
    out.replaceChildren();
    if (w.step >= 2) out.append(el('p', { className: 'cifra', textContent: A }));
    if (w.step >= 3) out.append(el('p', { className: 'cifra', textContent: B }));
    btn.hidden = w.step >= 3;
    btn.textContent = !w.step ? 'Marcar mi punto de partida' : w.step === 1 ? 'Ya me alejé' : 'Ya regresé';
    if (!w.step) status.textContent = 'Desde donde estés, tendrás que alejarte al menos 200 metros en línea recta.';
    else if (w.step === 1) status.textContent = 'Punto marcado. Camina.';
    else if (w.step === 2) status.textContent = 'Primera ala encontrada. Ahora vuelve a donde empezaste.';
    else status.textContent = 'Tienes las dos alas.';
  };
  btn.onclick = () => {
    if (!navigator.geolocation) { status.textContent = 'Este navegador no puede saber dónde estás. Prueba en tu teléfono.'; return; }
    btn.disabled = true; status.textContent = 'Buscándote…';
    navigator.geolocation.getCurrentPosition(pos => {
      btn.disabled = false;
      const { latitude: lat, longitude: lon, accuracy } = pos.coords;
      if (accuracy > 80) { status.textContent = 'La señal es muy imprecisa. Sal a cielo abierto, activa la ubicación precisa e inténtalo de nuevo.'; return; }
      const w = state(), here = { lat, lon };
      if (!w.step) store.set({ walk: { step: 1, start: here } });
      else {
        const d = dist(w.start, here);
        if (w.step === 1 && d >= 200) store.set({ walk: { step: 2, start: w.start } });
        else if (w.step === 2 && d <= 60) store.set({ walk: { step: 3 } });
        else { status.textContent = `Estás a unos ${Math.round(d)} m de tu punto de partida.`; return; }
      }
      paint();
    }, () => { btn.disabled = false; status.textContent = 'No pude leer tu ubicación. Revisa el permiso del navegador.'; },
    { enableHighAccuracy: true, timeout: 20000, maximumAge: 0 });
  };
  box.append(status, btn, out);
  paint();
}

$('#reset').onclick = e => {
  const b = e.target;
  if (b.dataset.sure) { store.clear(); location.reload(); return; }
  b.dataset.sure = 1; b.textContent = '¿Seguro? Toca otra vez para borrar todo';
  setTimeout(() => { delete b.dataset.sure; b.textContent = 'Borrar mi progreso'; }, 4000);
};

(async () => {
  if (!window.crypto || !crypto.subtle) {
    $('#main').textContent = 'Abre esta página por https o desde un navegador actualizado.';
    return;
  }
  try {
    chapters[0] = await open(1, 'polilla');
    const saved = store.get();
    for (const k of saved.keys || []) {
      if (!k || chapters.length >= TOTAL) break;
      chapters.push(await open(chapters.length + 1, k));
      keys.push(k);
    }
    show(Math.min(saved.at ?? chapters.length - 1, chapters.length - 1));
  } catch {
    if (chapters.length) show(chapters.length - 1);
    else $('#main').textContent = 'No pude encender la lámpara. Recarga la página.';
  }
})();
