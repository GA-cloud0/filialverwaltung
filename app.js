import { BUILD } from './config.js';
import { ruf, rid, setToken, beiLast, beiAuth } from './api.js';
import { t, tag, zeit, sprache, setSprache, vorgabe } from './i18n.js';
import { h, icon, knopf, melde, dialog } from './ui.js';
import { lies, holen, vergiss, istBild, MAX_DATEIEN, ANNAHME } from './dateien.js';
import { Plan2D, name as ortName, farbe, rechteck, ecken, rahmen, ORTE, FARBEN, PALETTE } from './plan.js';
import { modellLaden, modellHochladen } from './modell.js';
import { ausBeispiel, ausJson, modellAusBeispiel, konto as kontoAus } from './laden.js';

const LAGER = 'filialverwaltung';
const ALLE = '*';
const GRUPPEN = ['offen', 'pruefung', 'erledigt'];
const KLASSE = { offen: 'gelb', pruefung: 'blau', erledigt: 'gruen', zurueck: 'rot voll' };

const S = {
  tok: '', ich: null, filialen: [], abteilungen: [], aufgaben: [], nr: null, heute: '', sek: 0,
  filiale: '', tab: 'offen', ansicht: 'liste', modus: '2d', ort: '', offen: '',
  form: null, entwurf: null, verlauf: null, bau: null, neu: null, layouts: {}, alt: false, laeuft: false, version: ''
};

const app = document.getElementById('app');
let buehne = null, plan2 = null, plan3 = null, gezeigt = '', gezeigt3 = '', uhr = 0, gestapelt = false, planLauf = 0, verlaufLauf = '';

function merke() {
  try {
    localStorage.setItem(LAGER, JSON.stringify({ tok: S.tok, sprache: sprache(), filiale: S.filiale, modus: S.modus }));
  } catch (err) {
    return;
  }
}

function gemerkt() {
  try {
    return JSON.parse(localStorage.getItem(LAGER) || '{}') || {};
  } catch (err) {
    return {};
  }
}

function leitung() {
  return !!S.ich && S.ich.rolle !== 'filiale';
}

function technik() {
  return !!S.ich && S.ich.rolle === 'technik';
}

function darf(a) {
  return leitung() && a.darf !== false;
}

function filiale(key) {
  return S.filialen.find((f) => f.key === key) || null;
}

function layout() {
  const f = filiale(S.filiale);
  const l = f && f.layout ? S.layouts[f.key] : null;
  return l && l.v === f.layout ? l : null;
}

function hatPlan() {
  const f = filiale(S.filiale);
  return !!f && !!f.layout;
}

function ding(id) {
  const l = layout();
  return l ? l.items.find((i) => i.id === id) || null : null;
}

function aufgabe(id) {
  return S.aufgaben.find((a) => a.id === id) || null;
}

function gruppe(a) {
  return a.status === 'zurueck' ? 'offen' : a.status;
}

function spaet(a) {
  return gruppe(a) === 'offen' && !!a.faellig && a.faellig < S.heute;
}

function meine() {
  return S.aufgaben.filter((a) => S.filiale === ALLE || a.filiale === S.filiale);
}

function abtName(key) {
  const a = S.abteilungen.find((x) => x.key === key);
  return a && sprache() === 'zh' && a.zh ? a.zh : key;
}

function meineAbteilungen() {
  const alle = S.abteilungen.map((a) => a.key);
  return S.ich.abteilungen ? alle.filter((k) => S.ich.abteilungen.indexOf(k) >= 0) : alle;
}

function sortiert(liste, tab) {
  const z = (iso) => (iso ? new Date(iso).getTime() : 0);
  return liste.slice().sort((a, b) => {
    if (tab === 'offen') {
      const ra = a.status === 'zurueck' ? 0 : 1, rb = b.status === 'zurueck' ? 0 : 1;
      if (ra !== rb) return ra - rb;
      const fa = a.faellig || '9999', fb = b.faellig || '9999';
      if (fa !== fb) return fa < fb ? -1 : 1;
      return z(b.am) - z(a.am);
    }
    if (tab === 'pruefung') return z(a.meldung && a.meldung.am) - z(b.meldung && b.meldung.am);
    return z(b.pruefung && b.pruefung.am) - z(a.pruefung && a.pruefung.am);
  });
}

function nimm(r) {
  S.nr = r.nr;
  S.heute = r.heute;
  S.sek = r.sek;
  S.ich = r.ich;
  S.filialen = r.filialen;
  S.abteilungen = r.abteilungen || [];
  S.aufgaben = r.aufgaben;
  S.version = r.version || '';
  const gueltig = S.filiale === ALLE ? S.filialen.length > 1 : !!filiale(S.filiale);
  if (!gueltig) S.filiale = S.filialen.length === 1 ? S.filialen[0].key : (S.filialen.length ? ALLE : '');
  if (S.offen && !aufgabe(S.offen)) schliesse();
  if (S.bau && S.bau.key !== S.filiale) S.bau = null;
  if (technik()) window.neueFiliale = ladenStart;
  else delete window.neueFiliale;
  merke();
}

function schliesse() {
  S.offen = '';
  S.entwurf = null;
  S.verlauf = null;
}

function fehler(r) {
  if (r.code === 'auth') return;
  let key = { login: 'e_login', locked: 'e_locked', netz: 'e_netz', status: 'e_status', unknown: 'e_status', forbidden: 'e_recht' }[r.code] || 'e_server';
  if (technik() && r.error) console.warn(r.code + ': ' + r.error);
  if (r.code === 'datei') key = { type: 'e_typ', decode: 'e_typ', small: 'e_typ', large: 'e_gross', total: 'e_gross', count: 'e_viele' }[r.grund] || 'e_typ';
  if (r.code === 'eingabe' && r.feld === 'neu') key = 'e_kurz';
  melde(t(key), true);
  if (r.code === 'status' || r.code === 'unknown') frisch(false);
}

async function sende(action, daten, text, danach) {
  if (S.laeuft) return;
  S.laeuft = true;
  document.body.classList.add('laeuft');
  const r = await ruf(action, daten);
  S.laeuft = false;
  document.body.classList.remove('laeuft');
  if (!r.ok) {
    if (r.code === 'eingabe' && S.form && r.feld !== 'neu') {
      S.form.fehler = r.feld;
      zeichne();
    } else fehler(r);
    return;
  }
  if (r.stand) nimm(r.stand);
  if (danach) danach(r);
  if (text) melde(t(text));
  zeichne();
}

function tipptGerade() {
  const el = document.activeElement;
  return !!el && /^(INPUT|TEXTAREA|SELECT)$/.test(el.tagName);
}

async function frisch(still) {
  if (!S.tok) return;
  const r = await ruf('stand', S.nr === null ? {} : { nr: S.nr, heute: S.heute }, still);
  if (!r.ok || r.same) return;
  nimm(r);
  if (still && tipptGerade()) S.alt = true;
  else zeichne();
}

function takt() {
  clearTimeout(uhr);
  if (!S.tok) return;
  uhr = setTimeout(async () => {
    if (document.visibilityState === 'visible') await frisch(true);
    takt();
  }, Math.max(15, S.sek || 60) * 1000);
}

function frei() {
  return !S.form && !S.bau && !S.neu && !(S.entwurf && (S.entwurf.text || S.entwurf.dateien.length)) && !S.laeuft;
}

async function version() {
  if (BUILD === 'dev') return;
  try {
    const r = await fetch('version.txt?' + Date.now(), { cache: 'no-store' });
    const v = (await r.text()).trim();
    if (!r.ok || !v || v === BUILD || !frei() || sessionStorage.getItem(LAGER) === v) return;
    sessionStorage.setItem(LAGER, v);
    location.reload();
  } catch (err) {
    return;
  }
}

function abmelden(lokal) {
  if (!lokal && S.tok) ruf('logout', {}, true);
  clearTimeout(uhr);
  S.tok = '';
  S.ich = null;
  S.aufgaben = [];
  S.filialen = [];
  S.nr = null;
  S.form = null;
  S.bau = null;
  S.neu = null;
  delete window.neueFiliale;
  schliesse();
  setToken('');
  vergiss();
  merke();
  anmeldung();
}

function sprachKnopf() {
  return knopf('sprache', sprache() === 'zh' ? '中' : 'DE', () => {
    setSprache(sprache() === 'zh' ? 'de' : 'zh');
    merke();
    gezeigt = '';
    gezeigt3 = '';
    if (S.ich) zeichne();
    else anmeldung();
  });
}

function nachAnmeldung() {
  S.tab = S.aufgaben.some((a) => a.status === 'pruefung' && darf(a)) ? 'pruefung' : 'offen';
  geruest();
  takt();
}

function anmeldung() {
  buehne = null;
  plan2 = null;
  plan3 = null;
  gezeigt = '';
  gezeigt3 = '';
  const konto = h('input', { name: 'konto', autocomplete: 'username', autocapitalize: 'none', spellcheck: 'false', placeholder: t('konto'), required: true });
  const pw = h('input', { name: 'passwort', type: 'password', autocomplete: 'current-password', placeholder: t('passwort'), required: true });
  const form = h('form', {
    class: 'karte',
    onsubmit: async (e) => {
      e.preventDefault();
      if (S.laeuft) return;
      S.laeuft = true;
      form.classList.add('wartet');
      const r = await ruf('login', { konto: konto.value, passwort: pw.value });
      S.laeuft = false;
      form.classList.remove('wartet');
      if (!r.ok) {
        fehler(r);
        pw.value = '';
        pw.focus();
        return;
      }
      S.tok = r.token;
      setToken(r.token);
      nimm(r);
      nachAnmeldung();
    }
  }, h('img', { class: 'logo', src: 'logo.png', alt: 'go asia' }), konto, pw, h('button', { class: 'haupt' }, t('anmelden')));
  app.replaceChildren(h('div', { class: 'anmeldung' }, sprachKnopf(), form));
}

function passwortDialog() {
  const alt = h('input', { type: 'password', autocomplete: 'current-password', placeholder: t('pwAlt'), required: true });
  const neu = h('input', { type: 'password', autocomplete: 'new-password', placeholder: t('pwNeu'), required: true, minlength: '8' });
  const zu = dialog(h('form', {
    class: 'felder',
    onsubmit: async (e) => {
      e.preventDefault();
      const r = await ruf('passwort', { alt: alt.value, neu: neu.value });
      if (!r.ok) return fehler(r);
      zu();
      melde(t('m_gespeichert'));
    }
  }, h('h2', null, t('pwAendern')), alt, neu, h('div', { class: 'reihe' },
    knopf('leise', t('abbrechen'), () => zu()), h('button', { class: 'haupt' }, t('speichern')))));
  alt.focus();
}

function frage(titel, knopfText, klasse, ja) {
  const zu = dialog(h('div', { class: 'felder' }, h('h2', null, titel), h('div', { class: 'reihe' },
    knopf('leise', t('abbrechen'), () => zu()),
    knopf(klasse, knopfText, () => {
      zu();
      ja();
    }))));
}

function kontoMenue(anker) {
  const alt = document.querySelector('.menue');
  if (alt) return alt.remove();
  const zu = () => {
    menue.remove();
    document.removeEventListener('pointerdown', aussen, true);
  };
  const aussen = (e) => {
    if (!menue.contains(e.target) && !anker.contains(e.target)) zu();
  };
  const eigene = S.ich.abteilungen ? meineAbteilungen().map(abtName) : (leitung() ? [t('alleAbt')] : []);
  const menue = h('div', { class: 'menue' },
    h('div', { class: 'wer' }, h('b', null, S.ich.name),
      eigene.length ? h('span', { class: 'marken' }, eigene.map((n) => marke('lila', '', n))) : null),
    knopf('zeile', [icon('schluessel'), t('pwAendern')], () => { zu(); passwortDialog(); }),
    knopf('zeile', [icon('tuer'), t('abmelden')], () => { zu(); abmelden(false); }));
  document.addEventListener('pointerdown', aussen, true);
  anker.parentNode.append(menue);
}

function geruest() {
  buehne = h('div', { class: 'buehne' });
  plan2 = new Plan2D(buehne, { tipp: tippe, zieh: bauZieh, ziehEnde: bauZiehEnde });
  plan3 = null;
  gezeigt = '';
  gezeigt3 = '';
  app.replaceChildren(
    h('header', { class: 'kopf' }),
    h('main', null,
      h('section', { class: 'plan' }, buehne, h('div', { class: 'schalter' }), h('div', { class: 'guck' })),
      h('section', { class: 'seite' })),
    h('nav', { class: 'fuss' }));
  new ResizeObserver(() => {
    if (plan2) plan2.groesse();
    if (plan3) plan3.groesse(false);
  }).observe(buehne);
  zeichne();
}

function zeichne() {
  if (!S.ich || !buehne) return;
  S.alt = false;
  const main = app.querySelector('main');
  const mitPlan = hatPlan();
  if (!mitPlan && S.ansicht === 'plan') S.ansicht = 'liste';
  main.dataset.plan = mitPlan ? '1' : '0';
  main.dataset.ansicht = S.ansicht;

  app.querySelector('.kopf').replaceChildren(...kopf().filter(Boolean));
  app.querySelector('.fuss').replaceChildren(...fuss(mitPlan));
  app.querySelector('.fuss').hidden = !mitPlan;

  const seite = app.querySelector('.seite');
  const rolle = seite.querySelector('.rolle');
  const stand = rolle ? rolle.scrollTop : 0;
  const art = S.neu ? 'neu' : (S.bau ? 'bau:' + S.bau.id : (S.form ? 'form' : (S.offen ? 'detail:' + S.offen : 'liste:' + S.tab)));
  const inhalt = S.neu ? ladenSeite() : (S.bau ? bauSeite() : (S.form ? formular() : (S.offen ? detail(aufgabe(S.offen)) : liste())));
  seite.replaceChildren(...inhalt.filter(Boolean));
  const neu = seite.querySelector('.rolle');
  if (neu && seite.dataset.art === art) neu.scrollTop = stand;
  seite.dataset.art = art;

  app.querySelector('.schalter').replaceChildren(...schalter().filter(Boolean));
  app.querySelector('.guck').replaceChildren(...guck().filter(Boolean));
  stapeln();
  verlaufHolen();
  planen();
}

async function verlaufHolen() {
  const a = S.offen && !S.form && !S.bau ? aufgabe(S.offen) : null;
  if (!a) return;
  const stempel = a.geaendert || '';
  if (S.verlauf && S.verlauf.id === a.id && S.verlauf.stempel === stempel) return;
  const kennung = a.id + ':' + stempel;
  if (verlaufLauf === kennung) return;
  verlaufLauf = kennung;
  const r = await ruf('verlauf', { id: a.id }, true);
  if (verlaufLauf === kennung) verlaufLauf = '';
  if (!r.ok || S.offen !== a.id) return;
  S.verlauf = { id: a.id, stempel, liste: r.verlauf };
  if (tipptGerade()) S.alt = true;
  else zeichne();
}

function schalter() {
  if (S.bau) return [];
  return [
    knopf(S.modus === '2d' ? 'an' : '', '2D', () => modus('2d')),
    knopf(S.modus === '3d' ? 'an' : '', '3D', () => modus('3d')),
    technik() && layout() ? knopf('', icon('stift'), bauStart, { 'aria-label': t('bau') }) : null
  ];
}

function stapeln() {
  const schicht = !!S.form || !!S.offen || !!S.bau || !!S.neu;
  if (schicht && !gestapelt) {
    gestapelt = true;
    history.pushState({ schicht: 1 }, '');
  } else if (!schicht && gestapelt) {
    gestapelt = false;
    history.back();
  }
}

function zurueck() {
  if (!gestapelt) return;
  gestapelt = false;
  if (S.neu) S.neu = null;
  else if (S.bau) S.bau = null;
  else if (S.form) S.form = null;
  else if (S.offen) schliesse();
  gezeigt = '';
  zeichne();
}

function kopf() {
  let wahl;
  if (S.filialen.length > 1) {
    wahl = h('select', {
      class: 'filiale',
      onchange: (e) => {
        S.filiale = e.target.value;
        S.ort = '';
        S.form = null;
        S.bau = null;
        S.neu = null;
        schliesse();
        merke();
        zeichne();
      }
    }, h('option', { value: ALLE }, t('alle')), S.filialen.map((f) => h('option', { value: f.key }, f.name)));
    wahl.value = S.filiale;
  } else {
    wahl = h('span', { class: 'filiale' }, S.filialen.length ? S.filialen[0].name : '');
  }
  const konto = knopf('ich', h('span', null, S.ich.name), () => kontoMenue(konto));
  return [
    h('img', { class: 'logo', src: 'logo.png', alt: 'go asia' }),
    wahl,
    h('span', { class: 'frei' }),
    sprachKnopf(),
    h('span', { class: 'anker' }, konto)
  ];
}

function fuss(mitPlan) {
  if (!mitPlan) return [];
  const zu = (ansicht) => () => {
    S.ansicht = ansicht;
    zeichne();
  };
  return [
    knopf(S.ansicht === 'liste' ? 'an' : '', icon('liste'), zu('liste'), { 'aria-label': t('titel') }),
    knopf(S.ansicht === 'plan' ? 'an' : '', icon('karte'), zu('plan'), { 'aria-label': '2D 3D' })
  ];
}

function ortWaehlbar() {
  return !!S.form && S.form.filialen.length === 1 && S.form.filialen[0] === S.filiale && !!layout();
}

function tippe(id) {
  if (S.bau) {
    S.bau.id = id || '';
    return zeichne();
  }
  if (S.form) {
    if (!id || !ortWaehlbar()) return;
    const i = S.form.ort.indexOf(id);
    if (i >= 0) S.form.ort.splice(i, 1);
    else if (S.form.ort.length < 20) S.form.ort.push(id);
    return zeichne();
  }
  S.ort = id === S.ort ? '' : id;
  if (S.offen) schliesse();
  if (S.ort) {
    const hier = meine().filter((a) => a.ort.indexOf(S.ort) >= 0);
    if (hier.length && !hier.some((a) => gruppe(a) === S.tab)) {
      S.tab = GRUPPEN.find((g) => hier.some((a) => gruppe(a) === g)) || S.tab;
    }
  }
  zeichne();
}

function marken() {
  const out = {};
  if (S.bau) return out;
  meine().forEach((a) => {
    if (a.status === 'erledigt') return;
    a.ort.forEach((id) => { out[id] = (out[id] || 0) + 1; });
  });
  return out;
}

function gewaehlt() {
  if (S.bau) return S.bau.id ? [S.bau.id] : [];
  if (S.form) return S.form.ort;
  if (S.offen) return aufgabe(S.offen).ort;
  return S.ort ? [S.ort] : [];
}

function modus(m) {
  if (S.modus === m) return;
  S.modus = m;
  merke();
  zeichne();
}

async function planen() {
  const lauf = ++planLauf;
  const f = filiale(S.filiale);
  if (!f || !f.layout) return;
  let l = S.layouts[f.key];
  if (!l || l.v !== f.layout) {
    try {
      const lokal = JSON.parse(localStorage.getItem(LAGER + '_' + f.key) || 'null');
      if (lokal && lokal.v === f.layout) l = S.layouts[f.key] = lokal;
    } catch (err) {
      l = null;
    }
  }
  if (!l || l.v !== f.layout) {
    const r = await ruf('layout', { filiale: f.key });
    if (!r.ok || !r.items) return;
    l = S.layouts[f.key] = { v: r.v, items: r.items };
    try {
      localStorage.setItem(LAGER + '_' + f.key, JSON.stringify(l));
    } catch (err) {
      l = S.layouts[f.key];
    }
    if (S.filiale !== f.key) return;
    return zeichne();
  }
  const quelle = S.bau ? S.bau.items : l.items;
  const kennung = f.key + ':' + l.v + ':' + sprache() + ':' + (S.bau ? S.bau.stand : '-');
  if (kennung !== gezeigt) {
    const selbe = gezeigt.split(':')[0] === f.key && (!!S.bau || gezeigt.split(':')[3] !== '-');
    gezeigt = kennung;
    plan2.zeige(quelle, selbe);
  }
  plan2.bearbeitbar = !!S.bau;
  const m = marken(), w = gewaehlt();
  plan2.marken(m);
  plan2.wahl(w);
  const drei = S.modus === '3d' && !S.bau;
  if (drei) {
    document.body.classList.add('laedt');
    try {
      if (!plan3) {
        const { Plan3D } = await import('./raum.js');
        if (lauf !== planLauf) return;
        plan3 = new Plan3D(buehne, tippe);
      }
      const kennung3 = f.key + ':' + l.v + ':' + sprache() + ':' + (f.modell ? f.modell.v : '');
      if (kennung3 !== gezeigt3) {
        const puffer = f.modell ? await modellLaden(f.key, f.modell) : null;
        if (lauf !== planLauf) return;
        try {
          await plan3.zeige(l.items, puffer, f.modell ? f.modell.v : '');
        } catch (err) {
          await plan3.zeige(l.items, null, '');
        }
        gezeigt3 = kennung3;
      }
      if (lauf !== planLauf) return;
      plan3.marken(m);
      plan3.wahl(w);
    } catch (err) {
      plan3 = null;
      gezeigt3 = '';
      S.modus = '2d';
      merke();
      return zeichne();
    } finally {
      if (lauf === planLauf) document.body.classList.remove('laedt');
    }
  }
  plan2.sichtbar(!drei);
  if (plan3) plan3.sichtbar(drei);
}

function guck() {
  if (S.bau) return [];
  if (S.form) {
    if (!ortWaehlbar()) return [];
    return [
      h('div', { class: 'marken' }, S.form.ort.map((id) => ortMarke(id, false))),
      knopf('rund voll', icon('haken'), () => {
        S.ansicht = 'liste';
        zeichne();
      }, { 'aria-label': t('fertig') })
    ];
  }
  if (!S.ort || !ding(S.ort)) return [];
  const n = meine().filter((a) => a.ort.indexOf(S.ort) >= 0 && a.status !== 'erledigt').length;
  return [
    h('i', { class: 'punkt', style: 'background:' + farbe(ding(S.ort)) }),
    h('strong', null, ortName(ding(S.ort))),
    n ? h('span', { class: 'zahl' }, String(n)) : null,
    h('span', { class: 'frei' }),
    leitung() ? knopf('rund', icon('plus'), () => neueAufgabe(), { 'aria-label': t('neu') }) : null,
    knopf('rund voll', icon('liste'), () => {
      S.ansicht = 'liste';
      zeichne();
    }, { 'aria-label': t('titel') })
  ];
}

function ortInhalt(id) {
  const d = ding(id);
  return [h('i', { class: 'punkt', style: 'background:' + (d ? farbe(d) : '#e1e1db') }), d ? ortName(d) : id];
}

function ortMarke(id, klickbar) {
  if (!klickbar) return h('span', { class: 'marke ort' }, ortInhalt(id));
  return knopf('marke ort', ortInhalt(id), () => {
    if (hatPlan()) S.ansicht = 'plan';
    zeichne();
  });
}

function marke(klasse, bild, text) {
  return h('span', { class: 'marke ' + klasse }, bild ? icon(bild) : null, text);
}

function abtMarken(a) {
  return leitung() ? a.abteilung.map((k) => marke('lila', '', abtName(k))) : null;
}

function zustand(a) {
  return [
    marke(KLASSE[a.status], '', t(a.status)),
    spaet(a) ? marke('rot', '', t('spaet')) : null
  ];
}

function liste() {
  const gesamt = S.filiale === ALLE;
  const alle = meine().filter((a) => !S.ort || a.ort.indexOf(S.ort) >= 0);
  const pakete = gesamt ? buendel() : [];
  const zahl = (g) => (gesamt ? pakete.filter((p) => imReiter(p, g)).length : alle.filter((a) => gruppe(a) === g).length);
  const reiter = h('div', { class: 'reiter' }, h('div', { class: 'wahl' }, GRUPPEN.map((g) => knopf(S.tab === g ? 'an' : '', [
    t(g), g !== 'erledigt' && zahl(g) ? h('b', null, String(zahl(g))) : null
  ], () => {
    S.tab = g;
    zeichne();
  }))), h('span', { class: 'frei' }),
  leitung() ? knopf('rund voll', icon('plus'), () => neueAufgabe(), { 'aria-label': t('neu') }) : null);

  const filter = S.ort && ding(S.ort) ? h('div', { class: 'filter' }, knopf('marke ort an', [ortInhalt(S.ort), icon('kreuz')], () => {
    S.ort = '';
    zeichne();
  })) : null;

  let zeilen;
  if (gesamt) {
    const hier = pakete.filter((p) => imReiter(p, S.tab));
    const kopf = sortiert(hier.map((p) => vertreter(p, S.tab)), S.tab);
    zeilen = kopf.map((a) => karteBuendel(hier.find((p) => p.indexOf(a) >= 0), S.tab));
  } else zeilen = sortiert(alle.filter((a) => gruppe(a) === S.tab), S.tab).map(karte);
  return [reiter, filter, h('div', { class: 'rolle' }, zeilen.length ? zeilen : h('div', { class: 'leer' }, icon('leer')))];
}

function karte(a) {
  return knopf('aufgabe z-' + (spaet(a) ? 'zurueck' : a.status), [
    h('span', { class: 'titel' }, a.titel),
    h('span', { class: 'marken' },
      zustand(a),
      abtMarken(a),
      a.faellig ? marke('schlicht', 'kalender', tag(a.faellig)) : null,
      a.ort.length ? marke('schlicht', 'ort', a.ort.map((id) => (ding(id) ? ortName(ding(id)) : id)).join(' ')) : null,
      a.anhang.length ? marke('schlicht', 'klammer', String(a.anhang.length)) : null)
  ], () => oeffne(a.id));
}

function oeffne(id) {
  S.offen = id;
  S.entwurf = { text: '', dateien: [] };
  S.verlauf = null;
  zeichne();
}

function buendel() {
  const nach = new Map();
  meine().forEach((a) => {
    const key = a.gruppe || a.id;
    if (!nach.has(key)) nach.set(key, []);
    nach.get(key).push(a);
  });
  const ordnung = S.filialen.map((f) => f.key);
  return Array.from(nach.values()).map((teile) => teile.sort((a, b) => ordnung.indexOf(a.filiale) - ordnung.indexOf(b.filiale)));
}

function imReiter(teile, tab) {
  return tab === 'erledigt' ? teile.every((a) => a.status === 'erledigt') : teile.some((a) => gruppe(a) === tab);
}

function vertreter(teile, tab) {
  const passend = teile.filter((a) => gruppe(a) === tab);
  return sortiert(passend.length ? passend : teile, tab)[0];
}

function karteBuendel(teile, tab) {
  const a = vertreter(teile, tab);
  const fertig = teile.filter((x) => x.status === 'erledigt').length;
  const rot = teile.some((x) => x.status === 'zurueck' || spaet(x));
  const art = rot ? 'zurueck' : (fertig === teile.length ? 'erledigt' : (teile.some((x) => x.status === 'pruefung') ? 'pruefung' : 'offen'));
  const reihen = ['zurueck', 'offen', 'pruefung', 'erledigt'].map((status) => {
    const hier = teile.filter((x) => x.status === status);
    if (!hier.length) return null;
    return h('span', { class: 'stand' }, marke(KLASSE[status], '', t(status)), h('span', { class: 'marken' }, hier.map((x) => knopf('marke laden', filiale(x.filiale).name, (e) => {
      e.stopPropagation();
      oeffne(x.id);
    }))));
  });
  return h('div', {
    class: 'aufgabe buendel z-' + art, role: 'button', tabindex: '0',
    onclick: () => oeffne(a.id),
    onkeydown: (e) => {
      if (e.key === 'Enter' && e.target === e.currentTarget) oeffne(a.id);
    }
  },
  h('span', { class: 'titel' }, a.titel),
  h('span', { class: 'marken' },
    teile.length > 1 ? marke(fertig === teile.length ? 'gruen' : 'grau', 'haken', fertig + '/' + teile.length) : null,
    teile.some(spaet) ? marke('rot', '', t('spaet')) : null,
    abtMarken(a),
    a.faellig ? marke('schlicht', 'kalender', tag(a.faellig)) : null,
    a.anhang.length ? marke('schlicht', 'klammer', String(a.anhang.length)) : null),
  h('span', { class: 'staende' }, reihen));
}

function zeigeBild(url) {
  dialog(h('img', { class: 'gross', src: url, alt: '' }));
}

function speichere(d) {
  const a = h('a', { href: d.url, download: d.name });
  document.body.append(a);
  a.click();
  a.remove();
}

function anhang(aufgabeId, dateien) {
  if (!dateien || !dateien.length) return null;
  return h('div', { class: 'dateien' }, dateien.map((d) => {
    const bild = istBild(d.name);
    const kachel = knopf('datei' + (bild ? ' bild' : ''), bild ? null : [icon('datei'), h('span', null, d.name)], async () => {
      const g = await holen(aufgabeId, d);
      if (!g) return melde(t('e_netz'), true);
      if (bild) zeigeBild(g.url);
      else speichere(g);
    }, { title: d.name });
    if (bild) {
      holen(aufgabeId, d).then((g) => {
        if (g) kachel.append(h('img', { src: g.url, alt: d.name }));
      });
    }
    return kachel;
  }));
}

function auswahl(ziel, alt) {
  const eingabe = h('input', {
    type: 'file', multiple: true, accept: ANNAHME, hidden: true,
    onchange: async () => {
      const platz = MAX_DATEIEN - ziel.length - (alt ? alt.length : 0);
      const dateien = Array.from(eingabe.files).slice(0, Math.max(0, platz));
      if (eingabe.files.length > dateien.length) melde(t('e_viele'), true);
      for (const f of dateien) {
        try {
          ziel.push(await lies(f));
        } catch (err) {
          melde(t(/^e_/.test(err.message) ? err.message : 'e_typ'), true);
        }
      }
      eingabe.value = '';
      zeichne();
    }
  });
  const kachel = (d, weg) => h('div', { class: 'datei' + (d.bild || (d.id && istBild(d.name)) ? ' bild' : ''), title: d.name },
    d.url ? h('img', { src: d.url, alt: d.name }) : [icon('datei'), h('span', null, d.name)],
    knopf('weg', icon('kreuz'), weg, { 'aria-label': t('loeschen') }));
  return h('div', { class: 'dateien' },
    (alt || []).map((d, i) => kachel(d, () => {
      alt.splice(i, 1);
      zeichne();
    })),
    ziel.map((d, i) => kachel(d, () => {
      if (d.url) URL.revokeObjectURL(d.url);
      ziel.splice(i, 1);
      zeichne();
    })),
    knopf('datei mehr', icon('klammer'), () => eingabe.click(), { 'aria-label': t('fDateien') }), eingabe);
}

function nurDaten(dateien) {
  return dateien.map((d) => ({ name: d.name, data: d.data }));
}

function info(klasse, bild, was, wert) {
  return h('div', { class: 'info' }, h('span', { class: 'kachel ' + klasse }, icon(bild)), h('span', { class: 'was' }, was), h('div', { class: 'wert' }, wert));
}

function vorlaeufig(a) {
  const out = [{ aktion: 'neu', von: a.von, am: a.am, text: '', anhang: [] }];
  if (a.meldung) out.push({ aktion: 'melden', von: a.meldung.von, am: a.meldung.am, text: a.meldung.text, anhang: a.meldung.anhang });
  if (a.pruefung) out.push({ aktion: a.status === 'zurueck' ? 'zurueck' : 'ok', von: a.pruefung.von, am: a.pruefung.am, text: a.pruefung.text, anhang: [] });
  return out;
}

function akte(a) {
  const liste = (S.verlauf && S.verlauf.id === a.id ? S.verlauf.liste : vorlaeufig(a)).slice().reverse();
  return h('section', { class: 'akte' },
    h('header', null, icon('uhr'), t('verlauf')),
    h('ol', null, liste.map((v) => h('li', { class: 'a-' + v.aktion },
      h('div', { class: 'wer' }, h('b', null, t('a_' + v.aktion)), h('span', null, v.von), h('time', null, zeit(v.am))),
      v.text ? h('p', { class: 'text' }, v.text) : null,
      anhang(a.id, v.anhang)))));
}

function detail(a) {
  const f = filiale(a.filiale);
  const kopfzeile = h('div', { class: 'leiste' },
    knopf('rund', icon('zurueck'), () => {
      schliesse();
      zeichne();
    }, { 'aria-label': t('abbrechen') }),
    h('span', { class: 'marken' }, zustand(a)),
    h('span', { class: 'frei' }),
    darf(a) && a.status !== 'erledigt' ? knopf('rund', icon('stift'), () => bearbeite(a), { 'aria-label': t('bearbeiten') }) : null,
    darf(a) ? knopf('rund', icon('eimer'), () => frage(a.titel, t('loeschen'), 'warn voll', () => sende('stornieren', { id: a.id }, 'm_geloescht', schliesse)), { 'aria-label': t('loeschen') }) : null);

  const zeilen = [
    a.faellig ? info(spaet(a) ? 'rot' : 'gelb', 'kalender', t('fFaellig'), [
      h('span', { class: spaet(a) ? 'rotschrift' : '' }, tag(a.faellig)),
      spaet(a) ? marke('rot', '', t('spaet')) : null]) : null,
    a.ort.length ? info('gruen', 'ort', t('fOrt'), a.ort.map((id) => ortMarke(id, true))) : null,
    f && (S.filialen.length > 1 || !leitung()) ? info('blau', 'laden', t('filiale'), f.name) : null,
    a.abteilung.length ? info('lila', 'gruppe', t('fAbteilungen'), a.abteilung.map((k) => marke('lila', '', abtName(k)))) : null
  ].filter(Boolean);

  const inhalt = [
    h('h2', null, a.titel),
    zeilen.length ? h('div', { class: 'infos' }, zeilen) : null,
    a.text ? h('p', { class: 'text' }, a.text) : null,
    anhang(a.id, a.anhang),
    akte(a)
  ];

  const e = S.entwurf || (S.entwurf = { text: '', dateien: [] });
  let tat = null;
  const notiz = () => h('textarea', {
    rows: '2', placeholder: t('notiz'), maxlength: '1000', value: e.text,
    oninput: (ev) => { e.text = ev.target.value; }
  });
  if (!leitung() && gruppe(a) === 'offen') {
    tat = h('div', { class: 'tat' }, notiz(), auswahl(e.dateien, null), h('div', { class: 'reihe' },
      knopf('haupt', t('melden'), () => sende('melden', { id: a.id, rid: e.rid || (e.rid = rid()), text: e.text, dateien: nurDaten(e.dateien) }, 'm_gemeldet', schliesse))));
  } else if (darf(a) && a.status === 'pruefung') {
    const pruefe = (ok) => () => sende('pruefen', { id: a.id, ok, text: e.text }, ok ? 'm_freigegeben' : 'm_abgelehnt', schliesse);
    tat = h('div', { class: 'tat' }, notiz(), h('div', { class: 'reihe' },
      knopf('warn', t('ablehnen'), pruefe(false)), knopf('haupt', t('freigeben'), pruefe(true))));
  }
  return [kopfzeile, h('div', { class: 'rolle inhalt' }, inhalt), tat];
}

function neueAufgabe() {
  const einzel = S.filiale !== ALLE;
  const eigene = meineAbteilungen();
  S.form = {
    id: '', titel: '', text: '', faellig: '', filialen: einzel ? [S.filiale] : [],
    abteilungen: S.ich.abteilungen || eigene.length === 1 ? eigene.slice() : [],
    ort: einzel && S.ort ? [S.ort] : [], neu: [], alt: null, rid: rid(), fehler: ''
  };
  schliesse();
  S.ansicht = 'liste';
  zeichne();
}

function bearbeite(a) {
  if (S.filiale !== a.filiale) S.filiale = a.filiale;
  S.form = {
    id: a.id, titel: a.titel, text: a.text, faellig: a.faellig, filialen: [a.filiale], abteilungen: a.abteilung.slice(),
    ort: a.ort.slice(), neu: [], alt: a.anhang.slice(), rid: '', fehler: ''
  };
  zeichne();
}

function wahlfeld(name, alle, gewaehlte, text, danach) {
  const f = S.form;
  return h('div', { class: 'feld' + (f.fehler === name ? ' falsch' : '') }, h('span', null, t('f' + name.charAt(0).toUpperCase() + name.slice(1))),
    h('div', { class: 'marken' }, alle.map((key) => knopf('marke wahl' + (gewaehlte.indexOf(key) >= 0 ? ' an' : ''), text(key), () => {
      const i = gewaehlte.indexOf(key);
      if (i >= 0) gewaehlte.splice(i, 1);
      else gewaehlte.push(key);
      if (danach) danach();
      zeichne();
    }))));
}

function formular() {
  const f = S.form;
  const zu = () => {
    f.neu.forEach((d) => { if (d.url) URL.revokeObjectURL(d.url); });
    S.form = null;
    zeichne();
  };
  const feld = (name, el) => h('label', { class: 'feld' + (f.fehler === name ? ' falsch' : '') }, h('span', null, t('f' + name.charAt(0).toUpperCase() + name.slice(1))), el);
  const felder = [
    feld('titel', h('input', { value: f.titel, maxlength: '120', oninput: (e) => { f.titel = e.target.value; } })),
    feld('text', h('textarea', { rows: '4', maxlength: '2000', value: f.text, oninput: (e) => { f.text = e.target.value; } })),
    feld('faellig', h('input', { type: 'date', value: f.faellig, oninput: (e) => { f.faellig = e.target.value; } }))
  ];
  const eigene = meineAbteilungen();
  if (eigene.length) felder.push(wahlfeld('abteilungen', eigene, f.abteilungen, abtName, null));
  if (!f.id && S.filialen.length > 1) {
    felder.push(wahlfeld('filialen', S.filialen.map((x) => x.key), f.filialen, (key) => filiale(key).name, () => {
      if (!ortWaehlbar()) f.ort = [];
    }));
  }
  if (ortWaehlbar()) {
    felder.push(h('div', { class: 'feld' + (f.fehler === 'ort' ? ' falsch' : '') }, h('span', null, t('fOrt')),
      h('div', { class: 'marken' },
        f.ort.map((id) => knopf('marke ort an', [ortInhalt(id), icon('kreuz')], () => {
          f.ort.splice(f.ort.indexOf(id), 1);
          zeichne();
        })),
        knopf('marke mobil', [icon('ort'), icon('plus')], () => {
          S.ansicht = 'plan';
          zeichne();
        }, { 'aria-label': t('fOrt') }))));
  }
  felder.push(h('div', { class: 'feld' }, h('span', null, t('fDateien')), auswahl(f.neu, f.alt)));

  const ab = () => {
    f.fehler = !f.titel.trim() ? 'titel' : (S.ich.abteilungen && eigene.length && !f.abteilungen.length ? 'abteilungen' : (!f.filialen.length ? 'filialen' : ''));
    if (f.fehler) return zeichne();
    const daten = { titel: f.titel, text: f.text, faellig: f.faellig, ort: f.ort, abteilungen: f.abteilungen, dateien: nurDaten(f.neu) };
    const fertig = () => {
      S.form = null;
      S.tab = 'offen';
    };
    if (f.id) sende('aendern', Object.assign(daten, { id: f.id, behalten: f.alt.map((d) => d.id) }), 'm_gespeichert', fertig);
    else sende('erstellen', Object.assign(daten, { rid: f.rid, filialen: f.filialen }), 'm_gesendet', fertig);
  };
  return [
    h('div', { class: 'leiste' }, knopf('rund', icon('zurueck'), zu, { 'aria-label': t('abbrechen') }), h('strong', null, t(f.id ? 'bearbeiten' : 'neu'))),
    h('div', { class: 'rolle inhalt' }, felder),
    h('div', { class: 'tat' }, h('div', { class: 'reihe' }, knopf('leise', t('abbrechen'), zu), knopf('haupt', t(f.id ? 'speichern' : 'senden'), ab)))
  ];
}

function bauStart() {
  const l = layout();
  if (!l) return;
  S.bau = { key: S.filiale, items: JSON.parse(JSON.stringify(l.items)), id: '', stand: 1, schmutzig: false };
  S.form = null;
  S.ort = '';
  schliesse();
  zeichne();
}

function bauDing() {
  return S.bau ? S.bau.items.find((i) => i.id === S.bau.id) || null : null;
}

function bauGeaendert(ganz) {
  S.bau.stand += 1;
  S.bau.schmutzig = true;
  if (ganz) zeichne();
  else planen();
}

function bauZieh(id, dx, dy) {
  const d = bauDing();
  if (!d || d.id !== id) return;
  d.p = d.p.map((q) => [q[0] + dx, q[1] + dy]);
  bauGeaendert(false);
}

function bauZiehEnde() {
  const d = bauDing();
  if (!d) return;
  if (d.p.length === 4) {
    const r = rechteck(d.p);
    r.cx = Math.round(r.cx * 20) / 20;
    r.cy = Math.round(r.cy * 20) / 20;
    d.p = ecken(r);
  } else d.p = d.p.map((q) => [Math.round(q[0] * 100) / 100, Math.round(q[1] * 100) / 100]);
  bauGeaendert(true);
}

function bauNummer() {
  for (let n = 1; ; n++) {
    if (!S.bau.items.some((i) => i.id === 'N' + n)) return 'N' + n;
  }
}

function bauNeu(vorlage) {
  const r = rahmen(S.bau.items);
  const neu = vorlage ? JSON.parse(JSON.stringify(vorlage)) : { name: '', typ: 'regal', p: ecken({ cx: (r.x1 + r.x2) / 2, cy: (r.y1 + r.y2) / 2, a: 2, b: 0.5, w: 90 }), h: 1.8 };
  if (vorlage) neu.p = neu.p.map((q) => [q[0] + 0.5, q[1] + 0.5]);
  neu.id = bauNummer();
  S.bau.items.push(neu);
  S.bau.id = neu.id;
  bauGeaendert(true);
}

function bauEnde() {
  S.bau = null;
  gezeigt = '';
  zeichne();
}

async function bauModell(datei) {
  if (S.laeuft) return;
  S.laeuft = true;
  document.body.classList.add('laedt', 'laeuft');
  const r = await modellHochladen(S.bau.key, datei, null);
  S.laeuft = false;
  document.body.classList.remove('laedt', 'laeuft');
  if (!r || !r.ok) return fehler(r || { code: 'netz' });
  if (r.stand) nimm(r.stand);
  gezeigt3 = '';
  melde(t('m_modell'));
  zeichne();
}

function ladenStart() {
  if (!technik() || !buehne) return;
  S.neu = { key: '', name: '', konto: '', items: null, modell: null, eigen: false, fehler: '' };
  S.form = null;
  S.bau = null;
  schliesse();
  S.ansicht = 'liste';
  zeichne();
}

async function ladenDateien(dateien) {
  const n = S.neu;
  document.body.classList.add('laedt');
  try {
    for (const f of dateien) {
      const art = (/\.([A-Za-z0-9]+)$/.exec(f.name) || ['', ''])[1].toLowerCase();
      if (art === 'glb' || art === 'gz') {
        n.modell = new Uint8Array(await f.arrayBuffer());
        n.eigen = true;
        continue;
      }
      const text = await f.text();
      const d = art === 'json' ? ausJson(text) : ausBeispiel(text);
      n.items = d.items;
      n.key = d.key || n.key;
      n.name = n.name || d.name;
      n.konto = n.konto || d.konto || kontoAus(n.name);
      if (d.modell && !n.eigen) n.modell = await modellAusBeispiel(text, d.modell);
    }
  } catch (err) {
    melde(t('e_format'), true);
  }
  document.body.classList.remove('laedt');
  if (S.neu === n) zeichne();
}

function zugang(name, kontoName, passwort) {
  const zu = dialog(h('div', { class: 'felder' }, h('h2', null, name),
    h('div', { class: 'infos' }, info('blau', 'person', t('konto'), h('code', null, kontoName)), info('gelb', 'schluessel', t('passwort'), h('code', null, passwort))),
    knopf('haupt', t('fertig'), () => zu())));
}

async function ladenImport() {
  const n = S.neu;
  const da = filiale(n.key);
  n.fehler = !/^[A-Za-z0-9_-]{1,12}$/.test(n.key) ? 'key' : (!da && !n.name.trim() ? 'name' : '');
  if (n.fehler || S.laeuft) return zeichne();
  if (!(parseFloat(S.version) >= 1.1)) return melde(t('e_alt'), true);
  S.laeuft = true;
  document.body.classList.add('laedt', 'laeuft');
  const schluss = (r) => {
    S.laeuft = false;
    document.body.classList.remove('laedt', 'laeuft');
    if (!r) return;
    if (r.code === 'eingabe' && r.feld !== 'items') {
      n.fehler = r.feld;
      if (r.grund === 'vorhanden') melde(t('e_vergeben'), true);
      return zeichne();
    }
    fehler(r.code === 'eingabe' ? { code: 'datei', grund: 'type' } : r);
    zeichne();
  };
  let neu = null;
  if (!da) {
    const r = await ruf('filialeAnlegen', { key: n.key, name: n.name, konto: n.konto.trim(), items: n.items || undefined });
    if (!r.ok) return schluss(r);
    nimm(r.stand);
    neu = r;
  } else if (n.items) {
    const r = await ruf('layoutSpeichern', { filiale: n.key, items: n.items });
    if (!r.ok) return schluss(r);
    nimm(r.stand);
  }
  if (n.modell) {
    const r = await modellHochladen(n.key, new Blob([n.modell]), null);
    if (!r || !r.ok) {
      S.filiale = n.key;
      S.neu = null;
      return schluss(r || { code: 'netz' });
    }
    nimm(r.stand);
  }
  schluss(null);
  S.filiale = n.key;
  S.neu = null;
  S.ort = '';
  gezeigt = '';
  gezeigt3 = '';
  merke();
  melde(t('m_importiert'));
  zeichne();
  if (neu && neu.passwort) zugang(filiale(n.key).name, neu.konto, neu.passwort);
}

function ladenSeite() {
  const n = S.neu;
  const da = filiale(n.key);
  const zu = () => {
    S.neu = null;
    zeichne();
  };
  const eingabe = h('input', {
    type: 'file', multiple: true, accept: '.html,.htm,.json,.glb', hidden: true,
    onchange: () => {
      const dateien = Array.from(eingabe.files);
      eingabe.value = '';
      if (dateien.length) ladenDateien(dateien);
    }
  });
  const feld = (name, text, el) => h('label', { class: 'feld' + (n.fehler === name ? ' falsch' : '') }, h('span', null, text), el);
  const felder = [
    h('div', { class: 'infos' }, info(n.items ? 'gruen' : 'grau', 'karte', t('bau'), [
      n.items ? h('span', null, String(n.items.filter((i) => ORTE.indexOf(i.typ) >= 0).length)) : null,
      h('span', { class: 'frei' }),
      knopf('ton', [icon('hoch'), t('lDateien')], () => eingabe.click()),
      eingabe]),
    info(n.modell ? 'gruen' : 'grau', 'wuerfel', t('modell'), n.modell ? [icon('haken'), h('span', null, (n.modell.length / 1048576).toFixed(1) + ' MB')] : null)),
    feld('key', t('lKey'), h('input', {
      value: n.key, maxlength: '12', autocapitalize: 'characters', spellcheck: 'false',
      oninput: (e) => { n.key = e.target.value.trim(); },
      onchange: () => zeichne()
    })),
    da ? h('div', { class: 'marken' }, marke('blau', 'laden', da.name)) : null,
    da ? null : feld('name', t('bName'), h('input', { value: n.name, maxlength: '60', oninput: (e) => { n.name = e.target.value; } })),
    da ? null : feld('konto', t('konto'), h('input', {
      value: n.konto, maxlength: '30', autocapitalize: 'none', spellcheck: 'false',
      oninput: (e) => { n.konto = e.target.value; }
    }))
  ];
  const los = () => (da && n.items ? frage(t('ersetzen'), t('ersetzen'), 'warn voll', ladenImport) : ladenImport());
  return [
    h('div', { class: 'leiste' }, knopf('rund', icon('zurueck'), zu, { 'aria-label': t('abbrechen') }), h('strong', null, t('neuerLaden'))),
    h('div', { class: 'rolle inhalt' }, felder),
    h('div', { class: 'tat' }, h('div', { class: 'reihe' }, knopf('leise', t('abbrechen'), zu),
      knopf('haupt', t('importieren'), los, { disabled: da ? !(n.items || n.modell) : false })))
  ];
}

function bauFeld(name, el) {
  return h('label', { class: 'feld' }, h('span', null, t(name)), el);
}

function bauZahl(wert, schritt, setze) {
  return h('input', {
    type: 'number', step: String(schritt), value: String(Math.round(wert * 100) / 100), inputmode: 'decimal',
    oninput: (e) => {
      const n = parseFloat(e.target.value);
      if (!isFinite(n)) return;
      setze(n);
      bauGeaendert(false);
    },
    onchange: () => zeichne()
  });
}

function bauSeite() {
  const b = S.bau, d = bauDing(), f = filiale(b.key);
  const raus = () => (b.schmutzig ? frage(t('verwerfen'), t('verwerfen'), 'warn voll', bauEnde) : bauEnde());
  const leiste = h('div', { class: 'leiste' },
    knopf('rund', icon('zurueck'), raus, { 'aria-label': t('abbrechen') }),
    h('strong', null, t('bau')),
    h('span', { class: 'frei' }),
    knopf('rund', icon('plus'), () => bauNeu(null), { 'aria-label': t('neu') }));

  let felder;
  if (d) {
    const eckig = d.p.length === 4;
    const r = eckig ? rechteck(d.p) : null;
    const stelle = (aendern) => (n) => {
      const neu = rechteck(d.p);
      aendern(neu, n);
      d.p = ecken(neu);
    };
    felder = [
      bauFeld('bName', h('input', {
        value: d.name, maxlength: '40',
        oninput: (e) => {
          d.name = e.target.value;
          bauGeaendert(false);
        }
      })),
      bauFeld('bTyp', h('select', {
        onchange: (e) => {
          d.typ = e.target.value;
          bauGeaendert(true);
        }
      }, ORTE.map((typ) => h('option', { value: typ, selected: typ === d.typ }, t('t_' + typ))))),
      h('div', { class: 'feld' }, h('span', null, t('bFarbe')), h('div', { class: 'farben' },
        knopf('farbe' + (!d.f ? ' an' : ''), null, () => {
          delete d.f;
          bauGeaendert(true);
        }, { style: 'background:' + FARBEN[d.typ], 'aria-label': t('t_' + d.typ) }),
        PALETTE.filter((c) => c !== FARBEN[d.typ]).map((c) => knopf('farbe' + (d.f === c ? ' an' : ''), null, () => {
          d.f = c;
          bauGeaendert(true);
        }, { style: 'background:' + c, 'aria-label': c })),
        h('input', {
          type: 'color', class: 'farbe frei' + (d.f && PALETTE.indexOf(d.f) < 0 ? ' an' : ''), value: farbe(d),
          oninput: (e) => {
            d.f = e.target.value.toLowerCase();
            bauGeaendert(false);
          },
          onchange: () => zeichne()
        }))),
      eckig ? h('div', { class: 'feld' }, h('span', null, t('bLage')), h('div', { class: 'paar' },
        bauZahl(r.cx, 0.05, stelle((neu, n) => { neu.cx = n; })),
        bauZahl(r.cy, 0.05, stelle((neu, n) => { neu.cy = n; })))) : null,
      eckig ? h('div', { class: 'feld' }, h('span', null, t('bMass')), h('div', { class: 'paar' },
        bauZahl(r.a, 0.05, stelle((neu, n) => { neu.a = Math.max(0.1, n); })),
        bauZahl(r.b, 0.05, stelle((neu, n) => { neu.b = Math.max(0.1, n); })))) : null,
      h('div', { class: 'paar' },
        eckig ? bauFeld('bWinkel', bauZahl(r.w, 5, stelle((neu, n) => { neu.w = n; }))) : null,
        bauFeld('bHoehe', bauZahl(d.h, 0.05, (n) => { d.h = Math.max(0, Math.min(30, n)); }))),
      h('div', { class: 'reihe' },
        knopf('ton', [icon('kopie'), t('kopieren')], () => bauNeu(d)),
        knopf('ton rot', [icon('eimer'), t('loeschen')], () => {
          b.items = b.items.filter((i) => i !== d);
          b.id = '';
          bauGeaendert(true);
        }))
    ];
  } else {
    const eingabe = h('input', {
      type: 'file', accept: '.glb,.gz', hidden: true,
      onchange: () => {
        if (eingabe.files[0]) bauModell(eingabe.files[0]);
        eingabe.value = '';
      }
    });
    felder = [
      h('div', { class: 'infos' }, info(f.modell ? 'gruen' : 'grau', 'wuerfel', t('modell'), [
        f.modell ? icon('haken') : null,
        h('span', { class: 'frei' }),
        knopf('ton', [icon('hoch'), t('hochladen')], () => eingabe.click()),
        f.modell ? knopf('rund', icon('eimer'), () => frage(t('modell'), t('loeschen'), 'warn voll', () => {
          gezeigt3 = '';
          sende('modellLoeschen', { filiale: b.key }, 'm_geloescht', null);
        }), { 'aria-label': t('loeschen') }) : null,
        eingabe]))
    ];
  }
  const sichern = () => sende('layoutSpeichern', {
    filiale: b.key,
    items: b.items.map((i) => ({ id: i.id, name: i.name, typ: i.typ, p: i.p, h: i.h, f: i.f || '' }))
  }, 'm_gespeichert', () => {
    S.bau = null;
    gezeigt = '';
    gezeigt3 = '';
  });
  return [
    leiste,
    h('div', { class: 'rolle inhalt' }, felder),
    h('div', { class: 'tat' }, h('div', { class: 'reihe' }, knopf('leise', t('abbrechen'), raus), knopf('haupt', t('speichern'), sichern, { disabled: !b.schmutzig })))
  ];
}

async function lade() {
  const r = await ruf('stand', {});
  if (r.ok) {
    nimm(r);
    return nachAnmeldung();
  }
  if (r.code === 'auth') return;
  fehler(r);
  app.replaceChildren(h('div', { class: 'anmeldung' }, h('div', { class: 'karte' },
    h('img', { class: 'logo', src: 'logo.png', alt: 'go asia' }),
    knopf('haupt', icon('neu'), lade, { 'aria-label': t('m_aktuell') }))));
}

function start() {
  const g = gemerkt();
  setSprache(g.sprache || vorgabe());
  S.filiale = g.filiale || '';
  S.modus = g.modus === '3d' ? '3d' : '2d';
  beiLast((an) => document.body.classList.toggle('laedt', an));
  beiAuth(() => {
    if (S.tok) abmelden(true);
  });
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState !== 'visible') return;
    frisch(true);
    version();
  });
  document.addEventListener('focusout', () => {
    if (S.alt) setTimeout(() => { if (S.alt && !tipptGerade()) zeichne(); }, 50);
  });
  window.addEventListener('popstate', zurueck);
  setInterval(version, 600000);
  if (BUILD !== 'dev' && 'serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(() => null);

  if (!g.tok) return anmeldung();
  S.tok = g.tok;
  setToken(g.tok);
  lade();
}

start();
