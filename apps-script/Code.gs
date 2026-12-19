/**
 * Máy chủ dữ liệu cho app Điểm danh — ghi thẳng vào sheet tháng "BẢNG ĐIỂM DANH".
 * Mỗi tháng (kỳ công 21 → 20) là một sheet riêng. Sheet tháng mới được tạo bằng cách
 * nhân bản sheet tháng gần nhất (giữ nguyên định dạng), xoá điểm danh cũ và bỏ người đã nghỉ việc.
 *
 * Cài đặt: Tiện ích mở rộng → Apps Script → dán file này → chỉ đổi PIN ở dòng `const PIN` (ít nhất 6 ký tự) → Lưu →
 * Triển khai → Tùy chọn triển khai mới → Ứng dụng web (Thực thi: Tôi · Truy cập: Bất kỳ ai).
 */
const PIN = 'DOI-MA-NAY';

const SYM = {P: '✔', E: '!', U: '✖', OFF: 'OFF', OT: 'C*', Q: '?'};
const COLOR = {P: '#38761d', E: '#bf9000', U: '#cc0000', Q: '#cc0000', OT: '#1155cc', OFF: '#000000', L: '#000000'};
const WD = ['CN', 'T2', 'T3', 'T4', 'T5', 'T6', 'T7'];
const ALIAS_SHEET = 'APP_BIDANH';

function doPost(e) {
  let out;
  try {
    const req = JSON.parse(e.postData.contents);
    if (String(PIN).length < 6 || /^DOI-MA/.test(PIN)) throw new Error('PIN_YEU');
    if (String(req.pin) !== String(PIN)) throw new Error('PIN');
    out = {ok: true, data: handle(req)};
  } catch (err) {
    out = {ok: false, error: String(err && err.message || err)};
  }
  return ContentService.createTextOutput(JSON.stringify(out)).setMimeType(ContentService.MimeType.JSON);
}
function doGet() { return ContentService.createTextOutput('App điểm danh: máy chủ đang chạy.'); }

function handle(req) {
  switch (req.action) {
    case 'load': return withLock(() => load(req.date));
    case 'getDays': return {days: getDays(req.dates || [])};
    case 'saveDay': return withLock(() => saveDay(req.date, req.marks || {}));
    case 'saveStaff': return withLock(() => saveStaff(req.staff || [], req.from));
    case 'deleteStaff': return withLock(() => deleteStaff(req.id, req.from));
    case 'saveAliases': return withLock(() => saveAliases(req.map || {}));
    default: throw new Error('Hành động không hợp lệ');
  }
}
function withLock(fn) {
  const lock = LockService.getScriptLock();
  lock.waitLock(25000);
  try { return fn(); } finally { lock.releaseLock(); }
}

// ---------- Ngày & kỳ công ----------
const p2 = n => (n < 10 ? '0' : '') + n;
const isoOf = d => d.getFullYear() + '-' + p2(d.getMonth() + 1) + '-' + p2(d.getDate());
const dateOf = iso => { const a = iso.split('-').map(Number); return new Date(a[0], a[1] - 1, a[2]); };
function periodOf(iso) {
  const a = iso.split('-').map(Number);
  let y = a[0], m = a[2] >= 21 ? a[1] + 1 : a[1];
  if (m === 13) { m = 1; y++; }
  const pm = m === 1 ? 12 : m - 1, py = m === 1 ? y - 1 : y;
  return {y: y, m: m, start: py + '-' + p2(pm) + '-21', end: y + '-' + p2(m) + '-20', key: y * 12 + m};
}
function cellIso(v) {
  if (v && typeof v.getFullYear === 'function') return isoOf(v);
  const s = String(v || '').trim();
  let m = /^(\d{4})-(\d{2})-(\d{2})/.exec(s);
  if (m) return m[0];
  m = /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/.exec(s);
  return m ? m[3] + '-' + p2(+m[2]) + '-' + p2(+m[1]) : '';
}

// ---------- Tìm & đọc sheet tháng ----------
function norm(s) { return String(s || '').toUpperCase().replace(/\s+/g, ' ').trim(); }
function monthSheets() {
  const out = [];
  SpreadsheetApp.getActiveSpreadsheet().getSheets().forEach(sh => {
    const v = sh.getRange(1, 1, 3, 4).getDisplayValues();
    if (norm(v[1][0]).indexOf('ĐIỂM DANH') < 0) return;
    const y = Number(v[2][1]), m = Number(v[2][3]);
    if (y > 2000 && m >= 1 && m <= 12) out.push({sh: sh, key: y * 12 + m, y: y, m: m});
  });
  return out;
}
function findSheet(p) { const f = monthSheets().filter(x => x.key === p.key)[0]; return f ? f.sh : null; }

/** Bố cục: hàng tiêu đề (có "ID" và "HỌ VÀ TÊN"), cột theo tên, cột ngày theo hàng ngày (cách tiêu đề 3 hàng). */
function layout(sh) {
  const lastCol = sh.getLastColumn(), top = sh.getRange(1, 1, 12, lastCol).getDisplayValues();
  let hr = -1;
  for (let r = 0; r < 12; r++) if (top[r].map(norm).indexOf('ID') >= 0 && top[r].map(norm).indexOf('HỌ VÀ TÊN') >= 0) { hr = r; break; }
  if (hr < 0) throw new Error('Không tìm thấy hàng tiêu đề trong sheet ' + sh.getName());
  const H = top[hr].map(norm), col = names => { for (const n of names) { const i = H.indexOf(n); if (i >= 0) return i + 1; } return 0; };
  const L = {header: hr + 1, stt: col(['STT']), msnv: col(['MSNV', 'MÃ SỐ NV']), id: col(['ID']), name: col(['HỌ VÀ TÊN']),
    start: col(['NGÀY VÀO']), left: col(['NGÀY NGHỈ VIỆC']), pos: col(['VỊ TRÍ']), note1: col(['NOTE1']), note2: col(['NOTE2']), days: {}, dayCols: []};
  const dateRow = hr + 1 - 3, dv = sh.getRange(dateRow, 1, 1, lastCol).getValues()[0];
  for (let c = 0; c < lastCol; c++) { const iso = cellIso(dv[c]); if (iso && (!L.note1 || c + 1 < L.note1)) { L.days[iso] = c + 1; L.dayCols.push(c + 1); } }
  L.dateRow = dateRow;
  const lastRow = sh.getLastRow(), colA = sh.getRange(1, 1, lastRow, 1).getDisplayValues();
  L.total = 0;
  for (let r = L.header; r < lastRow; r++) if (norm(colA[r][0]) === 'TOTAL') { L.total = r + 1; break; }
  L.first = L.header + 1;
  L.last = (L.total || lastRow + 1) - 1;
  return L;
}
function readRows(sh, L) {
  const n = L.last - L.first + 1;
  if (n <= 0) return [];
  const w = sh.getLastColumn(), vals = sh.getRange(L.first, 1, n, w).getValues(), disp = sh.getRange(L.first, 1, n, w).getDisplayValues();
  return vals.map((v, i) => ({row: L.first + i, v: v, d: disp[i]}));
}
function staffOf(r, L) {
  const id = String(r.d[L.id - 1] || '').trim();
  if (!/^\d{3,9}$/.test(id)) return null;
  const s = {id: id, ord: Number(r.d[L.stt - 1]) || r.row, msnv: L.msnv ? r.d[L.msnv - 1] : '', name: r.d[L.name - 1],
    start: L.start ? cellIso(r.v[L.start - 1]) : '', pos: L.pos ? r.d[L.pos - 1] : '', note: L.note1 ? r.d[L.note1 - 1] : ''};
  const left = L.left ? cellIso(r.v[L.left - 1]) : '';
  if (left) s.left = left;
  return s;
}

// ---------- Tạo sheet tháng mới ----------
function ensureSheet(p) {
  let sh = findSheet(p);
  if (sh) return sh;
  const all = monthSheets();
  if (!all.length) throw new Error('Chưa có sheet "BẢNG ĐIỂM DANH" nào để làm mẫu.');
  const before = all.filter(x => x.key < p.key).sort((a, b) => b.key - a.key);
  const src = (before[0] || all.sort((a, b) => a.key - b.key)[0]).sh;
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  sh = src.copyTo(ss).setName('BẢNG ĐIỂM DANH T' + p2(p.m) + '.' + p.y);
  sh.getRange(3, 2).setValue(p.y);
  sh.getRange(3, 4).setValue(p.m);
  const L = layout(sh), cols = L.dayCols.slice().sort((a, b) => a - b);
  const startD = dateOf(p.start), endIso = p.end;
  const dates = [], wds = [], nums = [];
  cols.forEach((c, i) => {
    const d = new Date(startD.getFullYear(), startD.getMonth(), startD.getDate() + i), iso = isoOf(d), on = iso <= endIso;
    dates.push(on ? d : ''); wds.push(on ? WD[d.getDay()] : ''); nums.push(on ? String(d.getDate()) : '');
  });
  if (cols.length) {
    const c0 = cols[0], n = cols.length;
    sh.getRange(L.dateRow, c0, 1, n).setValues([dates]);
    sh.getRange(L.header - 1, c0, 1, n).setValues([wds]);
    sh.getRange(L.header, c0, 1, n).setValues([nums]);
    if (L.last >= L.first) { sh.getRange(L.first, c0, L.last - L.first + 1, n).clearContent().clearNote(); }
  }
  if (L.note2 && L.last >= L.first) sh.getRange(L.first, L.note2, L.last - L.first + 1, 1).clearContent();
  // Bỏ người đã nghỉ việc trước kỳ mới
  const L2 = layout(sh);
  readRows(sh, L2).reverse().forEach(r => { const s = staffOf(r, L2); if (s && s.left && s.left <= p.start) sh.deleteRow(r.row); });
  renumber(sh);
  setTotals(sh);
  return sh;
}
function renumber(sh) {
  const L = layout(sh);
  if (!L.stt) return;
  let n = 0;
  readRows(sh, L).forEach(r => { if (String(r.d[L.name - 1] || '').trim()) sh.getRange(r.row, L.stt).setValue(++n); });
}
function setTotals(sh) {
  const L = layout(sh);
  if (!L.total || L.last < L.first) return;
  const { first, last } = L, f = [];
  const cols = L.dayCols.slice().sort((a, b) => a - b);
  if (!cols.length) return;
  cols.forEach(c => {
    const a = colName(c) + first + ':' + colName(c) + last;
    f.push('=COUNTIF(' + a + ',"✔")+COUNTIF(' + a + ',2)+COUNTIF(' + a + ',"*h*")+COUNTIF(' + a + ',"C~*")');
  });
  sh.getRange(L.total, cols[0], 1, cols.length).setFormulas([f]);
}
function colName(c) { let s = ''; while (c > 0) { const m = (c - 1) % 26; s = String.fromCharCode(65 + m) + s; c = (c - m - 1) / 26; } return s; }

// ---------- Hành động ----------
function load(iso) {
  const p = periodOf(iso), sh = ensureSheet(p), L = layout(sh);
  const staff = readRows(sh, L).map(r => staffOf(r, L)).filter(Boolean);
  return {staff: staff, aliases: readAliases(), reasons: readReasons(p), period: {y: p.y, m: p.m, start: p.start, end: p.end, sheet: sh.getName()}};
}

/** Lý do đã từng nhập (ghi chú trong ô ngày) ở tháng này và 2 tháng trước → [{r, n, ids}] để gợi ý. */
function readReasons(p) {
  const map = {};
  try {
    monthSheets().filter(x => x.key <= p.key && x.key > p.key - 3).forEach(x => {
      const sh = x.sh, L = layout(sh), cols = L.dayCols;
      if (!cols.length || L.last < L.first) return;
      const rows = readRows(sh, L), n = L.last - L.first + 1;
      const notes = sh.getRange(L.first, cols[0], n, cols[cols.length - 1] - cols[0] + 1).getNotes();
      rows.forEach((r, i) => {
        const st = staffOf(r, L);
        if (!st) return;
        notes[i].forEach(t => {
          const v = String(t || '').trim();
          if (!v) return;
          const k = v.toLowerCase().replace(/\s+/g, ' ');
          const e = map[k] || (map[k] = {r: v, n: 0, ids: {}});
          e.n++; e.ids[st.id] = (e.ids[st.id] || 0) + 1;
        });
      });
    });
  } catch (e) { /* gợi ý không bắt buộc */ }
  return Object.keys(map).map(k => map[k]).sort((a, b) => b.n - a.n).slice(0, 80);
}

function parseCell(v, note) {
  const s = String(v == null ? '' : v).trim();
  if (!s) return null;
  let m;
  const u = s.toUpperCase();
  if (s === '✔' || s === '2') m = {s: 'P'};
  else if (s === '!' || s === '1') m = {s: 'E'};
  else if (s === '✖' || s === '0') m = {s: 'U'};
  else if (u === 'OFF') m = {s: 'OFF'};
  else if (u === 'C*') m = {s: 'OT'};
  else if (s === '?') m = {s: 'Q'};
  else if (/\d\s*h/i.test(s)) m = {s: 'L', t: s};
  else return null;
  if (note && String(note).trim()) m.r = String(note).trim();
  return m;
}

function getDays(dates) {
  const out = {}, byP = {};
  dates.forEach(d => { out[d] = {}; const p = periodOf(d); (byP[p.key] = byP[p.key] || {p: p, ds: []}).ds.push(d); });
  Object.keys(byP).forEach(k => {
    const sh = findSheet(byP[k].p);
    if (!sh) return;
    const L = layout(sh), rows = readRows(sh, L);
    const n = L.last - L.first + 1;
    byP[k].ds.forEach(d => {
      const c = L.days[d];
      if (!c || n <= 0) return;
      const notes = sh.getRange(L.first, c, n, 1).getNotes();
      rows.forEach((r, i) => {
        const s = staffOf(r, L);
        if (!s) return;
        const m = parseCell(r.d[c - 1], notes[i][0]);
        if (m) out[d][s.id] = m;
      });
    });
  });
  return out;
}

function saveDay(iso, marks) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(iso)) throw new Error('Ngày không hợp lệ');
  const sh = ensureSheet(periodOf(iso)), L = layout(sh), c = L.days[iso];
  if (!c) throw new Error('Không có cột ngày ' + iso);
  const rows = readRows(sh, L), n = rows.length;
  if (!n) return {count: 0};
  const vals = [], notes = [], colors = [];
  const cur = sh.getRange(L.first, c, n, 1).getNotes();
  rows.forEach((r, i) => {
    const s = staffOf(r, L), m = s ? marks[s.id] : null;
    if (!s) { vals.push([r.v[c - 1]]); notes.push([cur[i][0]]); colors.push(['#000000']); return; }
    vals.push([m ? (m.s === 'L' ? (m.t || '*h') : SYM[m.s] || '') : '']);
    notes.push([m && m.r ? m.r : '']);
    colors.push([m ? COLOR[m.s] || '#000000' : '#000000']);
  });
  const rg = sh.getRange(L.first, c, n, 1);
  rg.setValues(vals); rg.setNotes(notes); rg.setFontColors(colors);
  if (L.note2) writeNote2(sh, L, rows);
  setTotals(sh);
  return {count: Object.keys(marks).length};
}

/** NOTE2 = tóm tắt lý do trong kỳ: "18: Bận việc gia đình; 19: Ốm". */
function writeNote2(sh, L, rows) {
  const cols = L.dayCols.slice().sort((a, b) => a - b), n = rows.length;
  if (!cols.length || !n) return;
  const notes = sh.getRange(L.first, cols[0], n, cols[cols.length - 1] - cols[0] + 1).getNotes();
  const dv = sh.getRange(L.dateRow, cols[0], 1, cols[cols.length - 1] - cols[0] + 1).getValues()[0];
  const out = rows.map((r, i) => {
    if (!staffOf(r, L)) return [r.v[L.note2 - 1]];
    const parts = [];
    notes[i].forEach((t, j) => { if (t && String(t).trim()) { const iso = cellIso(dv[j]); parts.push((iso ? Number(iso.slice(8)) : '') + ': ' + String(t).trim()); } });
    return [parts.join('; ')];
  });
  sh.getRange(L.first, L.note2, n, 1).setValues(out);
}

function sheetsFrom(fromIso) {
  const p = periodOf(fromIso || isoOf(new Date()));
  ensureSheet(p);
  return monthSheets().filter(x => x.key >= p.key).map(x => ({sh: x.sh, start: periodOf(x.y + '-' + p2(x.m) + '-20').start}));
}

function saveStaff(list, fromIso) {
  sheetsFrom(fromIso).forEach(t => {
    const sh = t.sh;
    list.forEach(s => {
      if (!s || !/^\d{3,9}$/.test(String(s.id))) return;
      const L = layout(sh), rows = readRows(sh, L);
      let r = rows.filter(x => { const o = staffOf(x, L); return o && o.id === String(s.id); })[0];
      if (!r) {
        if (s.left && s.left <= t.start) return;
        const blank = rows.filter(x => !String(x.d[L.name - 1] || '').trim() || /chờ tuyển/i.test(x.d[L.name - 1]))[0];
        const at = blank ? blank.row : (L.total || L.last + 1);
        if (!blank || /chờ tuyển/i.test(blank.d[L.name - 1])) sh.insertRowBefore(at);
        r = {row: at};
      }
      const set = (c, v) => { if (c) sh.getRange(r.row, c).setValue(v); };
      set(L.msnv, s.msnv || 'NEW'); set(L.id, String(s.id)); set(L.name, s.name || '');
      set(L.start, s.start ? dateOf(s.start) : ''); set(L.left, s.left ? dateOf(s.left) : '');
      set(L.pos, s.pos || '');
      if (L.note1) set(L.note1, s.left ? (s.note && s.note !== 'NV' ? s.note : 'NV') : (s.note === 'NV' || s.note === 'OUT' ? '' : s.note || ''));
    });
    renumber(sh);
    setTotals(sh);
  });
  return {};
}

function deleteStaff(id, fromIso) {
  sheetsFrom(fromIso).forEach(t => {
    const L = layout(t.sh);
    readRows(t.sh, L).reverse().forEach(r => { const s = staffOf(r, L); if (s && s.id === String(id)) t.sh.deleteRow(r.row); });
    renumber(t.sh); setTotals(t.sh);
  });
  return {};
}

// ---------- Bí danh tên Zalo (sheet ẩn) ----------
function aliasSheet() {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  let sh = ss.getSheetByName(ALIAS_SHEET);
  if (!sh) { sh = ss.insertSheet(ALIAS_SHEET); sh.getRange(1, 1, 1, 2).setValues([['Tên Zalo (chuẩn hoá)', 'ID hoặc ignore']]); sh.hideSheet(); }
  return sh;
}
function readAliases() {
  const sh = aliasSheet(), n = sh.getLastRow() - 1, map = {};
  if (n > 0) sh.getRange(2, 1, n, 2).getDisplayValues().forEach(r => { if (r[0]) map[r[0]] = r[1]; });
  return map;
}
function saveAliases(map) {
  const sh = aliasSheet(), n = sh.getLastRow() - 1, rows = Object.keys(map).map(k => [k, String(map[k])]);
  if (n > 0) sh.getRange(2, 1, n, 2).clearContent();
  if (rows.length) sh.getRange(2, 1, rows.length, 2).setNumberFormat('@').setValues(rows);
  return {};
}
