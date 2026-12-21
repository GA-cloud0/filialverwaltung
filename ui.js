const NS = 'http://www.w3.org/2000/svg';

const PFADE = {
  plus: '<path d="M12 5v14M5 12h14"/>',
  zurueck: '<path d="M15 5l-7 7 7 7"/>',
  haken: '<path d="M5 12.5l4.5 4.5L19 7.5"/>',
  kreuz: '<path d="M6 6l12 12M18 6L6 18"/>',
  klammer: '<path d="M20 11.5l-8.2 8.2a5 5 0 0 1-7.1-7.1l8.5-8.5a3.4 3.4 0 0 1 4.8 4.8l-8.4 8.4a1.8 1.8 0 0 1-2.5-2.5l7.7-7.7"/>',
  kalender: '<rect x="4" y="5.5" width="16" height="14.5" rx="2.5"/><path d="M4 10h16M8.5 3.5v4M15.5 3.5v4"/>',
  ort: '<path d="M12 21s-6.5-5.8-6.5-11a6.5 6.5 0 0 1 13 0c0 5.2-6.5 11-6.5 11z"/><circle cx="12" cy="10" r="2.3"/>',
  person: '<circle cx="12" cy="8.5" r="3.7"/><path d="M4.5 20a7.5 7.5 0 0 1 15 0"/>',
  tuer: '<path d="M14 4h4.5A1.5 1.5 0 0 1 20 5.5v13a1.5 1.5 0 0 1-1.5 1.5H14M10 8l-4 4 4 4M6 12h9"/>',
  schluessel: '<circle cx="8" cy="15.5" r="4"/><path d="M11 12.5L20 4M16.5 7.5l2.5 2.5M14 10l2 2"/>',
  stift: '<path d="M4 20l1-4.5L16.5 4a2 2 0 0 1 3 0l.5.5a2 2 0 0 1 0 3L8.5 19 4 20z"/>',
  eimer: '<path d="M4.5 7h15M9.5 7V4.5h5V7M6.5 7l1 12.5h9l1-12.5"/>',
  uhr: '<circle cx="12" cy="12" r="8.5"/><path d="M12 7.5V12l3 2"/>',
  liste: '<path d="M9 6.5h11M9 12h11M9 17.5h11"/><circle cx="4.7" cy="6.5" r="1"/><circle cx="4.7" cy="12" r="1"/><circle cx="4.7" cy="17.5" r="1"/>',
  karte: '<path d="M9 4.5L3.5 6.5v13L9 17.5l6 2 5.5-2v-13L15 6.5l-6-2zM9 4.5v13M15 6.5v13"/>',
  datei: '<path d="M7 3.5h7l4 4v13H7z"/><path d="M14 3.5v4h4"/>',
  neu: '<path d="M19.5 12a7.5 7.5 0 1 1-2.2-5.3M19.5 4.5v4.5H15"/>',
  laden: '<path d="M4 9.5l1.6-5h12.8l1.6 5M4 9.5v10h16v-10M4 9.5h16M9.5 19.5v-5h5v5"/>',
  gruppe: '<circle cx="9" cy="8.5" r="3.2"/><path d="M3 19.5a6 6 0 0 1 12 0M16 5.6a3.2 3.2 0 0 1 0 5.8M17.5 14a6 6 0 0 1 3.5 5.5"/>',
  wuerfel: '<path d="M12 3.5l7.5 4.2v8.6L12 20.5l-7.5-4.2V7.7L12 3.5zM4.5 7.7L12 12l7.5-4.3M12 12v8.5"/>',
  kopie: '<rect x="8.5" y="8.5" width="11" height="11" rx="2"/><path d="M15.5 8.5v-2a2 2 0 0 0-2-2h-7a2 2 0 0 0-2 2v7a2 2 0 0 0 2 2h2"/>',
  hoch: '<path d="M12 16V5M7.5 9.5L12 5l4.5 4.5M5 19.5h14"/>',
  leer: '<circle cx="12" cy="12" r="8.5"/><path d="M8 12.5l2.8 2.8L16 9.8"/>'
};

export function icon(name) {
  const el = document.createElementNS(NS, 'svg');
  el.setAttribute('viewBox', '0 0 24 24');
  el.setAttribute('class', 'icon');
  el.setAttribute('aria-hidden', 'true');
  el.innerHTML = PFADE[name] || '';
  return el;
}

export function h(tag, attrs, ...kinder) {
  const el = document.createElement(tag);
  const a = attrs || {};
  Object.keys(a).forEach((k) => {
    const v = a[k];
    if (v === null || v === undefined || v === false) return;
    if (k === 'class') el.className = v;
    else if (k.slice(0, 2) === 'on') el.addEventListener(k.slice(2), v);
    else if (k === 'value') el.value = v;
    else if (v === true) el.setAttribute(k, '');
    else el.setAttribute(k, v);
  });
  anhaengen(el, kinder);
  return el;
}

function anhaengen(el, kinder) {
  kinder.forEach((k) => {
    if (k === null || k === undefined || k === false) return;
    if (Array.isArray(k)) anhaengen(el, k);
    else el.append(k);
  });
}

export function knopf(klasse, inhalt, klick, attrs) {
  return h('button', Object.assign({ type: 'button', class: klasse, onclick: klick }, attrs || {}), inhalt);
}

let meldungUhr = 0;

export function melde(text, fehler) {
  let el = document.getElementById('meldung');
  if (!el) {
    el = h('div', { id: 'meldung', role: 'status' });
    document.body.append(el);
  }
  el.textContent = text;
  el.className = 'sichtbar' + (fehler ? ' fehler' : '');
  clearTimeout(meldungUhr);
  meldungUhr = setTimeout(() => { el.className = ''; }, 2600);
}

export function dialog(inhalt, zu) {
  const hinten = h('div', {
    class: 'dialog',
    onpointerdown: (e) => {
      if (e.target === hinten) schliessen();
    }
  }, h('div', { class: 'blatt' }, inhalt));
  function taste(e) {
    if (e.key === 'Escape') schliessen();
  }
  function schliessen() {
    document.removeEventListener('keydown', taste);
    hinten.remove();
    if (zu) zu();
  }
  document.addEventListener('keydown', taste);
  document.body.append(hinten);
  return schliessen;
}
