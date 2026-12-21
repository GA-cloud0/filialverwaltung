import { ruf, rid } from './api.js';

const LAGER = 'filialverwaltung-modelle';
const TEIL = 3 * 1024 * 1024;
const offen = new Map();

function istGzip(bytes) {
  return bytes.length > 2 && bytes[0] === 0x1f && bytes[1] === 0x8b;
}

async function strom(bytes, art) {
  const s = new Blob([bytes]).stream().pipeThrough(art === 'ein' ? new CompressionStream('gzip') : new DecompressionStream('gzip'));
  return new Uint8Array(await new Response(s).arrayBuffer());
}

function base64(blob) {
  return new Promise((gut, schlecht) => {
    const r = new FileReader();
    r.onload = () => gut(String(r.result).replace(/^data:[^,]*,/, ''));
    r.onerror = () => schlecht(new Error('e_typ'));
    r.readAsDataURL(blob);
  });
}

async function ausLager(name) {
  try {
    const lager = await caches.open(LAGER);
    const hit = await lager.match(name);
    return hit ? new Uint8Array(await hit.arrayBuffer()) : null;
  } catch (err) {
    return null;
  }
}

async function insLager(name, vorsatz, bytes) {
  try {
    const lager = await caches.open(LAGER);
    const alte = await lager.keys();
    await Promise.all(alte.filter((a) => new URL(a.url).pathname.indexOf(vorsatz) >= 0).map((a) => lager.delete(a)));
    await lager.put(name, new Response(bytes, { headers: { 'Content-Type': 'application/octet-stream' } }));
  } catch (err) {
    return;
  }
}

async function hole(filiale, info, fortschritt) {
  const vorsatz = '/modell/' + encodeURIComponent(filiale) + '/';
  const name = vorsatz + info.v;
  let bytes = await ausLager(name);
  if (!bytes) {
    const teile = [];
    for (let i = 0; i < info.teile; i++) {
      const r = await ruf('modell', { filiale, teil: i }, true);
      if (!r.ok || r.v !== info.v) return null;
      teile.push(Uint8Array.from(atob(r.data), (c) => c.charCodeAt(0)));
      if (fortschritt) fortschritt((i + 1) / info.teile);
    }
    bytes = new Uint8Array(teile.reduce((n, t) => n + t.length, 0));
    let stelle = 0;
    teile.forEach((t) => {
      bytes.set(t, stelle);
      stelle += t.length;
    });
    await insLager(name, vorsatz, bytes);
  }
  if (!istGzip(bytes)) return bytes.buffer;
  if (typeof DecompressionStream === 'undefined') return null;
  return (await strom(bytes, 'aus')).buffer;
}

export function modellLaden(filiale, info, fortschritt) {
  const key = filiale + ':' + info.v;
  if (!offen.has(key)) {
    offen.set(key, hole(filiale, info, fortschritt).catch(() => null).then((b) => {
      if (!b) offen.delete(key);
      return b;
    }));
  }
  return offen.get(key);
}

export async function modellHochladen(filiale, datei, fortschritt) {
  let bytes = new Uint8Array(await datei.arrayBuffer());
  if (!istGzip(bytes) && typeof CompressionStream !== 'undefined') bytes = await strom(bytes, 'ein');
  const teile = Math.max(1, Math.ceil(bytes.length / TEIL));
  const upload = rid().slice(0, 16);
  let antwort = null;
  for (let i = 0; i < teile; i++) {
    const data = await base64(new Blob([bytes.subarray(i * TEIL, (i + 1) * TEIL)]));
    antwort = await ruf('modellTeil', { filiale, upload, teile, teil: i, data }, true);
    if (!antwort.ok) return antwort;
    if (fortschritt) fortschritt((i + 1) / teile);
  }
  return antwort;
}
