/**
 * Máy chủ dữ liệu cho app Điểm danh — dán vào Google Sheets: Tiện ích mở rộng → Apps Script.
 * 1. Đổi PIN bên dưới thành mã riêng của bạn (ít nhất 6 ký tự).
 * 2. Triển khai → Tùy chọn triển khai mới → Loại: Ứng dụng web
 *    Thực thi dưới dạng: Tôi · Người có quyền truy cập: Bất kỳ ai → Triển khai.
 * 3. Sao chép "URL ứng dụng web" (kết thúc bằng /exec) dán vào app.
 */
const PIN = 'DOI-MA-NAY';

const SH = {
  staff: ['STT', 'MSNV', 'ID', 'Họ và tên', 'Ngày vào', 'Vị trí', 'NOTE1', 'Ngày nghỉ việc'],
  days: ['Ngày', 'ID', 'Họ và tên', 'Mã', 'Trạng thái', 'Giờ', 'Lý do'],
  alias: ['Tên Zalo (chuẩn hoá)', 'ID hoặc ignore'],
};
const NAME = {staff: 'NhanVien', days: 'DiemDanh', alias: 'BiDanh'};
const LABEL = {P: 'Có mặt', L: 'Trễ/Sớm', E: 'Nghỉ có phép', U: 'Nghỉ không duyệt', OFF: 'OFF', OT: 'OT', Q: 'Chưa xác nhận'};

function doPost(e) {
  let out;
  try {
    const req = JSON.parse(e.postData.contents);
    if (PIN === 'DOI-MA-NAY' || String(req.pin) !== PIN) throw new Error('PIN');
    out = {ok: true, data: handle(req)};
  } catch (err) {
    out = {ok: false, error: String(err.message || err)};
  }
  return ContentService.createTextOutput(JSON.stringify(out)).setMimeType(ContentService.MimeType.JSON);
}

function doGet() {
  return ContentService.createTextOutput('App điểm danh: máy chủ đang chạy.');
}

function handle(req) {
  switch (req.action) {
    case 'load': return {staff: readStaff(), aliases: readAliases()};
    case 'getDays': return {days: readDays(req.dates || [])};
    case 'saveDay': return withLock(() => writeDay(req.date, req.marks || {}));
    case 'saveStaff': return withLock(() => upsertStaff(req.staff || []));
    case 'deleteStaff': return withLock(() => deleteStaff(req.id));
    case 'saveAliases': return withLock(() => writeAliases(req.map || {}));
    default: throw new Error('Hành động không hợp lệ');
  }
}

function withLock(fn) {
  const lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try { return fn(); } finally { lock.releaseLock(); }
}

function sheet(key) {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  let sh = ss.getSheetByName(NAME[key]);
  if (!sh) {
    sh = ss.insertSheet(NAME[key]);
    sh.getRange(1, 1, 1, SH[key].length).setValues([SH[key]]).setFontWeight('bold').setBackground('#34a853').setFontColor('#ffffff');
    sh.setFrozenRows(1);
    sh.getRange('A:Z').setNumberFormat('@');
  }
  return sh;
}

function rows(key) {
  const sh = sheet(key), n = sh.getLastRow() - 1;
  return n > 0 ? sh.getRange(2, 1, n, SH[key].length).getDisplayValues() : [];
}

function rewrite(key, data) {
  const sh = sheet(key), n = sh.getLastRow() - 1, w = SH[key].length;
  if (n > 0) sh.getRange(2, 1, n, w).clearContent();
  if (data.length) sh.getRange(2, 1, data.length, w).setNumberFormat('@').setValues(data);
}

function readStaff() {
  return rows('staff').filter(r => r[2]).map(r => {
    const s = {ord: Number(r[0]) || 0, msnv: r[1], id: String(r[2]), name: r[3], start: r[4], pos: r[5], note: r[6]};
    if (r[7]) s.left = r[7];
    return s;
  });
}

function upsertStaff(list) {
  const cur = readStaff(), idx = {};
  cur.forEach((s, i) => idx[s.id] = i);
  list.forEach(s => { if (s && s.id) { if (s.id in idx) cur[idx[s.id]] = s; else { idx[s.id] = cur.length; cur.push(s); } } });
  cur.sort((a, b) => (a.ord || 9e9) - (b.ord || 9e9));
  rewrite('staff', cur.map(s => [String(s.ord || ''), s.msnv || '', s.id, s.name || '', s.start || '', s.pos || '', s.note || '', s.left || '']));
  return {count: cur.length};
}

function deleteStaff(id) {
  rewrite('staff', readStaff().filter(s => s.id !== String(id)).map(s => [String(s.ord || ''), s.msnv || '', s.id, s.name || '', s.start || '', s.pos || '', s.note || '', s.left || '']));
  return {};
}

function readDays(dates) {
  const want = {}, out = {};
  dates.forEach(d => { want[d] = 1; out[d] = {}; });
  rows('days').forEach(r => {
    if (!want[r[0]] || !r[1] || !r[3]) return;
    const m = {s: r[3]};
    if (r[5]) m.t = r[5];
    if (r[6]) m.r = r[6];
    out[r[0]][r[1]] = m;
  });
  return out;
}

function writeDay(date, marks) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) throw new Error('Ngày không hợp lệ');
  const names = {};
  readStaff().forEach(s => names[s.id] = s.name);
  const keep = rows('days').filter(r => r[0] && r[0] !== date);
  const add = Object.keys(marks).map(id => {
    const m = marks[id] || {};
    return [date, id, names[id] || '', m.s || '', LABEL[m.s] || '', m.t || '', m.r || ''];
  });
  const all = keep.concat(add).sort((a, b) => a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : 0);
  rewrite('days', all);
  return {count: add.length};
}

function readAliases() {
  const map = {};
  rows('alias').forEach(r => { if (r[0]) map[r[0]] = r[1]; });
  return map;
}

function writeAliases(map) {
  rewrite('alias', Object.keys(map).map(k => [k, String(map[k])]));
  return {};
}
