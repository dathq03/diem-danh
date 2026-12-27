// Logic thuần cho app điểm danh — không đụng tới DOM.

export const STATUS = {
  P: {sym: '✔', label: 'Có mặt'},
  L: {sym: 'h', label: 'Trễ / Sớm'},
  E: {sym: '!', label: 'Nghỉ có phép'},
  U: {sym: '✖', label: 'Nghỉ không duyệt'},
  OFF: {sym: 'OFF', label: 'Nghỉ tua'},
  OT: {sym: 'C*', label: 'OT'},
  Q: {sym: '?', label: 'Chưa xác nhận'},
};
export const ABSENT = ['OFF', 'E', 'U', 'Q'];

const strip = s => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/đ/g, 'd').replace(/Đ/g, 'D');
export const norm = s => strip(String(s)).toLowerCase().replace(/\s+/g, ' ').trim();

const STOP = new Set(['sep', 'anh', 'chi', 'em', 'co', 'chu', 'bac']);

// Các từ của tên: bỏ hậu tố viết hoa (JGS, GRSC, HR), bỏ "Sếp", bỏ ký tự lạ.
export function tokens(s, keepMarks = true) {
  return String(s).normalize('NFC').split(/[^\p{L}]+/u)
    .filter(w => w && !(w.length >= 2 && w === w.toUpperCase() && /^[A-Z]+$/.test(strip(w))))
    .map(w => w.toLowerCase())
    .filter(w => !STOP.has(norm(w)))
    .map(w => keepMarks ? w : norm(w));
}
export const aliasKey = s => tokens(s, false).sort().join(' ');

export const activeOn = (st, iso) => (!st.start || st.start <= iso) && (!st.left || iso <= st.left);

function contains(big, small) {
  const pool = [...big];
  for (const w of small) {
    const i = pool.indexOf(w);
    if (i < 0) return false;
    pool.splice(i, 1);
  }
  return true;
}

function candidates(zt, staff, keep) {
  return staff.filter(s => contains(tokens(s.name, keep), zt))
    .map(s => ({s, exact: tokens(s.name, keep).length === zt.length}));
}

export function matchName(zalo, staff, aliases = {}, iso) {
  const key = aliasKey(zalo);
  if (!key) return {kind: 'none'};
  const a = aliases[key];
  if (a === 'ignore') return {kind: 'ignored'};
  if (a) {
    const s = staff.find(x => x.id === a);
    if (s) return {kind: activeOn(s, iso) ? 'alias' : 'left', staff: s};
  }
  for (const keep of [true, false]) {
    const zt = tokens(zalo, keep);
    const c = candidates(zt, staff, keep);
    if (!c.length) continue;
    const act = c.filter(x => activeOn(x.s, iso));
    const ex = act.filter(x => x.exact);
    if (ex.length === 1) return {kind: 'exact', staff: ex[0].s};
    if (!ex.length && c.some(x => x.exact)) return {kind: 'left', staff: c.find(x => x.exact).s};
    if (act.length === 1) return {kind: 'partial', staff: act[0].s};
    if (act.length > 1) return {kind: 'ambiguous', candidates: act.map(x => x.s)};
    return {kind: 'left', staff: c[0].s};
  }
  return {kind: 'none'};
}

// Người trong ảnh "Chưa bình chọn" -> Q (trừ khi đã có trạng thái khác P); còn lại -> P.
export function applyNotVoted(marks, activeIds, notVotedIds) {
  const nv = new Set(notVotedIds), out = {...marks};
  for (const id of activeIds) {
    const m = out[id];
    if (nv.has(id)) { if (!m || m.s === 'P') out[id] = {s: 'Q'}; }
    else if (!m) out[id] = {s: 'P'};
  }
  return out;
}

export function fillPresent(marks, activeIds) {
  const out = {...marks};
  for (const id of activeIds) if (!out[id]) out[id] = {s: 'P'};
  return out;
}

const blank = v => !v || !String(v).trim();
export function validate(marks) {
  const out = [];
  for (const [id, m] of Object.entries(marks)) {
    if (m.s === 'Q') out.push({id, why: 'pending'});
    else if (m.s === 'L' && blank(m.t)) out.push({id, why: 'time'});
    else if (['L', 'E', 'U'].includes(m.s) && blank(m.r)) out.push({id, why: 'reason'});
  }
  return out;
}

export function groupKey(pos) {
  let g = String(pos || 'Khác').split(' - ')[0].trim().replace(/^NV\s+/i, '');
  return g.charAt(0).toUpperCase() + g.slice(1);
}

export function groupAlerts(staff, marks, iso, ratio = 0.4) {
  const g = {};
  for (const s of staff) {
    if (!activeOn(s, iso)) continue;
    const k = groupKey(s.pos);
    if (!g[k]) g[k] = {group: k, absent: 0, total: 0};
    g[k].total++;
    if (ABSENT.includes(marks[s.id]?.s)) g[k].absent++;
  }
  return Object.values(g).filter(x => x.total >= 2 && x.absent / x.total >= ratio);
}

const isoFromVN = d => {
  const m = /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/.exec(d.trim());
  return m ? `${m[3]}-${m[2].padStart(2, '0')}-${m[1].padStart(2, '0')}` : '';
};

export function parsePaste(text, leftOn) {
  const out = [];
  for (const line of String(text).split(/\r?\n/)) {
    let c = line.split('\t').map(x => x.trim());
    if (c.length >= 6 && /^\d{1,3}$/.test(c[0]) && /^\d{5,7}$/.test(c[2])) c = c.slice(1);
    if (c.length < 5 || !/^\d{5,7}$/.test(c[1]) || !c[2]) continue;
    const start = isoFromVN(c[3]);
    if (!start) continue;
    const row = {msnv: c[0], id: c[1], name: c[2], start, pos: c[4], note: c[5] || ''};
    if (leftOn && /^(OUT|NV)$/i.test(row.note)) row.left = leftOn;
    out.push(row);
  }
  return out;
}

export function dayCounts(marks) {
  const c = {present: 0, P: 0, L: 0, OT: 0, OFF: 0, E: 0, U: 0, Q: 0};
  for (const m of Object.values(marks)) {
    if (m.s in c) c[m.s]++;
    if (['P', 'L', 'OT'].includes(m.s)) c.present++;
  }
  return c;
}

// Ngày dạng YYYY-MM-DD theo giờ địa phương.
export const isoOf = d => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
export const dateOf = iso => { const [y, m, d] = iso.split('-').map(Number); return new Date(y, m - 1, d); };
export const addDays = (iso, n) => { const d = dateOf(iso); d.setDate(d.getDate() + n); return isoOf(d); };
export const weekday = iso => ['CN', 'T2', 'T3', 'T4', 'T5', 'T6', 'T7'][dateOf(iso).getDay()];
export const vnDate = iso => iso ? iso.split('-').reverse().join('/') : '';

// Kỳ công: tháng M gồm ngày 21 tháng trước → ngày 20 tháng M.
export function periodOf(iso) {
  const [y0, m0, d] = iso.split('-').map(Number);
  let y = y0, m = d >= 21 ? m0 + 1 : m0;
  if (m === 13) { m = 1; y++; }
  const pm = m === 1 ? 12 : m - 1, py = m === 1 ? y - 1 : y;
  const p2 = n => String(n).padStart(2, '0');
  return {y, m, start: `${py}-${p2(pm)}-21`, end: `${y}-${p2(m)}-20`};
}

// ---------- Gợi ý lý do từ dữ liệu đã nhập ----------
/** Gom lý do từ các ngày đã tải: days = {iso: {id: {s, r}}} → [{r, n, ids: {id: n}}]. */
export function collectReasons(days) {
  const map = {};
  for (const iso of Object.keys(days || {})) {
    const marks = days[iso] || {};
    for (const id of Object.keys(marks)) {
      const r = String((marks[id] && marks[id].r) || '').trim();
      if (!r) continue;
      const k = norm(r);
      const e = map[k] || (map[k] = {r, n: 0, ids: {}});
      e.n++; e.ids[id] = (e.ids[id] || 0) + 1;
    }
  }
  return Object.values(map);
}
/** Gộp nhiều danh sách lý do (cùng dạng collectReasons), lấy số lớn hơn khi trùng để không đếm hai lần. */
export function mergeReasons(...lists) {
  const map = {};
  for (const list of lists) for (const x of list || []) {
    if (!x || !String(x.r || '').trim()) continue;
    const k = norm(x.r);
    const e = map[k];
    if (!e) { map[k] = {r: x.r, n: x.n || 0, ids: {...(x.ids || {})}}; continue; }
    e.n = Math.max(e.n, x.n || 0);
    for (const id of Object.keys(x.ids || {})) e.ids[id] = Math.max(e.ids[id] || 0, x.ids[id]);
  }
  return Object.values(map);
}
/** Danh sách gợi ý: lý do của chính người đó trước, rồi lý do hay dùng, rồi mẫu có sẵn; lọc theo chữ đang gõ. */
export function suggestReasons(hist, id, typed, quick = [], limit = 8) {
  const q = norm(typed || '');
  const seen = new Set(), out = [];
  const add = r => { const k = norm(r); if (!k || seen.has(k) || out.length >= limit) return; if (q && (!k.includes(q) || k === q)) return; seen.add(k); out.push(r); };
  const list = (hist || []).filter(x => x && x.r);
  list.filter(x => x.ids && x.ids[id]).sort((a, b) => b.ids[id] - a.ids[id] || b.n - a.n).forEach(x => add(x.r));
  list.slice().sort((a, b) => b.n - a.n).forEach(x => add(x.r));
  quick.forEach(add);
  return out;
}
