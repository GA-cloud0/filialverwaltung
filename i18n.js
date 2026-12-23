const TEXTE = {
  titel: ['门店任务', 'Filialaufgaben'],
  konto: ['账号', 'Konto'],
  passwort: ['密码', 'Passwort'],
  anmelden: ['登录', 'Anmelden'],
  abmelden: ['退出', 'Abmelden'],
  pwAendern: ['修改密码', 'Passwort ändern'],
  pwAlt: ['当前密码', 'Aktuelles Passwort'],
  pwNeu: ['新密码', 'Neues Passwort'],
  speichern: ['保存', 'Speichern'],
  abbrechen: ['取消', 'Abbrechen'],
  alle: ['全部门店', 'Alle Filialen'],
  offen: ['待处理', 'Offen'],
  pruefung: ['待审核', 'Prüfung'],
  erledigt: ['已完成', 'Erledigt'],
  zurueck: ['退回', 'Zurück'],
  spaet: ['超期', 'Überfällig'],
  neu: ['新任务', 'Neue Aufgabe'],
  bearbeiten: ['编辑', 'Bearbeiten'],
  loeschen: ['删除', 'Löschen'],
  fTitel: ['标题', 'Titel'],
  fText: ['说明', 'Beschreibung'],
  fFaellig: ['截止', 'Fällig'],
  fFilialen: ['门店', 'Filialen'],
  fOrt: ['位置', 'Ort'],
  fDateien: ['附件', 'Anhänge'],
  fAbteilungen: ['部门', 'Abteilung'],
  alleAbt: ['全部部门', 'Alle Abteilungen'],
  filiale: ['门店', 'Filiale'],
  bau: ['布局', 'Layout'],
  bName: ['名称', 'Name'],
  bTyp: ['类型', 'Typ'],
  bFarbe: ['颜色', 'Farbe'],
  bLage: ['位置', 'Position'],
  bMass: ['尺寸', 'Größe'],
  bWinkel: ['角度', 'Winkel'],
  bHoehe: ['高度', 'Höhe'],
  kopieren: ['复制', 'Kopieren'],
  modell: ['3D 模型', '3D-Modell'],
  hochladen: ['上传', 'Hochladen'],
  verwerfen: ['放弃修改', 'Änderungen verwerfen'],
  neuerLaden: ['新门店', 'Neue Filiale'],
  lKey: ['编号', 'Kürzel'],
  lDateien: ['文件', 'Dateien'],
  importieren: ['导入', 'Importieren'],
  ersetzen: ['覆盖布局', 'Layout ersetzen'],
  senden: ['发布', 'Senden'],
  notiz: ['备注', 'Notiz'],
  melden: ['提交', 'Melden'],
  freigeben: ['通过', 'Freigeben'],
  ablehnen: ['退回', 'Zurückgeben'],
  verlauf: ['记录', 'Verlauf'],
  fertig: ['完成', 'Fertig'],
  a_neu: ['创建', 'Erstellt'],
  a_aendern: ['修改', 'Geändert'],
  a_melden: ['提交', 'Gemeldet'],
  a_ok: ['通过', 'Freigegeben'],
  a_zurueck: ['退回', 'Zurückgegeben'],
  a_storno: ['取消', 'Storniert'],
  m_gespeichert: ['已保存', 'Gespeichert'],
  m_gesendet: ['已发布', 'Gesendet'],
  m_gemeldet: ['已提交', 'Gemeldet'],
  m_freigegeben: ['已通过', 'Freigegeben'],
  m_abgelehnt: ['已退回', 'Zurückgegeben'],
  m_geloescht: ['已删除', 'Gelöscht'],
  m_aktuell: ['已更新', 'Aktualisiert'],
  m_modell: ['模型已上传', 'Modell hochgeladen'],
  m_importiert: ['已导入', 'Importiert'],
  e_format: ['文件格式不支持', 'Format nicht unterstützt'],
  e_vergeben: ['已存在', 'Schon vorhanden'],
  e_alt: ['后端需要更新', 'Backend veraltet'],
  e_recht: ['没有权限', 'Keine Berechtigung'],
  e_login: ['账号或密码错误', 'Konto oder Passwort falsch'],
  e_locked: ['尝试次数过多', 'Zu viele Versuche'],
  e_netz: ['无法连接', 'Keine Verbindung'],
  e_server: ['请稍后重试', 'Bitte später erneut'],
  e_status: ['任务已变化', 'Aufgabe wurde geändert'],
  e_typ: ['文件类型不支持', 'Dateityp nicht erlaubt'],
  e_gross: ['文件过大', 'Datei zu groß'],
  e_viele: ['文件过多', 'Zu viele Dateien'],
  e_kurz: ['密码至少 8 位', 'Mindestens 8 Zeichen'],
  t_buero: ['办公室', 'Büro'],
  t_treppe: ['楼梯', 'Treppe'],
  t_aufzug: ['电梯', 'Aufzug'],
  t_packplatz: ['包菜区', 'Packplatz'],
  t_eingang: ['入口', 'Eingang'],
  t_regal: ['货架', 'Regal'],
  t_kuehlregal: ['立式冷柜', 'Kühlregal'],
  t_insel: ['冷冻岛', 'TK-Insel'],
  t_truhe: ['冷冻柜', 'TK-Truhe'],
  t_kasse: ['收银台', 'Kasse'],
  t_kuehlraum: ['冷库', 'Kühlraum'],
  t_tisch: ['工作台', 'Arbeitstisch'],
  t_display: ['堆头', 'Display']
};

const SPRACHEN = ['zh', 'de'];
let aktuell = 'zh';

export function sprache() {
  return aktuell;
}

export function setSprache(s) {
  aktuell = SPRACHEN.indexOf(s) >= 0 ? s : 'zh';
  document.documentElement.lang = aktuell;
  document.title = t('titel');
  return aktuell;
}

export function vorgabe() {
  return /^de/i.test(navigator.language || '') ? 'de' : 'zh';
}

export function t(key) {
  const e = TEXTE[key];
  return e ? e[SPRACHEN.indexOf(aktuell)] : key;
}

export function schluessel() {
  return TEXTE;
}

function zwei(n) {
  return ('0' + n).slice(-2);
}

export function tag(datum) {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(datum || '');
  if (!m) return '';
  return aktuell === 'de' ? m[3] + '.' + m[2] + '.' + m[1] : m[1] + '-' + m[2] + '-' + m[3];
}

export function zeit(iso) {
  const d = new Date(iso);
  if (!iso || isNaN(d.getTime())) return '';
  const uhr = zwei(d.getHours()) + ':' + zwei(d.getMinutes());
  if (aktuell === 'de') return zwei(d.getDate()) + '.' + zwei(d.getMonth() + 1) + '.' + d.getFullYear() + ' ' + uhr;
  return d.getFullYear() + '-' + zwei(d.getMonth() + 1) + '-' + zwei(d.getDate()) + ' ' + uhr;
}
