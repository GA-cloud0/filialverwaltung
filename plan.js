import { t } from './i18n.js';

const NS = 'http://www.w3.org/2000/svg';

export const ORTE = ['regal', 'kuehlregal', 'insel', 'truhe', 'kasse', 'kuehlraum', 'tisch', 'display'];
export const FLAECHEN = ['buero', 'treppe', 'aufzug', 'packplatz'];
export const FARBEN = {
  regal: '#cde6c5', kuehlregal: '#badaf5', truhe: '#dbebfa', insel: '#b0d9ab',
  kasse: '#fae0b0', kuehlraum: '#afd0f0', tisch: '#e1e1db', display: '#ffcfa1'
};
export const PALETTE = [
  '#cde6c5', '#b0d9ab', '#bde5da', '#badaf5', '#c8cef4', '#dfc8f1',
  '#f5c8db', '#ffcfa1', '#fae0b0', '#f3eb9d', '#e1e1db'
];

const REIHENFOLGE = ['kuehlraum', 'regal', 'kuehlregal', 'truhe', 'kasse', 'tisch', 'insel', 'display'];
const RAND = 14;
const ZOOM_MAX = 10;

function el(tag, attrs) {
  const e = document.createElementNS(NS, tag);
  Object.keys(attrs || {}).forEach((k) => e.setAttribute(k, attrs[k]));
  return e;
}

function r3(n) {
  return Math.round(n * 1000) / 1000;
}

export function farbe(item) {
  return item.f || FARBEN[item.typ] || '#e1e1db';
}

export function dunkel(hex, k) {
  const n = parseInt(hex.slice(1), 16);
  const teil = (s) => ('0' + Math.round(((n >> s) & 255) * k).toString(16)).slice(-2);
  return '#' + teil(16) + teil(8) + teil(0);
}

export function rahmen(items) {
  const umriss = items.filter((i) => i.typ === 'umriss');
  const quelle = umriss.length ? umriss : items;
  let x1 = Infinity, y1 = Infinity, x2 = -Infinity, y2 = -Infinity;
  quelle.forEach((i) => i.p.forEach((p) => {
    x1 = Math.min(x1, p[0]);
    y1 = Math.min(y1, p[1]);
    x2 = Math.max(x2, p[0]);
    y2 = Math.max(y2, p[1]);
  }));
  return { x1, y1, x2, y2, w: x2 - x1, l: y2 - y1 };
}

export function mitte(p) {
  let x = 0, y = 0;
  p.forEach((q) => {
    x += q[0];
    y += q[1];
  });
  return [x / p.length, y / p.length];
}

export function rechteck(p) {
  const c = mitte(p);
  const u = [p[1][0] - p[0][0], p[1][1] - p[0][1]], v = [p[2][0] - p[1][0], p[2][1] - p[1][1]];
  return { cx: c[0], cy: c[1], a: Math.hypot(u[0], u[1]), b: Math.hypot(v[0], v[1]), w: Math.atan2(u[1], u[0]) * 180 / Math.PI };
}

export function ecken(r) {
  const w = r.w * Math.PI / 180;
  const u = [Math.cos(w) * r.a / 2, Math.sin(w) * r.a / 2], v = [-Math.sin(w) * r.b / 2, Math.cos(w) * r.b / 2];
  const q = (su, sv) => [Math.round((r.cx + su * u[0] + sv * v[0]) * 100) / 100, Math.round((r.cy + su * u[1] + sv * v[1]) * 100) / 100];
  return [q(-1, -1), q(1, -1), q(1, 1), q(-1, 1)];
}

export function kanten(p) {
  if (p.length !== 4) {
    let x1 = Infinity, y1 = Infinity, x2 = -Infinity, y2 = -Infinity;
    p.forEach((q) => {
      x1 = Math.min(x1, q[0]);
      y1 = Math.min(y1, q[1]);
      x2 = Math.max(x2, q[0]);
      y2 = Math.max(y2, q[1]);
    });
    const quer = x2 - x1 >= y2 - y1;
    return { lang: quer ? x2 - x1 : y2 - y1, kurz: quer ? y2 - y1 : x2 - x1, winkel: quer ? 0 : Math.PI / 2 };
  }
  const a = [p[1][0] - p[0][0], p[1][1] - p[0][1]], b = [p[2][0] - p[1][0], p[2][1] - p[1][1]];
  const la = Math.hypot(a[0], a[1]), lb = Math.hypot(b[0], b[1]);
  const v = la >= lb ? a : b;
  return { lang: Math.max(la, lb), kurz: Math.min(la, lb), winkel: Math.atan2(v[1], v[0]) };
}

export function breite(text) {
  let n = 0;
  for (const c of String(text)) n += c.charCodeAt(0) > 0x2e80 ? 1 : 0.6;
  return n;
}

export function kurzname(item) {
  if (item.typ === 'display') {
    const m = /^[A-Za-z]+0*(\d+)$/.exec(item.name);
    if (m) return m[1];
  }
  return item.name;
}

export function name(item) {
  return item.name || t('t_' + item.typ);
}

export class Plan2D {
  constructor(host, hoerer) {
    this.host = host;
    this.hoerer = hoerer;
    this.svg = el('svg', { class: 'plan2d' });
    this.welt = el('g');
    this.svg.append(this.welt);
    host.append(this.svg);
    this.items = null;
    this.marke = {};
    this.gewaehlt = [];
    this.bearbeitbar = false;
    this.quer = null;
    this.k = 1;
    this.tx = 0;
    this.ty = 0;
    this.zeiger = new Map();
    this.binden();
  }

  zeige(items, behalten) {
    this.items = items;
    this.neu = true;
    if (!behalten) {
      this.k = 1;
      this.tx = 0;
      this.ty = 0;
    }
    this.groesse();
  }

  sichtbar(an) {
    this.svg.style.display = an ? '' : 'none';
    if (an) this.groesse();
  }

  groesse() {
    if (!this.items) return;
    const w = this.host.clientWidth, hoehe = this.host.clientHeight;
    if (!w || !hoehe) return;
    const r = rahmen(this.items);
    const sHoch = Math.min((w - 2 * RAND) / r.w, (hoehe - 2 * RAND) / r.l);
    const sQuer = Math.min((w - 2 * RAND) / r.l, (hoehe - 2 * RAND) / r.w);
    const quer = sQuer > sHoch;
    this.w = w;
    this.h = hoehe;
    this.s = quer ? sQuer : sHoch;
    this.cw = quer ? r.l : r.w;
    this.ch = quer ? r.w : r.l;
    this.ox = (w - this.cw * this.s) / 2;
    this.oy = (hoehe - this.ch * this.s) / 2;
    this.svg.setAttribute('viewBox', '0 0 ' + w + ' ' + hoehe);
    if (quer !== this.quer || this.neu) {
      this.quer = quer;
      this.neu = false;
      this.P = quer ? (p) => [r.y2 - p[1], r.x2 - p[0]] : (p) => [p[0] - r.x1, r.y2 - p[1]];
      this.bauen();
    }
    this.lage();
  }

  punkte(p) {
    return p.map((q) => {
      const m = this.P(q);
      return r3(m[0]) + ',' + r3(m[1]);
    }).join(' ');
  }

  bauen() {
    const g = this.welt;
    g.textContent = '';
    const items = this.items;
    items.filter((i) => i.typ === 'umriss').forEach((i) => g.append(el('polygon', { class: 'umriss', points: this.punkte(i.p) })));
    items.filter((i) => FLAECHEN.indexOf(i.typ) >= 0).forEach((i) => {
      g.append(el('polygon', { class: 'flaeche', points: this.punkte(i.p) }));
      const text = this.schrift(i.p, t('t_' + i.typ), 0.44, 'ftext');
      if (text) g.append(text);
    });
    items.filter((i) => i.typ === 'saeule').forEach((i) => g.append(el('polygon', { class: 'saeule', points: this.punkte(i.p) })));
    items.filter((i) => i.typ === 'wand').forEach((i) => g.append(el('polyline', { class: 'wand', points: this.punkte(i.p) })));
    items.filter((i) => i.typ === 'eingang' || i.typ === 'ausgang').forEach((i) => this.eingang(g, i));

    this.dinge = {};
    REIHENFOLGE.forEach((typ) => items.filter((i) => i.typ === typ).forEach((i) => {
      const f = farbe(i);
      const ding = el('g', { class: 'ding', 'data-id': i.id });
      ding.append(el('polygon', { points: this.punkte(i.p), fill: f, stroke: dunkel(f, 0.62) }));
      const text = kurzname(i);
      if (text && i.typ === 'insel') this.pille(ding, i.p, text, dunkel(f, 0.62));
      else if (text) {
        const s = this.schrift(i.p, text, 0.5, '');
        if (s) ding.append(s);
      }
      g.append(ding);
      this.dinge[i.id] = { ding, item: i };
    }));
    this.oben = el('g', { class: 'oben' });
    g.append(this.oben);
    this.malen();
  }

  lagebild(p) {
    const k = kanten(p.map((q) => this.P(q)));
    let grad = k.winkel * 180 / Math.PI;
    while (grad > 90) grad -= 180;
    while (grad <= -90) grad += 180;
    if (grad === 90) grad = -90;
    const m = this.P(mitte(p));
    return { lang: k.lang, kurz: k.kurz, grad, x: m[0], y: m[1] };
  }

  schrift(p, text, max, klasse) {
    const b = this.lagebild(p);
    const n = breite(text);
    const entlang = Math.min(max, b.kurz - 0.1, (b.lang - 0.12) / n);
    const quer = Math.min(max, b.lang - 0.1, (b.kurz - 0.12) / n);
    let gradQuer = b.grad > 0 ? b.grad - 90 : b.grad + 90;
    if (gradQuer === 90) gradQuer = -90;
    const a = { grad: b.grad, fs: entlang }, c = { grad: gradQuer, fs: quer };
    const flach = Math.abs(a.grad) <= Math.abs(c.grad) ? a : c, steil = flach === a ? c : a;
    const wahl = flach.fs >= steil.fs * 0.75 ? flach : steil;
    const grad = wahl.grad, fs = wahl.fs;
    if (fs < 0.2) return null;
    const s = el('text', {
      class: klasse, x: r3(b.x), y: r3(b.y), 'font-size': r3(fs),
      transform: grad ? 'rotate(' + r3(grad) + ' ' + r3(b.x) + ' ' + r3(b.y) + ')' : ''
    });
    s.textContent = text;
    return s;
  }

  pille(ding, p, text, rand) {
    const b = this.lagebild(p);
    const fs = 0.3, w = breite(text) * fs + 0.26, hoehe = 0.46;
    const dreh = b.grad ? 'rotate(' + r3(b.grad) + ' ' + r3(b.x) + ' ' + r3(b.y) + ')' : '';
    ding.append(el('rect', {
      class: 'pille', x: r3(b.x - w / 2), y: r3(b.y - hoehe / 2), width: r3(w), height: hoehe, rx: 0.12, stroke: rand, transform: dreh
    }));
    const s = el('text', { x: r3(b.x), y: r3(b.y), 'font-size': fs, transform: dreh });
    s.textContent = text;
    ding.append(s);
  }

  eingang(g, i) {
    const a = this.P(i.p[0]), b = this.P(i.p[1]);
    g.append(el('line', { class: 'eingang', x1: r3(a[0]), y1: r3(a[1]), x2: r3(b[0]), y2: r3(b[1]) }));
    const m = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
    const c = [this.cw / 2, this.ch / 2];
    const d = [b[0] - a[0], b[1] - a[1]], len = Math.hypot(d[0], d[1]) || 1;
    let n = [-d[1] / len, d[0] / len];
    if ((c[0] - m[0]) * n[0] + (c[1] - m[1]) * n[1] < 0) n = [-n[0], -n[1]];
    const u = [d[0] / len, d[1] / len];
    const kopf = i.typ === 'ausgang' ? -0.5 : 0.75, fuss = i.typ === 'ausgang' ? 0.4 : -0.15;
    const spitze = [m[0] + n[0] * kopf, m[1] + n[1] * kopf];
    const l = [m[0] + n[0] * fuss - u[0] * 0.5, m[1] + n[1] * fuss - u[1] * 0.5];
    const r = [m[0] + n[0] * fuss + u[0] * 0.5, m[1] + n[1] * fuss + u[1] * 0.5];
    g.append(el('polygon', { class: 'pfeil', points: [spitze, l, r].map((q) => r3(q[0]) + ',' + r3(q[1])).join(' ') }));
  }

  marken(marke) {
    this.marke = marke || {};
    this.malen();
  }

  wahl(ids) {
    this.gewaehlt = ids || [];
    this.malen();
  }

  malen() {
    if (!this.dinge) return;
    this.oben.textContent = '';
    this.gewaehlt.forEach((id) => {
      const d = this.dinge[id];
      if (d) this.oben.append(el('polygon', { class: 'auswahl', points: this.punkte(d.item.p) }));
    });
    Object.keys(this.marke).forEach((id) => {
      const d = this.dinge[id], n = this.marke[id];
      if (!d || !n) return;
      let x = -Infinity, y = Infinity;
      d.item.p.forEach((q) => {
        const s = this.P(q);
        x = Math.max(x, s[0]);
        y = Math.min(y, s[1]);
      });
      this.oben.append(el('circle', { class: 'blase', cx: r3(x), cy: r3(y), r: 0.3 }));
      const s = el('text', { class: 'blasentext', x: r3(x), y: r3(y), 'font-size': 0.34 });
      s.textContent = String(n);
      this.oben.append(s);
    });
  }

  lage() {
    const bw = this.cw * this.s * this.k, bh = this.ch * this.s * this.k;
    const frei = 80;
    this.tx = Math.max(frei - this.ox - bw, Math.min(this.w - frei - this.ox, this.tx));
    this.ty = Math.max(frei - this.oy - bh, Math.min(this.h - frei - this.oy, this.ty));
    if (this.k === 1) {
      this.tx = 0;
      this.ty = 0;
    }
    this.welt.setAttribute('transform',
      'translate(' + r3(this.ox + this.tx) + ' ' + r3(this.oy + this.ty) + ') scale(' + r3(this.s * this.k) + ')');
  }

  zoom(faktor, px, py) {
    const k = Math.max(1, Math.min(ZOOM_MAX, this.k * faktor));
    const f = k / this.k;
    this.tx = px - this.ox - (px - this.ox - this.tx) * f;
    this.ty = py - this.oy - (py - this.oy - this.ty) * f;
    this.k = k;
    this.lage();
  }

  meter(dsx, dsy) {
    const m = 1 / (this.s * this.k);
    return this.quer ? [-dsy * m, -dsx * m] : [dsx * m, -dsy * m];
  }

  binden() {
    const s = this.svg;
    const ort = (e) => {
      const r = s.getBoundingClientRect();
      return [e.clientX - r.left, e.clientY - r.top];
    };
    const paar = () => {
      const p = Array.from(this.zeiger.values());
      return { d: Math.hypot(p[0][0] - p[1][0], p[0][1] - p[1][1]), x: (p[0][0] + p[1][0]) / 2, y: (p[0][1] + p[1][1]) / 2 };
    };
    s.addEventListener('pointerdown', (e) => {
      s.setPointerCapture(e.pointerId);
      this.zeiger.set(e.pointerId, ort(e));
      if (this.zeiger.size === 1) {
        const ding = e.target.closest ? e.target.closest('.ding') : null;
        const id = ding ? ding.getAttribute('data-id') : '';
        this.start = { p: ort(e), id, weit: false, zug: this.bearbeitbar && !!id && this.gewaehlt.indexOf(id) >= 0 };
      } else if (this.start) {
        this.start.weit = true;
        this.start.zug = false;
      }
      if (this.zeiger.size === 2) this.kniff = paar();
    });
    s.addEventListener('pointermove', (e) => {
      if (!this.zeiger.has(e.pointerId)) return;
      const vorher = this.zeiger.get(e.pointerId), jetzt = ort(e);
      this.zeiger.set(e.pointerId, jetzt);
      if (this.zeiger.size === 1 && this.start) {
        if (Math.hypot(jetzt[0] - this.start.p[0], jetzt[1] - this.start.p[1]) > 6) this.start.weit = true;
        if (!this.start.weit) return;
        if (this.start.zug) {
          const d = this.meter(jetzt[0] - vorher[0], jetzt[1] - vorher[1]);
          this.start.gezogen = true;
          this.hoerer.zieh(this.start.id, d[0], d[1]);
        } else if (this.k > 1) {
          this.tx += jetzt[0] - vorher[0];
          this.ty += jetzt[1] - vorher[1];
          this.lage();
        }
      } else if (this.zeiger.size === 2 && this.kniff) {
        const neu = paar();
        this.tx += neu.x - this.kniff.x;
        this.ty += neu.y - this.kniff.y;
        this.zoom(neu.d / (this.kniff.d || 1), neu.x, neu.y);
        this.kniff = neu;
      }
    });
    const ende = (e) => {
      if (!this.zeiger.has(e.pointerId)) return;
      this.zeiger.delete(e.pointerId);
      this.kniff = null;
      if (this.zeiger.size === 0 && this.start) {
        if (this.start.gezogen) this.hoerer.ziehEnde(this.start.id);
        else if (e.type === 'pointerup' && !this.start.weit) this.hoerer.tipp(this.start.id);
        this.start = null;
      }
    };
    s.addEventListener('pointerup', ende);
    s.addEventListener('pointercancel', ende);
    s.addEventListener('wheel', (e) => {
      e.preventDefault();
      const p = ort(e);
      this.zoom(Math.exp(-e.deltaY * 0.0016), p[0], p[1]);
    }, { passive: false });
    s.addEventListener('dblclick', () => {
      if (this.bearbeitbar) return;
      this.k = 1;
      this.lage();
    });
  }
}
