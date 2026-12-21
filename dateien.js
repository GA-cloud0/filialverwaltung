import { ruf } from './api.js';

export const MAX_DATEIEN = 10;
export const ANNAHME = 'image/*,.pdf,.docx,.xlsx,.pptx,.txt,.csv';

const MAX_DATEI = 8 * 1024 * 1024;
const KANTE = 1600;
const TYPEN = ['jpg', 'jpeg', 'png', 'pdf', 'docx', 'xlsx', 'pptx', 'txt', 'csv'];
const BILDER = ['jpg', 'jpeg', 'png'];
const geholt = new Map();

function endung(name) {
  const m = /\.([A-Za-z0-9]+)$/.exec(name || '');
  return m ? m[1].toLowerCase() : '';
}

export function istBild(name) {
  return BILDER.indexOf(endung(name)) >= 0;
}

function base64(blob) {
  return new Promise((gut, schlecht) => {
    const r = new FileReader();
    r.onload = () => gut(String(r.result).replace(/^data:[^,]*,/, ''));
    r.onerror = () => schlecht(new Error('e_typ'));
    r.readAsDataURL(blob);
  });
}

async function zeichnung(file) {
  try {
    return await createImageBitmap(file, { imageOrientation: 'from-image' });
  } catch (err) {
    const url = URL.createObjectURL(file);
    try {
      const img = new Image();
      img.src = url;
      await img.decode();
      return img;
    } finally {
      URL.revokeObjectURL(url);
    }
  }
}

async function verkleinert(file) {
  let quelle;
  try {
    quelle = await zeichnung(file);
  } catch (err) {
    throw new Error('e_typ');
  }
  const k = Math.min(1, KANTE / Math.max(quelle.width, quelle.height));
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(quelle.width * k));
  canvas.height = Math.max(1, Math.round(quelle.height * k));
  const g = canvas.getContext('2d');
  g.fillStyle = '#fff';
  g.fillRect(0, 0, canvas.width, canvas.height);
  g.drawImage(quelle, 0, 0, canvas.width, canvas.height);
  if (quelle.close) quelle.close();
  const blob = await new Promise((gut) => canvas.toBlob(gut, 'image/jpeg', 0.82));
  if (!blob) throw new Error('e_typ');
  return blob;
}

export async function lies(file) {
  const bild = /^image\//.test(file.type) || istBild(file.name);
  if (bild) {
    const blob = await verkleinert(file);
    const stamm = String(file.name || 'foto').replace(/\.[A-Za-z0-9]+$/, '') || 'foto';
    return { name: stamm + '.jpg', data: await base64(blob), url: URL.createObjectURL(blob), bild: true };
  }
  if (TYPEN.indexOf(endung(file.name)) < 0) throw new Error('e_typ');
  if (file.size > MAX_DATEI) throw new Error('e_gross');
  return { name: file.name, data: await base64(file), url: '', bild: false };
}

export function holen(aufgabe, datei) {
  if (!geholt.has(datei.id)) {
    const p = ruf('datei', { aufgabe, id: datei.id }, true).then((r) => {
      if (!r.ok) {
        geholt.delete(datei.id);
        return null;
      }
      const bytes = Uint8Array.from(atob(r.data), (c) => c.charCodeAt(0));
      return { url: URL.createObjectURL(new Blob([bytes], { type: r.mime })), name: r.name };
    });
    geholt.set(datei.id, p);
  }
  return geholt.get(datei.id);
}

export function vergiss() {
  geholt.forEach((p) => p.then((d) => { if (d) URL.revokeObjectURL(d.url); }));
  geholt.clear();
}
