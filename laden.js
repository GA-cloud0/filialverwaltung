import { ORTE } from './plan.js';

const ARTEN = {
  shelf: 'regal', wall_shelf: 'regal', endcap: 'regal', corner: 'regal', round: 'regal',
  chest: 'truhe', upper_shelf: 'insel', wall_cold: 'kuehlregal', upright: 'kuehlregal',
  checkout: 'kasse', cold_room: 'kuehlraum', worktable: 'tisch', display: 'display'
};
const TYPEN = ['umriss', 'wand', 'saeule', 'eingang', 'ausgang', 'buero', 'treppe', 'aufzug', 'packplatz'].concat(ORTE);
const TUER = 0.7;

function falsch() {
  return new Error('e_format');
}

function r2(n) {
  return Math.round(n * 100) / 100;
}

function T(p) {
  return [r2(p[1]), r2(p[0])];
}

function objekt(text, marke) {
  const start = text.indexOf(marke) + marke.length;
  if (start < marke.length) throw falsch();
  let tiefe = 0, inText = false;
  for (let i = start; i < text.length; i++) {
    const c = text[i];
    if (inText) {
      if (c === '\\') i += 1;
      else if (c === '"') inText = false;
    } else if (c === '"') inText = true;
    else if (c === '{') tiefe += 1;
    else if (c === '}') {
      tiefe -= 1;
      if (tiefe === 0) return JSON.parse(text.slice(start, i + 1));
    }
  }
  throw falsch();
}

function nummer(code, vergeben) {
  const kasse = /^KASSE\s*(\d+)$/i.exec(code);
  const basis = (kasse ? 'K' + kasse[1] : String(code).replace(/[^A-Za-z0-9_.-]/g, '')).slice(0, 18) || 'X';
  let id = basis;
  for (let n = 2; vergeben[id]; n++) id = basis + '-' + n;
  vergeben[id] = true;
  return id;
}

function tuer(eintrag, umriss, hinaus) {
  const d = [eintrag.direction[0] - eintrag.p[0], eintrag.direction[1] - eintrag.p[1]];
  const l = Math.hypot(d[0], d[1]) || 1, z = hinaus ? -1 : 1;
  const dir = [d[0] / l * z, d[1] / l * z];
  let best = null;
  umriss.forEach((a, i) => {
    const b = umriss[(i + 1) % umriss.length];
    const e = [b[0] - a[0], b[1] - a[1]];
    const nenner = dir[0] * e[1] - dir[1] * e[0];
    if (Math.abs(nenner) < 1e-9) return;
    const w = [a[0] - eintrag.p[0], a[1] - eintrag.p[1]];
    const t = (w[0] * e[1] - w[1] * e[0]) / nenner, s = (w[0] * dir[1] - w[1] * dir[0]) / nenner;
    if (t < -0.5 || s < 0 || s > 1) return;
    if (!best || Math.abs(t) < Math.abs(best.t)) best = { t, a, e, s, len: Math.hypot(e[0], e[1]) };
  });
  if (!best) return null;
  const halb = Math.min(TUER, best.len / 2) / best.len;
  const s1 = Math.max(0, best.s - halb), s2 = Math.min(1, best.s + halb);
  return [s1, s2].map((s) => [best.a[0] + best.e[0] * s, best.a[1] + best.e[1] * s]);
}

function aufRand(w, umriss) {
  const nah = (p, q) => Math.hypot(p[0] - q[0], p[1] - q[1]) < 0.03;
  return umriss.some((a, i) => {
    const b = umriss[(i + 1) % umriss.length];
    return (nah(w.a, a) && nah(w.b, b)) || (nah(w.a, b) && nah(w.b, a));
  });
}

function mitte(p) {
  return [p.reduce((s, q) => s + q[0], 0) / p.length, p.reduce((s, q) => s + q[1], 0) / p.length];
}

function lage(orte) {
  const out = {};
  orte.forEach((o) => {
    const c = mitte(o.p);
    out[o.id] = [
      Math.round(c[0] * 1000) / 1000, Math.round(c[1] * 1000) / 1000,
      Math.round(Math.atan2(o.p[1][1] - o.p[0][1], o.p[1][0] - o.p[0][0]) * 10000) / 10000
    ];
  });
  return out;
}

export function konto(name) {
  return String(name).toLowerCase().replace(/ä/g, 'ae').replace(/ö/g, 'oe').replace(/ü/g, 'ue').replace(/ß/g, 'ss')
    .replace(/[^a-z0-9]/g, '').slice(0, 30);
}

export function ausBeispiel(text) {
  const L = objekt(text, 'const L=');
  if (!L || !/^goasia-layout-3\./.test(String(L.schema)) || !Array.isArray(L.outer) || !Array.isArray(L.fixtures) || !L.stores || !L.stores[0]) throw falsch();
  const items = [{ id: 'U', name: '', typ: 'umriss', p: L.outer.map(T), h: 0 }];
  (L.entries || []).forEach((e, i) => {
    const hinaus = /出口|Ausgang/.test(String(e.label));
    const strecke = tuer(e, L.outer, hinaus);
    if (strecke) items.push({ id: (hinaus ? 'AUS' : 'EIN') + (i + 1), name: '', typ: hinaus ? 'ausgang' : 'eingang', p: strecke.map(T), h: 0 });
  });
  (L.walls || []).filter((w) => !aufRand(w, L.outer)).forEach((w, i) => {
    items.push({ id: 'W' + ('0' + (i + 1)).slice(-2), name: '', typ: 'wand', p: [T(w.a), T(w.b)], h: 0 });
  });
  (L.columns || []).forEach((c, i) => {
    const p = Array.isArray(c) ? [[c[0], c[1]], [c[2], c[1]], [c[2], c[3]], [c[0], c[3]]] : c.polygon;
    items.push({ id: 'P' + (i + 1), name: '', typ: 'saeule', p: p.map(T), h: 0 });
  });
  const vergeben = {}, nachBeispiel = {};
  items.forEach((i) => { vergeben[i.id] = true; });
  L.fixtures.forEach((f) => {
    const id = nummer(f.code, vergeben);
    nachBeispiel[f.id] = id;
    items.push({
      id, name: /^KASSE/i.test(f.code) ? id : String(f.code), typ: ARTEN[f.type] || 'display',
      p: f.polygon.map(T), h: r2((Number(f.zBase) || 0) + (Number(f.h) || 1))
    });
  });
  const xs = items[0].p.map((p) => p[0]), ys = items[0].p.map((p) => p[1]);
  return {
    key: String(L.stores[0].id || ''), name: String(L.stores[0].name || ''), items,
    modell: {
      nachBeispiel,
      mitte: [(Math.min(...xs) + Math.max(...xs)) / 2, (Math.min(...ys) + Math.max(...ys)) / 2],
      orte: lage(items.filter((i) => ORTE.indexOf(i.typ) >= 0))
    }
  };
}

export function ausJson(text) {
  let d;
  try {
    d = JSON.parse(text);
  } catch (err) {
    throw falsch();
  }
  if (!d || !Array.isArray(d.zeilen)) throw falsch();
  const items = d.zeilen.map((z) => {
    if (!z || TYPEN.indexOf(z.typ) < 0 || !Array.isArray(z.punkte)) throw falsch();
    const i = { id: String(z.id), name: String(z.name || ''), typ: z.typ, p: z.punkte, h: Number(z.hoehe) || 0 };
    if (z.farbe) i.f = String(z.farbe);
    return i;
  });
  return { key: String(d.key || ''), name: String(d.name || ''), konto: String(d.konto || ''), items, modell: null };
}

export function zeilen(d, name, kontoName) {
  const zeile = (i) => '  ' + JSON.stringify({ id: i.id, name: i.name, typ: i.typ, punkte: i.p, hoehe: i.h });
  return '{\n "key": ' + JSON.stringify(d.key) + ',\n "name": ' + JSON.stringify(name) + ',\n "konto": ' + JSON.stringify(kontoName) +
    ',\n "zeilen": [\n' + d.items.map(zeile).join(',\n') + '\n ]\n}\n';
}

export function glbAnpassen(bytes, info) {
  const sicht = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  if (bytes.length < 28 || sicht.getUint32(0, true) !== 0x46546c67 || sicht.getUint32(16, true) !== 0x4e4f534a) throw falsch();
  const laenge = sicht.getUint32(12, true);
  const json = JSON.parse(new TextDecoder().decode(bytes.subarray(20, 20 + laenge)));
  const szene = json.scenes[json.scene || 0];
  if (szene.extras && szene.extras.mitte) return bytes;
  json.nodes.forEach((k) => {
    const id = k.extras && info.nachBeispiel[k.extras.fixtureId];
    if (id) k.extras = { o: id };
    else delete k.extras;
  });
  json.nodes.push({
    name: 'Laden', rotation: [0, Math.SQRT1_2, 0, Math.SQRT1_2],
    translation: [-info.mitte[0], 0, info.mitte[1]], children: szene.nodes
  });
  szene.nodes = [json.nodes.length - 1];
  szene.extras = { mitte: info.mitte, orte: info.orte };
  const kopf = new TextEncoder().encode(JSON.stringify(json));
  const rand = (4 - kopf.length % 4) % 4;
  const rest = bytes.subarray(20 + laenge);
  const out = new Uint8Array(20 + kopf.length + rand + rest.length);
  const neu = new DataView(out.buffer);
  neu.setUint32(0, 0x46546c67, true);
  neu.setUint32(4, 2, true);
  neu.setUint32(8, out.length, true);
  neu.setUint32(12, kopf.length + rand, true);
  neu.setUint32(16, 0x4e4f534a, true);
  out.set(kopf, 20);
  out.fill(0x20, 20 + kopf.length, 20 + kopf.length + rand);
  out.set(rest, 20 + kopf.length + rand);
  return out;
}

export async function modellAusBeispiel(text, info) {
  const a = text.indexOf('<script id="store"');
  if (a < 0) return null;
  const s = text.indexOf('>', a) + 1;
  const roh = atob(text.slice(s, text.indexOf('</script>', s)).trim());
  const gepackt = new Uint8Array(roh.length);
  for (let i = 0; i < roh.length; i++) gepackt[i] = roh.charCodeAt(i);
  const strom = new Blob([gepackt]).stream().pipeThrough(new DecompressionStream('gzip'));
  return glbAnpassen(new Uint8Array(await new Response(strom).arrayBuffer()), info);
}
