/**
 * VC Appointment Tracker — Google Apps Script backend
 * KK Sungai Besi · Perkhidmatan Konsultasi Secara Maya (VC)
 *
 * SETUP (once):
 * 1. Create a new Google Sheet (e.g. "VC Tracker 2027").
 * 2. Extensions → Apps Script → paste this whole file into Code.gs → Save.
 * 3. Run the function `setup` once (approve permissions). It creates the
 *    "Appointments" tab and sets the default PIN (change it in SETTINGS below
 *    BEFORE running, or later under Project Settings → Script properties → PIN).
 * 4. Deploy → New deployment → type "Web app"
 *      Execute as: Me
 *      Who has access: Anyone
 *    Copy the Web app URL (ends in /exec) and paste it into the page's ⚙ Settings.
 * 5. Whenever you change this code: Deploy → Manage deployments → Edit → Version: New.
 */

const SETTINGS = {
  DEFAULT_PIN: '1234',          // change before running setup()
  SHEET: 'Appointments',
  CLINIC: 'KK Sungai Besi'
};

const COLS = ['ID', 'CreatedAt', 'UpdatedAt', 'Nama', 'IC', 'Jantina', 'Umur', 'TarikhLahir',
  'Skop', 'SubSkop', 'Status', 'TarikhTemujanji', 'Bulan', 'Indikasi', 'Platform', 'Hasil',
  'Catatan', 'SusulanDari', 'Pegawai'];

const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August',
  'September', 'October', 'November', 'December'];

/* ---------------- setup ---------------- */
function setup() {
  const ss = SpreadsheetApp.getActive();
  let sh = ss.getSheetByName(SETTINGS.SHEET);
  if (!sh) sh = ss.insertSheet(SETTINGS.SHEET);
  sh.getRange(1, 1, 1, COLS.length).setValues([COLS]).setFontWeight('bold').setBackground('#e8f0fe');
  sh.setFrozenRows(1);
  // keep IC and dates as plain text so leading zeros never disappear
  sh.getRange('E:E').setNumberFormat('@');
  sh.getRange('H:H').setNumberFormat('@');
  sh.getRange('L:L').setNumberFormat('@');
  const props = PropertiesService.getScriptProperties();
  if (!props.getProperty('PIN')) props.setProperty('PIN', SETTINGS.DEFAULT_PIN);
  rebuildReten(new Date().getFullYear() + 1);
  rebuildReten(new Date().getFullYear());
}

/* ---------------- web API ---------------- */
function doGet() {
  return json({ ok: true, app: 'VC Tracker', clinic: SETTINGS.CLINIC });
}

function doPost(e) {
  let req;
  try { req = JSON.parse(e.postData.contents); } catch (err) { return json({ ok: false, error: 'Bad request' }); }
  const pin = PropertiesService.getScriptProperties().getProperty('PIN') || SETTINGS.DEFAULT_PIN;
  if (String(req.pin || '') !== String(pin)) return json({ ok: false, error: 'PIN salah' });

  const lock = LockService.getScriptLock();
  try {
    if (req.action !== 'list') lock.waitLock(20000);
    switch (req.action) {
      case 'list':   return json({ ok: true, rows: listRows() });
      case 'add':    return json({ ok: true, row: addRow(req.row) });
      case 'update': return json({ ok: true, row: updateRow(req.row) });
      case 'delete': return json({ ok: true, id: deleteRow(req.id) });
      default:       return json({ ok: false, error: 'Unknown action' });
    }
  } catch (err) {
    return json({ ok: false, error: String(err && err.message || err) });
  } finally {
    try { lock.releaseLock(); } catch (e2) {}
  }
}

function json(o) {
  return ContentService.createTextOutput(JSON.stringify(o)).setMimeType(ContentService.MimeType.JSON);
}

/* ---------------- data ---------------- */
function sheet_() {
  const sh = SpreadsheetApp.getActive().getSheetByName(SETTINGS.SHEET);
  if (!sh) throw new Error('Run setup() first');
  return sh;
}

function listRows() {
  const sh = sheet_();
  const last = sh.getLastRow();
  if (last < 2) return [];
  const vals = sh.getRange(2, 1, last - 1, COLS.length).getDisplayValues();
  return vals.filter(r => r[0]).map(r => {
    const o = {}; COLS.forEach((c, i) => o[c] = r[i]); return o;
  });
}

function clean_(row) {
  const o = {};
  COLS.forEach(c => o[c] = row && row[c] != null ? String(row[c]).trim() : '');
  o.IC = o.IC.replace(/\D/g, '');
  const d = icInfo_(o.IC, o.TarikhTemujanji);
  if (d) { o.Jantina = d.gender; o.Umur = String(d.age); o.TarikhLahir = d.dob; }
  if (o.TarikhTemujanji) {
    const m = Number(o.TarikhTemujanji.slice(5, 7));
    o.Bulan = MONTHS[m - 1] || '';
  }
  return o;
}

function addRow(row) {
  const sh = sheet_();
  const o = clean_(row);
  o.ID = o.ID || Utilities.getUuid().slice(0, 8);
  o.CreatedAt = o.UpdatedAt = Utilities.formatDate(new Date(), 'Asia/Kuala_Lumpur', 'yyyy-MM-dd HH:mm');
  sh.appendRow(COLS.map(c => o[c]));
  afterWrite_(o.TarikhTemujanji);
  return o;
}

function findRow_(id) {
  const sh = sheet_();
  const last = sh.getLastRow();
  if (last < 2) return -1;
  const ids = sh.getRange(2, 1, last - 1, 1).getDisplayValues();
  for (let i = 0; i < ids.length; i++) if (ids[i][0] === id) return i + 2;
  return -1;
}

function updateRow(row) {
  const sh = sheet_();
  const r = findRow_(row.ID);
  if (r < 0) throw new Error('Rekod tidak dijumpai');
  const old = sh.getRange(r, 1, 1, COLS.length).getDisplayValues()[0];
  const merged = {}; COLS.forEach((c, i) => merged[c] = row[c] != null ? row[c] : old[i]);
  const o = clean_(merged);
  o.ID = old[0]; o.CreatedAt = old[1];
  o.UpdatedAt = Utilities.formatDate(new Date(), 'Asia/Kuala_Lumpur', 'yyyy-MM-dd HH:mm');
  sh.getRange(r, 1, 1, COLS.length).setValues([COLS.map(c => o[c])]);
  afterWrite_(o.TarikhTemujanji, old[11]);
  return o;
}

function deleteRow(id) {
  const sh = sheet_();
  const r = findRow_(id);
  if (r < 0) throw new Error('Rekod tidak dijumpai');
  const date = sh.getRange(r, 12).getDisplayValue();
  sh.deleteRow(r);
  afterWrite_(date);
  return id;
}

function afterWrite_(d1, d2) {
  const years = {};
  [d1, d2].forEach(d => { if (d && /^\d{4}/.test(d)) years[d.slice(0, 4)] = 1; });
  Object.keys(years).forEach(y => rebuildReten(Number(y)));
}

/* ---------------- IC → DOB / age / gender ---------------- */
function icInfo_(ic, refDate) {
  if (!/^\d{12}$/.test(ic)) return null;
  const yy = Number(ic.slice(0, 2)), mm = Number(ic.slice(2, 4)), dd = Number(ic.slice(4, 6));
  if (mm < 1 || mm > 12 || dd < 1 || dd > 31) return null;
  const ref = refDate && /^\d{4}-\d{2}-\d{2}$/.test(refDate) ? new Date(refDate + 'T00:00:00') : new Date();
  const nowYY = ref.getFullYear() % 100;
  const yyyy = yy > nowYY ? 1900 + yy : 2000 + yy;
  let age = ref.getFullYear() - yyyy;
  if (ref.getMonth() + 1 < mm || (ref.getMonth() + 1 === mm && ref.getDate() < dd)) age--;
  return {
    dob: yyyy + '-' + String(mm).padStart(2, '0') + '-' + String(dd).padStart(2, '0'),
    age: age,
    gender: Number(ic.slice(-1)) % 2 === 1 ? 'Lelaki' : 'Perempuan'
  };
}

/* ---------------- monthly return (Reten) ---------------- */
const SUB_PL = ['Saringan Kesihatan', 'Pengurangan Risiko', 'NCD', 'CD'];
const SUB_KI = ['Antenatal', 'Postnatal', 'Perancang Keluarga', 'Lain-lain'];
const SOKONG = ['Cara Kerja', 'Fisioterapi', 'Dietetik', 'Pemakanan', 'Psikologi',
  'Perkhidmatan Farmasi', 'Multi-Disciplinary Team (MDT)', 'Lain-lain'];

function retenRow_(rows) {
  const n = {
    baru: 0, a1: 0, a2: 0, a3: 0, a4: 0, m: 0, f: 0, diberi: rows.length,
    myvas: 0, gmeet: 0, lain: 0, tb: 0, cicir: 0
  };
  const pl = SUB_PL.map(() => 0), ki = SUB_KI.map(() => 0), sk = SOKONG.map(() => 0);
  rows.forEach(r => {
    if (r.Status === 'Baru') n.baru++;
    const age = Number(r.Umur);
    if (r.Umur !== '' && !isNaN(age)) {
      if (age < 18) n.a1++; else if (age < 25) n.a2++; else if (age < 60) n.a3++; else n.a4++;
    }
    if (r.Jantina === 'Lelaki') n.m++; else if (r.Jantina === 'Perempuan') n.f++;
    if (r.Hasil === 'Berjaya') {
      if (r.Platform === 'MyVAS') n.myvas++;
      else if (r.Platform === 'Google Meet') n.gmeet++;
      else n.lain++;
    }
    if (r.Hasil === 'Tidak Berjaya') n.tb++;
    if (r.Hasil === 'Cicir') n.cicir++;
    if (r.Hasil === 'Berjaya' || r.Hasil === 'Tidak Berjaya') {   // hadir
      if (r.Skop === 'Pesakit Luar') { const i = SUB_PL.indexOf(r.SubSkop); if (i >= 0) pl[i]++; }
      else if (r.Skop === 'Kesihatan Ibu') { const i = SUB_KI.indexOf(r.SubSkop); if (i >= 0) ki[i]++; }
      else { const i = SOKONG.indexOf(r.Skop); if (i >= 0) sk[i]++; }
    }
  });
  return [n.baru, n.a1, n.a2, n.a3, n.a4, n.m, n.f, n.diberi, n.myvas, n.gmeet, n.lain, n.tb, n.cicir]
    .concat(pl, ki, sk);
}

function rebuildReten(year) {
  year = Number(year) || new Date().getFullYear();
  const ss = SpreadsheetApp.getActive();
  const name = 'Reten ' + year;
  let sh = ss.getSheetByName(name);
  if (!sh) sh = ss.insertSheet(name);
  sh.clear();
  const all = listRows().filter(r => (r.TarikhTemujanji || '').slice(0, 4) === String(year));
  const head = ['Bulan', 'Pelanggan Berdaftar (Baru)', '<18', '18-24', '25-59', '≥60', 'Lelaki', 'Perempuan',
    'Diberi Janjitemu VC', 'Berjaya: MyVAS', 'Berjaya: Google Meet', 'Berjaya: Lain-lain',
    'Tidak Berjaya', 'Cicir']
    .concat(SUB_PL.map(s => 'PL: ' + s), SUB_KI.map(s => 'KI: ' + s), SOKONG);
  const out = [['RETEN BULANAN PERKHIDMATAN KONSULTASI SECARA MAYA — ' + SETTINGS.CLINIC + ' — ' + year],
    ['Dikemaskini automatik: ' + Utilities.formatDate(new Date(), 'Asia/Kuala_Lumpur', 'dd/MM/yyyy HH:mm')],
    head];
  const total = head.slice(1).map(() => 0);
  MONTHS.forEach((m, i) => {
    const mm = String(i + 1).padStart(2, '0');
    const v = retenRow_(all.filter(r => r.TarikhTemujanji.slice(5, 7) === mm));
    v.forEach((x, j) => total[j] += x);
    out.push([m].concat(v));
  });
  out.push(['JUMLAH'].concat(total));
  const w = head.length;
  sh.getRange(1, 1, out.length, w).setValues(out.map(r => r.concat(Array(w - r.length).fill(''))));
  sh.getRange(1, 1).setFontWeight('bold').setFontSize(12);
  sh.getRange(3, 1, 1, w).setFontWeight('bold').setBackground('#e8f0fe').setWrap(true);
  sh.getRange(out.length, 1, 1, w).setFontWeight('bold').setBackground('#f1f3f4');
  sh.setFrozenRows(3); sh.setFrozenColumns(1);
}
