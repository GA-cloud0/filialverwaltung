import { rahmen, mitte, kanten, kurzname, breite, farbe, ORTE, FLAECHEN } from './plan.js';
import { t } from './i18n.js';

const BODEN = 0xf6f4ee;
const FLAECHE = 0xe3e3dc;
const MAUER = 0xbfc4bd;
const GRUEN = 0x006935;
const WAND_H = 0.9;
const SOCKEL = 1.05;
const RASTER = 200;
const NEIGUNG = 0.6;

function fern(q, p) {
  let drin = false, weite = Infinity;
  for (let i = 0, j = p.length - 1; i < p.length; j = i++) {
    const a = p[i], b = p[j];
    if ((a[1] > q[1]) !== (b[1] > q[1]) && q[0] < (b[0] - a[0]) * (q[1] - a[1]) / (b[1] - a[1]) + a[0]) drin = !drin;
    const d = [b[0] - a[0], b[1] - a[1]], l2 = d[0] * d[0] + d[1] * d[1];
    const s = l2 ? Math.max(0, Math.min(1, ((q[0] - a[0]) * d[0] + (q[1] - a[1]) * d[1]) / l2)) : 0;
    weite = Math.min(weite, Math.hypot(q[0] - a[0] - d[0] * s, q[1] - a[1] - d[1] * s));
  }
  return drin ? 0 : weite;
}

export class Plan3D {
  constructor(host, tipp) {
    this.host = host;
    this.tipp = tipp;
    this.T = null;
    this.items = null;
    this.version = '';
    this.marke = {};
    this.gewaehlt = [];
    this.dinge = {};
    this.drehpunkte = {};
    this.punktVon = {};
    this.schilder = [];
    this.zeiger = new Map();
    this.wartet = false;
  }

  async laden() {
    if (this.T) return;
    const T = await import('./lib/three.module.min.js');
    this.renderer = new T.WebGLRenderer({ antialias: true, alpha: true });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    this.canvas = this.renderer.domElement;
    this.canvas.className = 'plan3d';
    this.host.append(this.canvas);
    this.scene = new T.Scene();
    this.scene.add(new T.HemisphereLight(0xffffff, 0xd6d6cc, 2.2));
    const sonne = new T.DirectionalLight(0xffffff, 1.6);
    sonne.position.set(-0.5, 1, 0.35);
    this.scene.add(sonne);
    this.huelle = new T.Group();
    this.extra = new T.Group();
    this.deko = new T.Group();
    this.zeichen = new T.Group();
    this.scene.add(this.huelle, this.extra, this.deko, this.zeichen);
    this.kamera = new T.PerspectiveCamera(36, 1, 0.5, 600);
    this.ziel = new T.Vector3(0, 0.6, 0);
    this.strahl = new T.Raycaster();
    this.T = T;
    this.binden();
  }

  async zeige(items, modell, version) {
    await this.laden();
    const v = modell ? String(version) : '';
    if (v !== this.version) {
      this.modellWeg();
      if (modell) await this.modellEin(modell);
      this.version = this.wurzel ? v : '';
    }
    this.items = items;
    this.r = rahmen(items);
    if (!this.wurzel) {
      this.mx = (this.r.x1 + this.r.x2) / 2;
      this.my = (this.r.y1 + this.r.y2) / 2;
    }
    this.bauen();
    this.groesse(true);
  }

  sichtbar(an) {
    if (!this.canvas) return;
    this.canvas.style.display = an ? '' : 'none';
    if (an) this.groesse(false);
  }

  raeumen(gruppe) {
    const weg = [];
    gruppe.traverse((o) => { if (o !== gruppe) weg.push(o); });
    weg.forEach((o) => {
      if (o.geometry) o.geometry.dispose();
      if (o.material) {
        if (o.material.map) o.material.map.dispose();
        o.material.dispose();
      }
    });
    gruppe.clear();
  }

  modellWeg() {
    if (this.wurzel) {
      Object.keys(this.drehpunkte).forEach((id) => this.scene.remove(this.drehpunkte[id]));
      this.scene.remove(this.wurzel);
      const fort = (o) => {
        if (o.geometry) o.geometry.dispose();
        if (o.material) (Array.isArray(o.material) ? o.material : [o.material]).forEach((m) => {
          if (m.map) m.map.dispose();
          m.dispose();
        });
      };
      this.wurzel.traverse(fort);
      Object.keys(this.drehpunkte).forEach((id) => this.drehpunkte[id].traverse(fort));
    }
    this.wurzel = null;
    this.drehpunkte = {};
    this.punktVon = {};
    this.modellNetze = [];
  }

  async modellEin(puffer) {
    const T = this.T;
    const { GLTFLoader, MeshoptDecoder } = await import('./lib/gltf.min.js');
    const lader = new GLTFLoader();
    lader.setMeshoptDecoder(MeshoptDecoder);
    const szene = await new Promise((gut, schlecht) => lader.parse(puffer, '', (g) => gut(g.scene), schlecht));
    const lage = szene.userData.orte || {};
    const m = szene.userData.mitte;
    if (!m) throw new Error('Modell ohne Lage');
    this.mx = m[0];
    this.my = m[1];
    this.basis = lage;
    this.scene.add(szene);
    this.scene.updateMatrixWorld(true);
    const nach = {};
    szene.traverse((o) => {
      const key = o.userData && o.userData.o;
      if (!key) return;
      const glieder = String(key).split('+').filter((id) => lage[id]);
      if (!glieder.length) return;
      if (!nach[key]) nach[key] = { glieder, teile: [] };
      nach[key].teile.push(o);
    });
    Object.keys(nach).forEach((key) => {
      const g = nach[key];
      const bx = g.glieder.reduce((s, id) => s + lage[id][0], 0) / g.glieder.length;
      const by = g.glieder.reduce((s, id) => s + lage[id][1], 0) / g.glieder.length;
      const punkt = new T.Group();
      punkt.position.set(bx - this.mx, 0, this.my - by);
      punkt.userData.glieder = g.glieder;
      punkt.userData.basis = [bx, by];
      this.scene.add(punkt);
      punkt.updateMatrixWorld(true);
      g.teile.forEach((o) => punkt.attach(o));
      punkt.traverse((o) => { if (o.isMesh) this.modellNetze.push(o); });
      this.drehpunkte[key] = punkt;
      g.glieder.forEach((id) => { this.punktVon[id] = punkt; });
    });
    this.wurzel = szene;
  }

  W(p) {
    return [p[0] - this.mx, this.my - p[1]];
  }

  prisma(p, unten, oben) {
    const T = this.T;
    const form = new T.Shape(p.map((q) => new T.Vector2(q[0] - this.mx, q[1] - this.my)));
    const geo = new T.ExtrudeGeometry(form, { depth: oben - unten, bevelEnabled: false });
    geo.rotateX(-Math.PI / 2);
    geo.translate(0, unten, 0);
    return geo;
  }

  koerper(gruppe, geo, farbwert) {
    const T = this.T;
    const mesh = new T.Mesh(geo, new T.MeshLambertMaterial({ color: farbwert }));
    gruppe.add(mesh);
    return mesh;
  }

  mauer(a, b, dicke) {
    const T = this.T;
    const A = this.W(a), B = this.W(b);
    const len = Math.hypot(B[0] - A[0], B[1] - A[1]);
    if (len < 0.02) return;
    const mesh = this.koerper(this.huelle, new T.BoxGeometry(len + dicke, WAND_H, dicke), MAUER);
    mesh.position.set((A[0] + B[0]) / 2, WAND_H / 2, (A[1] + B[1]) / 2);
    mesh.rotation.y = -Math.atan2(B[1] - A[1], B[0] - A[0]);
  }

  aussen(umriss, eingaenge) {
    const auf = (q, a, b) => {
      const d = [b[0] - a[0], b[1] - a[1]], l2 = d[0] * d[0] + d[1] * d[1];
      if (!l2) return null;
      const s = ((q[0] - a[0]) * d[0] + (q[1] - a[1]) * d[1]) / l2;
      const fuss = [a[0] + d[0] * s, a[1] + d[1] * s];
      return Math.hypot(q[0] - fuss[0], q[1] - fuss[1]) < 0.08 && s > -0.01 && s < 1.01 ? s : null;
    };
    umriss.forEach((a, i) => {
      const b = umriss[(i + 1) % umriss.length];
      let luecke = null;
      eingaenge.forEach((e) => {
        const s1 = auf(e.p[0], a, b), s2 = auf(e.p[1], a, b);
        if (s1 !== null && s2 !== null) luecke = [Math.min(s1, s2), Math.max(s1, s2)];
      });
      const punkt = (s) => [a[0] + (b[0] - a[0]) * s, a[1] + (b[1] - a[1]) * s];
      if (!luecke) this.mauer(a, b, 0.16);
      else {
        this.mauer(a, punkt(luecke[0]), 0.16);
        this.mauer(punkt(luecke[1]), b, 0.16);
      }
    });
  }

  leinwand(w, hoehe) {
    const canvas = document.createElement('canvas');
    canvas.width = Math.ceil(w * RASTER);
    canvas.height = Math.ceil(hoehe * RASTER);
    return canvas;
  }

  bild(canvas) {
    const T = this.T;
    const b = new T.CanvasTexture(canvas);
    b.colorSpace = T.SRGBColorSpace;
    b.anisotropy = this.renderer.capabilities.getMaxAnisotropy();
    return b;
  }

  schild(text, lang, kurz, pille) {
    const T = this.T;
    const fs = Math.min(0.5, kurz - 0.1, (lang - 0.12) / breite(text));
    if (fs < 0.13) return null;
    const w = breite(text) * fs + (pille ? 0.3 : 0.1), hoehe = fs * (pille ? 1.7 : 1.3);
    const canvas = this.leinwand(w, hoehe);
    const g = canvas.getContext('2d');
    if (pille) {
      const r = canvas.height * 0.3;
      const x = 4, y = 4, bw = canvas.width - 8, bh = canvas.height - 8;
      g.fillStyle = 'rgba(255,255,255,0.92)';
      g.beginPath();
      g.moveTo(x + r, y);
      g.arcTo(x + bw, y, x + bw, y + bh, r);
      g.arcTo(x + bw, y + bh, x, y + bh, r);
      g.arcTo(x, y + bh, x, y, r);
      g.arcTo(x, y, x + bw, y, r);
      g.closePath();
      g.fill();
    }
    g.font = '600 ' + Math.round(fs * RASTER) + 'px system-ui, "Segoe UI", "PingFang SC", "Microsoft YaHei", sans-serif';
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.fillStyle = '#1e3428';
    g.fillText(text, canvas.width / 2, canvas.height / 2 + fs * RASTER * 0.04);
    const mesh = new T.Mesh(new T.PlaneGeometry(w, hoehe), new T.MeshBasicMaterial({ map: this.bild(canvas), transparent: true, depthWrite: false }));
    mesh.rotation.order = 'YXZ';
    mesh.rotation.x = -Math.PI / 2;
    mesh.renderOrder = 2;
    return mesh;
  }

  beschriften(p, text, hoch, pille) {
    if (!text) return;
    const k = kanten(p);
    const mesh = this.schild(text, k.lang, pille ? Math.min(0.6, Math.max(0.4, k.kurz)) : k.kurz, pille);
    if (!mesh) return;
    const m = this.W(mitte(p));
    mesh.position.set(m[0], hoch + 0.02, m[1]);
    mesh.userData.alpha = k.winkel;
    this.deko.add(mesh);
    this.schilder.push(mesh);
  }

  bauen() {
    const T = this.T;
    [this.huelle, this.extra, this.deko].forEach((g) => this.raeumen(g));
    this.dinge = {};
    this.schilder = [];
    const items = this.items;
    const mitModell = !!this.wurzel;

    if (!mitModell) {
      const eingaenge = items.filter((i) => i.typ === 'eingang' || i.typ === 'ausgang');
      items.filter((i) => i.typ === 'umriss').forEach((i) => {
        this.koerper(this.huelle, this.prisma(i.p, -0.14, 0), BODEN);
        this.aussen(i.p, eingaenge);
      });
      items.filter((i) => FLAECHEN.indexOf(i.typ) >= 0).forEach((i) => {
        this.koerper(this.huelle, this.prisma(i.p, 0, 0.02), FLAECHE);
        this.beschriften(i.p, t('t_' + i.typ), 0.02, false);
      });
      items.filter((i) => i.typ === 'wand').forEach((i) => {
        for (let n = 0; n + 1 < i.p.length; n++) this.mauer(i.p[n], i.p[n + 1], 0.1);
      });
      items.filter((i) => i.typ === 'saeule').forEach((i) => this.koerper(this.huelle, this.prisma(i.p, 0, 2.5), 0xcdd0c9));
    }

    const nachId = {};
    items.forEach((i) => { nachId[i.id] = i; });
    Object.keys(this.drehpunkte).forEach((key) => {
      const punkt = this.drehpunkte[key];
      const da = punkt.userData.glieder.map((id) => nachId[id]).filter((i) => i && ORTE.indexOf(i.typ) >= 0);
      punkt.visible = da.length > 0;
      if (!da.length) return;
      let dx = 0, dy = 0;
      da.forEach((i) => {
        const c = mitte(i.p), b = this.basis[i.id];
        dx += (c[0] - b[0]) / da.length;
        dy += (c[1] - b[1]) / da.length;
      });
      const erster = da[0];
      punkt.position.set(punkt.userData.basis[0] + dx - this.mx, 0, this.my - punkt.userData.basis[1] - dy);
      punkt.rotation.y = Math.atan2(erster.p[1][1] - erster.p[0][1], erster.p[1][0] - erster.p[0][0]) - this.basis[erster.id][2];
      if (punkt.userData.hoch === undefined) punkt.userData.hoch = new T.Box3().setFromObject(punkt).max.y;
    });

    items.filter((i) => ORTE.indexOf(i.typ) >= 0).forEach((i) => {
      const unten = i.typ === 'insel' ? SOCKEL : 0;
      let oben = Math.max(i.h || 1, unten + 0.35);
      const punkt = mitModell ? this.punktVon[i.id] : null;
      if (punkt) {
        if (isFinite(punkt.userData.hoch)) oben = Math.max(oben, punkt.userData.hoch);
      } else {
        const geo = this.prisma(i.p, unten, oben);
        const f = new T.Color(farbe(i));
        const mesh = this.koerper(this.extra, geo, f);
        mesh.userData.id = i.id;
        this.extra.add(new T.LineSegments(new T.EdgesGeometry(geo), new T.LineBasicMaterial({ color: f.clone().multiplyScalar(0.6) })));
      }
      this.dinge[i.id] = { item: i, oben };
      this.beschriften(i.p, kurzname(i), oben, mitModell || i.typ === 'insel');
    });
    this.scene.updateMatrixWorld(true);
    this.malen();
  }

  marken(marke) {
    this.marke = marke || {};
    this.malen();
  }

  wahl(ids) {
    this.gewaehlt = ids || [];
    this.malen();
  }

  zahl(n) {
    const T = this.T;
    const canvas = this.leinwand(0.64, 0.64);
    const g = canvas.getContext('2d'), m = canvas.width / 2;
    g.fillStyle = '#16211b';
    g.beginPath();
    g.arc(m, m, m - 6, 0, Math.PI * 2);
    g.fill();
    g.lineWidth = 8;
    g.strokeStyle = '#ffffff';
    g.stroke();
    g.font = '700 ' + Math.round(m * 1.05) + 'px system-ui, sans-serif';
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.fillStyle = '#ffffff';
    g.fillText(String(n), m, m + 4);
    const s = new T.Sprite(new T.SpriteMaterial({ map: this.bild(canvas), depthTest: false }));
    s.scale.set(0.7, 0.7, 1);
    s.renderOrder = 4;
    return s;
  }

  malen() {
    if (!this.T || !this.items) return;
    const T = this.T;
    this.raeumen(this.zeichen);
    Object.keys(this.marke).forEach((id) => {
      const d = this.dinge[id];
      if (!d || !this.marke[id]) return;
      const m = this.W(mitte(d.item.p));
      const s = this.zahl(this.marke[id]);
      s.position.set(m[0], d.oben + 0.6, m[1]);
      this.zeichen.add(s);
    });
    this.gewaehlt.forEach((id) => {
      const d = this.dinge[id];
      if (!d) return;
      const c = mitte(d.item.p);
      const weit = (r) => d.item.p.map((q) => {
        const v = [q[0] - c[0], q[1] - c[1]], l = Math.hypot(v[0], v[1]) || 1;
        return [q[0] + v[0] / l * r, q[1] + v[1] / l * r];
      });
      const ring = new T.Mesh(this.prisma(weit(0.24), 0.004, 0.05), new T.MeshBasicMaterial({ color: GRUEN }));
      const huelle = new T.Mesh(this.prisma(weit(0.05), 0.05, d.oben + 0.03),
        new T.MeshBasicMaterial({ color: GRUEN, transparent: true, opacity: 0.3, depthWrite: false }));
      huelle.renderOrder = 3;
      const kegel = new T.Mesh(new T.ConeGeometry(0.42, 0.95, 24), new T.MeshBasicMaterial({ color: GRUEN }));
      const m = this.W(c);
      kegel.rotation.x = Math.PI;
      kegel.position.set(m[0], d.oben + 1.6, m[1]);
      this.zeichen.add(ring, huelle, kegel);
    });
    this.zeichne();
  }

  groesse(neu) {
    if (!this.T || !this.items) return;
    const w = this.host.clientWidth, hoehe = this.host.clientHeight;
    if (!w || !hoehe) return;
    const anders = w !== this.w || hoehe !== this.h;
    this.w = w;
    this.h = hoehe;
    this.renderer.setSize(w, hoehe, false);
    this.kamera.aspect = w / hoehe;
    this.kamera.updateProjectionMatrix();
    if ((neu && !this.bewegt) || (anders && !this.bewegt) || this.dist === undefined) this.start();
    else this.blick();
  }

  passt(az, dist) {
    const T = this.T;
    this.az = az;
    this.pol = NEIGUNG;
    this.dist = dist;
    this.ziel.set(0, 0.6, 0);
    this.stellen();
    this.kamera.updateMatrixWorld();
    const hx = this.r.w / 2, hz = this.r.l / 2;
    for (const x of [-hx, hx]) for (const y of [0, 2.3]) for (const z of [-hz, hz]) {
      const v = new T.Vector3(x, y, z).project(this.kamera);
      if (Math.abs(v.x) > 0.95 || Math.abs(v.y) > 0.93) return false;
    }
    return true;
  }

  abstand(az) {
    let a = 4, b = 400;
    for (let i = 0; i < 24; i++) {
      const m = (a + b) / 2;
      if (this.passt(az, m)) b = m;
      else a = m;
    }
    return b;
  }

  start() {
    const vorn = this.abstand(0), seite = this.abstand(-Math.PI / 2);
    const quer = seite < vorn;
    this.az = quer ? -Math.PI / 2 : 0;
    this.pol = NEIGUNG;
    this.dist = quer ? seite : vorn;
    this.fern = Math.max(vorn, seite) * 1.3;
    this.ziel.set(0, 0.6, 0);
    this.bewegt = false;
    this.blick();
  }

  stellen() {
    const sp = Math.sin(this.pol), cp = Math.cos(this.pol);
    this.kamera.position.set(
      this.ziel.x + this.dist * sp * Math.sin(this.az),
      this.ziel.y + this.dist * cp,
      this.ziel.z + this.dist * sp * Math.cos(this.az));
    this.kamera.lookAt(this.ziel);
  }

  blick() {
    this.pol = Math.max(0.05, Math.min(1.5, this.pol));
    this.dist = Math.max(2, Math.min(this.fern || 300, this.dist));
    this.ziel.x = Math.max(-this.r.w / 2, Math.min(this.r.w / 2, this.ziel.x));
    this.ziel.z = Math.max(-this.r.l / 2, Math.min(this.r.l / 2, this.ziel.z));
    this.stellen();
    const vx = -Math.sin(this.az), vz = -Math.cos(this.az);
    this.schilder.forEach((s) => {
      const a = s.userData.alpha;
      const ux = -Math.sin(a), uz = -Math.cos(a);
      s.rotation.y = ux * vx + uz * vz < -0.001 ? a + Math.PI : a;
    });
    this.zeichne();
  }

  zeichne() {
    if (this.wartet || !this.T) return;
    this.wartet = true;
    requestAnimationFrame(() => {
      this.wartet = false;
      if (this.canvas.style.display !== 'none') this.renderer.render(this.scene, this.kamera);
    });
  }

  schieben(dx, dy) {
    const m = this.dist * Math.tan(this.kamera.fov * Math.PI / 360) * 2 / this.h;
    const rx = Math.cos(this.az), rz = -Math.sin(this.az);
    const fx = -Math.sin(this.az), fz = -Math.cos(this.az);
    this.ziel.x += (-dx * rx + dy * fx / Math.max(0.35, Math.cos(this.pol))) * m;
    this.ziel.z += (-dx * rz + dy * fz / Math.max(0.35, Math.cos(this.pol))) * m;
  }

  treffer(p) {
    const T = this.T;
    this.strahl.setFromCamera(new T.Vector2(p[0] / this.w * 2 - 1, -(p[1] / this.h) * 2 + 1), this.kamera);
    const ziele = this.extra.children.filter((o) => o.isMesh).concat((this.modellNetze || []).filter((o) => {
      let sichtbar = true;
      for (let e = o; e; e = e.parent) if (!e.visible) sichtbar = false;
      return sichtbar;
    }));
    const hit = this.strahl.intersectObjects(ziele, false)[0];
    if (!hit) return '';
    for (let o = hit.object; o; o = o.parent) {
      if (o.userData && o.userData.id) return o.userData.id;
      if (o.userData && o.userData.glieder) return this.glied(o.userData.glieder, hit.point);
    }
    return '';
  }

  glied(glieder, punkt) {
    const da = glieder.filter((id) => this.dinge[id]);
    if (da.length < 2) return da[0] || '';
    const q = [punkt.x + this.mx, this.my - punkt.z];
    let wahl = '', weite = Infinity;
    da.forEach((id) => {
      const d = fern(q, this.dinge[id].item.p);
      if (d < weite) {
        weite = d;
        wahl = id;
      }
    });
    return wahl;
  }

  binden() {
    const c = this.canvas;
    const ort = (e) => {
      const r = c.getBoundingClientRect();
      return [e.clientX - r.left, e.clientY - r.top];
    };
    const paar = () => {
      const p = Array.from(this.zeiger.values());
      return { d: Math.hypot(p[0][0] - p[1][0], p[0][1] - p[1][1]), x: (p[0][0] + p[1][0]) / 2, y: (p[0][1] + p[1][1]) / 2 };
    };
    c.addEventListener('contextmenu', (e) => e.preventDefault());
    c.addEventListener('pointerdown', (e) => {
      c.setPointerCapture(e.pointerId);
      this.zeiger.set(e.pointerId, ort(e));
      if (this.zeiger.size === 1) this.anfang = { p: ort(e), weit: false, schub: e.button === 2 || e.shiftKey };
      else if (this.anfang) this.anfang.weit = true;
      if (this.zeiger.size === 2) this.kniff = paar();
    });
    c.addEventListener('pointermove', (e) => {
      if (!this.zeiger.has(e.pointerId)) return;
      const vorher = this.zeiger.get(e.pointerId), jetzt = ort(e);
      this.zeiger.set(e.pointerId, jetzt);
      if (this.zeiger.size === 1 && this.anfang) {
        if (Math.hypot(jetzt[0] - this.anfang.p[0], jetzt[1] - this.anfang.p[1]) > 6) this.anfang.weit = true;
        if (!this.anfang.weit) return;
        if (this.anfang.schub) this.schieben(jetzt[0] - vorher[0], jetzt[1] - vorher[1]);
        else {
          this.az -= (jetzt[0] - vorher[0]) * 0.006;
          this.pol -= (jetzt[1] - vorher[1]) * 0.005;
        }
        this.bewegt = true;
        this.blick();
      } else if (this.zeiger.size === 2 && this.kniff) {
        const neu = paar();
        this.dist *= (this.kniff.d || 1) / (neu.d || 1);
        this.schieben(neu.x - this.kniff.x, neu.y - this.kniff.y);
        this.kniff = neu;
        this.bewegt = true;
        this.blick();
      }
    });
    const ende = (e) => {
      if (!this.zeiger.has(e.pointerId)) return;
      this.zeiger.delete(e.pointerId);
      this.kniff = null;
      if (e.type === 'pointerup' && this.zeiger.size === 0 && this.anfang && !this.anfang.weit) this.tipp(this.treffer(this.anfang.p));
      if (this.zeiger.size === 0) this.anfang = null;
    };
    c.addEventListener('pointerup', ende);
    c.addEventListener('pointercancel', ende);
    c.addEventListener('wheel', (e) => {
      e.preventDefault();
      this.dist *= Math.exp(e.deltaY * 0.0012);
      this.bewegt = true;
      this.blick();
    }, { passive: false });
    c.addEventListener('dblclick', () => this.start());
  }
}
