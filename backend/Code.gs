/**
 * НГУ · Премії — бекенд (Google Apps Script) для сайту на GitHub Pages.
 *
 *  - Уся звітність живе в цій Google Таблиці. Сайт шле сюди запити (JSON API) і дописує рядки в «Поточний тиждень».
 *  - Подавати можна і вручну в таблиці: бали рахує сама таблиця за аркушем «Матриця».
 *  - Адмін-панель на сайті (пароль) — затвердження подач, редагування матриці, особового складу, налаштувань, архівація.
 *  - Щонеділі ~23:00 (Київ) тиждень копіюється в аркуш «Тиждень ДД.ММ–ДД.ММ.РРРР», бали фіксуються, аркуш захищається.
 */

const S = {
  WEEK: 'Поточний тиждень',
  MATRIX: 'Матриця',
  ROSTER: 'Особовий склад',
  SETTINGS: 'Налаштування',
  ARCHIVE: 'Архів',
};

const TZ = 'Europe/Kyiv';

const HEAD = ['Час подачі', 'Нік (Ім\'я Прізвище)', 'Static ID', 'Звання', 'Підрозділ', 'Завдання',
  'Кількість', 'Бали', 'Сума, $', 'Доказ (посилання)', 'Джерело', 'Статус', 'Перевірив', 'Коментар'];
// Колонки (1-based): A1 Час, B2 Нік, C3 Static, D4 Звання, E5 Підрозділ, F6 Завдання, G7 К-сть,
// H8 Бали (формула), I9 Сума (формула), J10 Доказ, K11 Джерело, L12 Статус, M13 Перевірив, N14 Коментар
const COL = { TIME: 1, NICK: 2, STATIC: 3, RANK: 4, UNIT: 5, TASK: 6, QTY: 7, PTS: 8, SUM: 9, PROOF: 10, SRC: 11, STATUS: 12, CHECKER: 13, NOTE: 14 };

const STATUSES = ['На перевірці', 'Схвалено', 'Відхилено'];

// Ст. 16 Статуту НГУ — 15 звань
const RANKS = ['Рядовий', 'Старший солдат', 'Молодший сержант', 'Сержант', 'Старший сержант', 'Штаб-сержант',
  'Майстер-сержант', 'Молодший лейтенант', 'Лейтенант', 'Старший лейтенант', 'Капітан', 'Майор',
  'Підполковник', 'Полковник', 'Генерал'];

// Ст. 8 Статуту НГУ — склад
const UNITS = ['Командування', 'Штаб', 'НЦП', 'ВСП', 'ССО «Nord division»', 'ЗЛП', 'ОАЗ'];

// ТЕСТОВА матриця. Код, Категорія, Завдання, Бали за одиницю, Ліміт на тиждень, Хто може, Що додати як доказ
const DEFAULT_MATRIX = [
  ['С01', 'Служба', 'Вартова служба на КПП Форт-Занкудо (1 год)', 1, 14, 'Всі', 'Скрін на посту на початку і в кінці'],
  ['С02', 'Служба', 'Патрулювання території Форт-Занкудо / штату (1 год)', 1, 10, 'Всі', 'Скріни маршруту з часом'],
  ['С03', 'Служба', 'Присутність на вечірньому шикуванні о 21:00', 1, 7, 'Всі', 'Скрін строю з часом'],
  ['С04', 'Служба', 'Прибуття за сигналом збору або тривоги', 2, 5, 'Всі', 'Скрін повідомлення + прибуття'],
  ['С05', 'Служба', 'Нічне чергування 22:00–06:00 (1 год)', 1, 6, 'Всі', 'Скріни з часом'],
  ['О01', 'Операції', 'Затримання та передача особи НПУ (ст. 38)', 3, 10, 'Всі', 'Запис боді-камери / протокол'],
  ['О02', 'Операції', 'Участь у спільній операції з НПУ / СБУ', 3, 6, 'Всі', 'Скрін + наказ / доповідь'],
  ['О03', 'Операції', 'Спецоперація або антитерор (ССО)', 5, 5, 'ССО «Nord division»', 'Відео або доповідь командира'],
  ['О04', 'Операції', 'Звільнення заручників', 6, 3, 'ССО «Nord division»', 'Відео або доповідь командира'],
  ['О05', 'Операції', 'Супровід важливої особи або колони', 3, 6, 'ССО «Nord division»,ЗЛП', 'Скріни маршруту'],
  ['Л01', 'Логістика', 'Рейс постачання державній структурі', 2, 10, 'ЗЛП', 'Скрін накладної / складу'],
  ['Л02', 'Логістика', 'Обслуговування службового транспорту (5 од.)', 1, 6, 'ЗЛП', 'Скріни техніки'],
  ['А01', 'Авіація', 'Виліт: повітряна розвідка або патруль', 2, 8, 'ОАЗ', 'Скрін у повітрі з часом'],
  ['А02', 'Авіація', 'Транспортування особового складу або вантажу', 1, 10, 'ОАЗ', 'Скрін посадки'],
  ['Н01', 'Навчання', 'Проведення лекції / тренування', 3, 5, 'НЦП,Командування,Штаб', 'Скрін аудиторії + тема'],
  ['Н02', 'Навчання', 'Прийняття заліку КМБ або присяги', 2, 8, 'НЦП', 'Скрін + нік курсанта'],
  ['Н03', 'Навчання', 'Відвідування тренування / нормативу', 1, 5, 'Всі', 'Скрін'],
  ['П01', 'Правопорядок', 'Внутрішня перевірка ВСП (закрита)', 4, 4, 'ВСП', 'Номер справи / рапорт'],
  ['П02', 'Правопорядок', 'Розшук СЗЧ — особу знайдено', 3, 4, 'ВСП', 'Скрін + нік'],
  ['Ш01', 'Штаб', 'Ведення кадрового обліку / особових справ (день)', 2, 7, 'Штаб,Командування', 'Скрін журналу'],
];

// ID Google Таблиці (з її адреси: docs.google.com/spreadsheets/d/<ID>/edit)
const SHEET_ID = '1lAO0A5ADFEqcGiqTjbtkJZBHw4g8rbVf-bN2B8OJkXg';
let SS_;
function ss_() { return SS_ || (SS_ = SpreadsheetApp.openById(SHEET_ID)); }
function sh_(name) {
  const s = ss_().getSheetByName(name);
  if (!s) throw new Error('Немає аркуша «' + name + '». Запустіть setup() у редакторі скриптів.');
  return s;
}

function settings_() {
  const v = sh_(S.SETTINGS).getRange('B2:B6').getValues().map(r => r[0]);
  return {
    price: Number(v[0]) || 500,
    fund: Number(v[1]) || 0,
    deadlineHour: v[2] === '' ? 21 : Number(v[2]),
    open: String(v[3]).trim().toUpperCase() !== 'НІ',
    weekLabel: String(v[4] || weekLabel_(new Date())),
  };
}

function matrix_() {
  const s = sh_(S.MATRIX);
  const n = s.getLastRow() - 1;
  if (n < 1) return [];
  return s.getRange(2, 1, n, 8).getValues()
    .filter(r => r[0] !== '' && r[7] !== false)
    .map(r => ({
      code: String(r[0]).trim(), cat: String(r[1]), name: String(r[2]),
      points: Number(r[3]) || 0, limit: Number(r[4]) || 0,
      who: String(r[5] || 'Всі').split(',').map(x => x.trim()).filter(String),
      proof: String(r[6] || ''),
      label: String(r[0]).trim() + ' · ' + String(r[2]),
    }));
}

/** Дані поточного тижня: [{row, time, nick, static, rank, unit, code, task, qty, pts, sum, proof, src, status, checker, note}] */
function weekRows_(name) {
  const s = sh_(name || S.WEEK);
  const last = s.getLastRow();
  if (last < 2) return [];
  const vals = s.getRange(2, 1, last - 1, 14).getValues();
  const out = [];
  vals.forEach((r, i) => {
    if (r[COL.TASK - 1] === '' && r[COL.NICK - 1] === '' && r[COL.STATIC - 1] === '') return;
    const task = String(r[COL.TASK - 1]);
    out.push({
      row: i + 2,
      time: r[0] instanceof Date ? Utilities.formatDate(r[0], TZ, 'dd.MM HH:mm') : String(r[0]),
      ts: r[0] instanceof Date ? r[0].getTime() : 0,
      nick: String(r[1]), static: String(r[2]).trim(), rank: String(r[3]), unit: String(r[4]),
      code: task.split(' · ')[0].trim(), task: task, qty: Number(r[6]) || 0,
      pts: Number(r[7]) || 0, sum: Number(r[8]) || 0, proof: String(r[9]), src: String(r[10]),
      status: String(r[11] || 'На перевірці'), checker: String(r[12]), note: String(r[13]),
    });
  });
  return out;
}

function lastDataRow_(s) {
  const last = s.getLastRow();
  if (last < 2) return 1;
  const vals = s.getRange(2, 1, last - 1, 7).getValues();
  for (let i = vals.length - 1; i >= 0; i--) {
    if (vals[i].some(v => v !== '')) return i + 2;
  }
  return 1;
}

function roster_(staticId) {
  const s = ss_().getSheetByName(S.ROSTER);
  if (!s || s.getLastRow() < 2) return null;
  const rows = s.getRange(2, 1, s.getLastRow() - 1, 6).getValues();
  const r = rows.find(x => String(x[0]).trim() === String(staticId).trim());
  if (!r) return null;
  return { static: String(r[0]).trim(), nick: String(r[1]), rank: String(r[2]), unit: String(r[3]),
    reprimandUntil: r[4] instanceof Date ? r[4] : null };
}

/** Боєць автоматично з'являється в «Особовому складі» після першої подачі; нік/звання/підрозділ оновлюються */
function upsertRoster_(sid, nick, rank, unit) {
  const s = ss_().getSheetByName(S.ROSTER);
  if (!s) return;
  const n = s.getLastRow() - 1;
  const ids = n > 0 ? s.getRange(2, 1, n, 1).getValues().map(r => String(r[0]).trim()) : [];
  const i = ids.indexOf(sid);
  if (i >= 0) { s.getRange(i + 2, 2, 1, 3).setValues([[nick, rank, unit]]); return; }
  let row = ids.indexOf('') >= 0 ? ids.indexOf('') + 2 : n + 2;
  if (row < 2) row = 2;
  if (s.getMaxRows() < row) s.insertRowsAfter(s.getMaxRows(), 20);
  s.getRange(row, 1, 1, 4).setValues([[sid, nick, rank, unit]]);
}

function isClosed_(st) {
  if (!st.open) return 'Подачу через сайт тимчасово закрито керівництвом.';
  const now = new Date();
  const day = Number(Utilities.formatDate(now, TZ, 'u')); // 1 = пн … 7 = нд
  const hour = Number(Utilities.formatDate(now, TZ, 'H'));
  if (day === 7 && hour >= st.deadlineHour) {
    return 'Подача на цей тиждень закрита (неділя після ' + st.deadlineHour + ':00). Новий тиждень відкриється опівночі.';
  }
  return '';
}

/* Кеш конфігу на 60 с: сайт відкривається миттєво; будь-яка зміна кеш скидає */
function dropCache_() { try { CacheService.getScriptCache().remove('cfg'); } catch (e) {} }
function getConfigCached_() {
  const c = CacheService.getScriptCache();
  const hit = c.get('cfg');
  if (hit) return JSON.parse(hit);
  const cfg = getConfig();
  try { c.put('cfg', JSON.stringify(cfg), 60); } catch (e) {}
  return cfg;
}

/** Сайт: конфіг + підсумок тижня */
function getConfig() {
  const st = settings_();
  return {
    mode: 'live',
    matrix: matrix_(),
    ranks: RANKS, units: UNITS, statuses: STATUSES,
    price: st.price, fund: st.fund, deadlineHour: st.deadlineHour,
    closed: isClosed_(st), weekLabel: st.weekLabel,
    sheetUrl: ss_().getUrl(),
    week: weekSummary_(),
  };
}

function weekSummary_(rows) {
  rows = rows || weekRows_();
  const people = {};
  let approvedPts = 0, approvedSum = 0, pending = 0, rejected = 0;
  rows.forEach(r => {
    const key = r.static || r.nick;
    const p = people[key] || (people[key] = { nick: r.nick, static: r.static, unit: r.unit, approved: 0, pending: 0, sum: 0 });
    if (r.status === 'Схвалено') { p.approved += r.pts; p.sum += r.sum; approvedPts += r.pts; approvedSum += r.sum; }
    else if (r.status === 'Відхилено') { rejected++; }
    else { p.pending += r.pts; pending++; }
  });
  const list = Object.keys(people).map(k => people[k]).sort((a, b) => b.approved - a.approved || b.pending - a.pending);
  return { total: rows.length, pending, rejected, approvedPts, approvedSum, people: list };
}

/** Сайт: знайти бійця за Static ID — профіль з «Особового складу» + його подачі за тиждень */
function lookup(staticId) {
  staticId = String(staticId || '').trim();
  if (!staticId) return { person: null, rows: [] };
  const p = roster_(staticId);
  const rows = weekRows_().filter(r => r.static === staticId);
  let reprimand = '';
  if (p && p.reprimandUntil && p.reprimandUntil >= new Date()) {
    reprimand = Utilities.formatDate(p.reprimandUntil, TZ, 'dd.MM.yyyy');
  }
  return { person: p ? { nick: p.nick, rank: p.rank, unit: p.unit } : null, reprimand, rows };
}

/**
 * Сайт: подача. payload = {nick, static, rank, unit, items:[{code, qty, proof}], note}
 */
function submit(payload) {
  const lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try {
    const st = settings_();
    const closed = isClosed_(st);
    if (closed) throw new Error(closed);

    const nick = String(payload.nick || '').trim();
    const sid = String(payload.static || '').trim();
    const rank = String(payload.rank || '').trim();
    const unit = String(payload.unit || '').trim();
    if (nick.length < 3) throw new Error('Вкажіть нік (Ім\'я Прізвище).');
    if (!/^\d{1,7}$/.test(sid)) throw new Error('Static ID — лише цифри.');
    if (RANKS.indexOf(rank) < 0) throw new Error('Оберіть звання.');
    if (UNITS.indexOf(unit) < 0) throw new Error('Оберіть підрозділ.');
    const items = (payload.items || []).filter(i => Number(i.qty) > 0);
    if (!items.length) throw new Error('Додайте хоча б одне завдання.');

    // Ст. 54.3, 58.2 Статуту: активна догана блокує преміювання
    const p = roster_(sid);
    if (p && p.reprimandUntil && p.reprimandUntil >= new Date()) {
      throw new Error('Активна догана до ' + Utilities.formatDate(p.reprimandUntil, TZ, 'dd.MM.yyyy') +
        ' — преміювання заблоковано (ст. 54.3, 58.2 Статуту НГУ).');
    }

    const m = {};
    matrix_().forEach(x => { m[x.code] = x; });
    const already = {};
    const cur = weekRows_();
    cur.forEach(r => {
      if (r.static === sid && r.status !== 'Відхилено') already[r.code] = (already[r.code] || 0) + r.qty;
    });

    const now = new Date();
    const out = [], extra = [];
    let pts = 0;
    items.forEach(i => {
      const t = m[String(i.code)];
      if (!t) throw new Error('Невідоме завдання: ' + i.code);
      if (t.who.indexOf('Всі') < 0 && t.who.indexOf(unit) < 0) {
        throw new Error('«' + t.name + '» може подавати лише: ' + t.who.join(', ') + '.');
      }
      const qty = Math.floor(Number(i.qty));
      const used = already[t.code] || 0;
      if (t.limit && used + qty > t.limit) {
        throw new Error('«' + t.name + '»: ліміт ' + t.limit + ' на тиждень, уже подано ' + used + '.');
      }
      const proof = String(i.proof || '').trim();
      if (!proof) throw new Error('Додайте доказ для «' + t.name + '».');
      out.push([now, nick, sid, rank, unit, t.label, qty]);
      extra.push([proof, 'Сайт', 'На перевірці', '', String(payload.note || '').slice(0, 300)]);
      pts += t.points * qty;
    });

    const s = sh_(S.WEEK);
    const r0 = lastDataRow_(s) + 1;
    if (s.getMaxRows() < r0 + out.length) s.insertRowsAfter(s.getMaxRows(), out.length + 50);
    s.getRange(r0, 1, out.length, 7).setValues(out);
    s.getRange(r0, COL.PROOF, extra.length, 5).setValues(extra);
    upsertRoster_(sid, nick, rank, unit);
    SpreadsheetApp.flush();
    dropCache_();
    return { ok: true, rows: [r0, r0 + out.length - 1], points: pts, sum: pts * st.price };
  } finally {
    lock.releaseLock();
  }
}

/* ===================== JSON API для сайту ===================== */
// Сайт шле POST з тілом {"a":"дія", ...} (Content-Type: text/plain, щоб не було CORS-preflight).

function doGet(e) {
  return json_({ ok: true, name: 'НГУ · Премії API', hint: 'POST {"a":"config"}' });
}

function doPost(e) {
  let req = {};
  try { req = JSON.parse(e.postData && e.postData.contents || '{}'); } catch (err) { return json_({ ok: false, error: 'Поганий запит' }); }
  try {
    const a = String(req.a || '');
    const pub = { config: getConfigCached_, lookup: r => lookup(r.static), submit: r => submit(r.data || {}), login: r => login_(r.password) };
    if (pub[a]) return json_({ ok: true, data: pub[a](req) });
    const adm = {
      adminData: adminData_, setStatus: setStatus_, saveMatrix: saveMatrix_, saveSettings: saveSettings_,
      archive: () => { weeklyArchive(); return adminData_(); }, row: r => rowDetail_(r), archiveRows: r => ({ name: r.name, rows: weekRows_(archiveSheet_(r.name).getName()) }),
      setPassword: setPassword_, saveRoster: saveRoster_, setNote: setNote_, logout: r => { CacheService.getScriptCache().remove('t_' + r.token); return true; },
    };
    if (!adm[a]) throw new Error('Невідома дія');
    checkToken_(req.token);
    const out = adm[a](req);
    if (a !== 'adminData' && a !== 'archiveRows' && a !== 'row') dropCache_();
    return json_({ ok: true, data: out });
  } catch (err) {
    return json_({ ok: false, error: String(err && err.message || err) });
  }
}

function json_(o) {
  return ContentService.createTextOutput(JSON.stringify(o)).setMimeType(ContentService.MimeType.JSON);
}

/* ---------- адмін: вхід ---------- */
function login_(password) {
  const cache = CacheService.getScriptCache();
  const fails = Number(cache.get('fails') || 0);
  if (fails >= 10) throw new Error('Забагато спроб. Зачекайте 10 хвилин.');
  const real = PropertiesService.getScriptProperties().getProperty('ADMIN_PASSWORD');
  if (!real || String(password) !== real) {
    cache.put('fails', String(fails + 1), 600);
    throw new Error('Невірний пароль');
  }
  const token = Utilities.getUuid() + Utilities.getUuid();
  cache.put('t_' + token, '1', 21600); // 6 годин
  return { token };
}
function checkToken_(token) {
  if (!token || !CacheService.getScriptCache().get('t_' + token)) throw new Error('Сесія адміна завершилась, увійдіть знову');
}
function setPassword_(r) {
  const p = String(r.password || '');
  if (p.length < 6) throw new Error('Пароль: мінімум 6 символів');
  PropertiesService.getScriptProperties().setProperty('ADMIN_PASSWORD', p);
  return true;
}

/* ---------- адмін: дані ---------- */
function adminData_() {
  const st = settings_();
  const s = sh_(S.MATRIX);
  const n = Math.max(0, s.getLastRow() - 1);
  const matrix = n ? s.getRange(2, 1, n, 8).getValues().filter(r => r[0] !== '').map(r => ({
    code: String(r[0]), cat: String(r[1]), name: String(r[2]), points: Number(r[3]) || 0, limit: Number(r[4]) || 0,
    who: String(r[5] || 'Всі'), proof: String(r[6] || ''), active: r[7] !== false,
  })) : [];
  const ar = sh_(S.ARCHIVE);
  const an = Math.max(0, ar.getLastRow() - 1);
  const archives = an ? ar.getRange(2, 1, an, 7).getValues().filter(r => r[0] !== '').map(r => ({
    name: String(r[0]), total: Number(r[1]) || 0, pending: Number(r[2]) || 0, points: Number(r[3]) || 0, sum: Number(r[4]) || 0,
    at: r[6] instanceof Date ? Utilities.formatDate(r[6], TZ, 'dd.MM.yyyy HH:mm') : String(r[6]),
  })).reverse() : [];
  const ro = ss_().getSheetByName(S.ROSTER);
  const rn = ro ? Math.max(0, ro.getLastRow() - 1) : 0;
  const roster = rn ? ro.getRange(2, 1, rn, 6).getValues().filter(r => r[0] !== '').map(r => ({
    static: String(r[0]), nick: String(r[1]), rank: String(r[2]), unit: String(r[3]),
    reprimand: r[4] instanceof Date ? Utilities.formatDate(r[4], TZ, 'yyyy-MM-dd') : '', note: String(r[5] || ''),
  })) : [];
  const rows = weekRows_(S.WEEK);
  return {
    rows, matrix, archives, roster,
    settings: { price: st.price, fund: st.fund, deadlineHour: st.deadlineHour, open: st.open, weekLabel: st.weekLabel },
    sheetUrl: ss_().getUrl(), week: weekSummary_(rows),
  };
}

function archiveSheet_(name) {
  const s = ss_().getSheetByName(String(name || ''));
  if (!s || String(name).indexOf('Тиждень ') !== 0) throw new Error('Архів не знайдено');
  return s;
}

/** r = {sheet?: назва архіву, items:[{row, status, note}], checker} */
function setStatus_(r) {
  const s = r.sheet ? archiveSheet_(r.sheet) : sh_(S.WEEK);
  const last = lastDataRow_(s);
  const checker = String(r.checker || 'Адмін').slice(0, 60);
  (r.items || []).forEach(it => {
    const row = Number(it.row);
    if (!(row >= 2 && row <= last)) throw new Error('Рядок ' + row + ' не існує');
    if (STATUSES.indexOf(it.status) < 0) throw new Error('Невірний статус');
    s.getRange(row, COL.STATUS, 1, 2).setValues([[it.status, it.status === 'На перевірці' ? '' : checker]]);
    if (it.note !== undefined) s.getRange(row, COL.NOTE).setValue(String(it.note).slice(0, 300));
  });
  SpreadsheetApp.flush();
  return { ok: true, checker };
}

/** Коментар до звіту: r = {sheet?, rows:[...], note} — пишеться в усі рядки цього звіту, статус не змінюється */
function setNote_(r) {
  const s = r.sheet ? archiveSheet_(r.sheet) : sh_(S.WEEK);
  const last = lastDataRow_(s);
  const note = String(r.note || '').slice(0, 300);
  (r.rows || []).forEach(x => {
    const row = Number(x);
    if (!(row >= 2 && row <= last)) throw new Error('Рядок ' + row + ' не існує');
    s.getRange(row, COL.NOTE).setValue(note);
  });
  return { ok: true };
}

/** Один рядок (свіжі дані для перегляду звіту) */
function rowDetail_(r) {
  const name = r.sheet ? archiveSheet_(r.sheet).getName() : S.WEEK;
  return weekRows_(name).find(x => x.row === Number(r.row)) || null;
}

function saveMatrix_(r) {
  const list = (r.matrix || []).map(m => [
    String(m.code || '').trim(), String(m.cat || '').trim(), String(m.name || '').trim(),
    Number(m.points) || 0, Math.max(0, Math.floor(Number(m.limit) || 0)), String(m.who || 'Всі').trim() || 'Всі',
    String(m.proof || '').trim(), m.active !== false,
  ]).filter(m => m[0] && m[2]);
  const codes = {};
  list.forEach(m => {
    if (!/^\S+$/.test(m[0])) throw new Error('Код «' + m[0] + '» не може містити пробілів');
    if (codes[m[0]]) throw new Error('Код «' + m[0] + '» повторюється');
    codes[m[0]] = 1;
    m[5].split(',').map(x => x.trim()).forEach(u => { if (u !== 'Всі' && UNITS.indexOf(u) < 0) throw new Error('Невідомий підрозділ «' + u + '» у ' + m[0]); });
  });
  const s = sh_(S.MATRIX);
  const max = s.getMaxRows();
  if (max > 1) { const old = s.getRange(2, 1, max - 1, 8); old.clearDataValidations(); old.clearContent(); }
  if (list.length) {
    if (s.getMaxRows() < list.length + 1) s.insertRowsAfter(s.getMaxRows(), list.length + 10);
    s.getRange(2, 1, list.length, 8).setValues(list);
    s.getRange(2, 8, list.length, 1).insertCheckboxes();
    s.getRange(2, 8, list.length, 1).setValues(list.map(m => [m[7]]));
  }
  return { ok: true };
}

function saveSettings_(r) {
  const x = r.settings || {};
  const price = Number(x.price), fund = Number(x.fund), h = Number(x.deadlineHour);
  if (!(price > 0)) throw new Error('Ціна бала має бути більше 0');
  if (!(fund >= 0)) throw new Error('Невірний ліміт фонду');
  if (!(h >= 0 && h <= 24)) throw new Error('Година дедлайну 0–24');
  sh_(S.SETTINGS).getRange('B2:B5').setValues([[price], [fund], [h], [x.open === false ? 'НІ' : 'ТАК']]);
  return { ok: true };
}

function saveRoster_(r) {
  const list = (r.roster || []).map(p => [
    String(p.static || '').trim(), String(p.nick || '').trim(), String(p.rank || ''), String(p.unit || ''),
    p.reprimand ? new Date(String(p.reprimand) + 'T23:59:00') : '', String(p.note || '').slice(0, 200),
  ]).filter(p => p[0]);
  const s = sh_(S.ROSTER);
  const max = s.getMaxRows();
  if (max > 1) s.getRange(2, 1, max - 1, 6).clearContent();
  if (list.length) {
    if (s.getMaxRows() < list.length + 1) s.insertRowsAfter(s.getMaxRows(), list.length + 10);
    s.getRange(2, 1, list.length, 6).setValues(list);
  }
  return { ok: true };
}

/* ===================== ТАБЛИЦЯ: ручне заповнення ===================== */

/**
 * Тригер редагування: людина заповнює рядок вручну — ставимо дату й час подачі, «Вручну», «На перевірці»,
 * кількість 1 (якщо не вказана). Бали й суму рахують формули в H2/I2 за аркушем «Матриця».
 */
function onSheetEdit(e) {
  try {
    const s = e.range.getSheet();
    const name = s.getName();
    if (name === S.MATRIX || name === S.SETTINGS || name === S.ROSTER) { dropCache_(); return; }
    if (name !== S.WEEK) return;
    const r = e.range.getRow(), c = e.range.getColumn(), c2 = e.range.getLastColumn();
    const nr = e.range.getNumRows();
    if (r + nr - 1 < 2) return;
    dropCache_();
    if (c2 < COL.NICK || c > COL.QTY) return;
    const r0 = Math.max(2, r), n = r + nr - r0;
    const vals = s.getRange(r0, 1, n, 14).getValues();
    const now = new Date();
    vals.forEach((v, i) => {
      const filled = v.slice(COL.NICK - 1, COL.QTY).some(x => x !== '');
      if (!filled) return;
      const row = r0 + i;
      if (v[COL.TIME - 1] === '') s.getRange(row, COL.TIME).setValue(now);
      if (v[COL.SRC - 1] === '') s.getRange(row, COL.SRC).setValue('Вручну');
      if (v[COL.STATUS - 1] === '') s.getRange(row, COL.STATUS).setValue('На перевірці');
      if (v[COL.TASK - 1] !== '' && v[COL.QTY - 1] === '') s.getRange(row, COL.QTY).setValue(1);
    });
  } catch (err) { console.error(err); }
}

function onSheetOpen() {
  SpreadsheetApp.getUi().createMenu('НГУ · Премії')
    .addItem('Архівувати тиждень зараз', 'weeklyArchive')
    .addItem('Перевірити / відновити структуру (setup)', 'setup')
    .addItem('Скинути пароль адмінки', 'resetAdminPassword')
    .addToUi();
}

/* ===================== АРХІВ ЩОНЕДІЛІ ===================== */

function weekLabel_(d) {
  const day = Number(Utilities.formatDate(d, TZ, 'u'));
  const mon = new Date(d.getTime() - (day - 1) * 86400000);
  const sun = new Date(mon.getTime() + 6 * 86400000);
  return 'Тиждень ' + Utilities.formatDate(mon, TZ, 'dd.MM') + '–' + Utilities.formatDate(sun, TZ, 'dd.MM.yyyy');
}

function statusEditors_() {
  const prot = sh_(S.WEEK).getProtections(SpreadsheetApp.ProtectionType.RANGE)
    .find(p => p.getDescription().indexOf('Статус') === 0);
  return prot ? prot.getEditors() : [];
}

/** Запускається тригером щонеділі ~23:00 (Київ) або з меню */
function weeklyArchive() {
  const lock = LockService.getScriptLock();
  lock.waitLock(30000);
  try {
    const ss = ss_();
    const ws = sh_(S.WEEK);
    const st = settings_();
    let name = st.weekLabel;
    let k = 2;
    while (ss.getSheetByName(name)) name = st.weekLabel + ' (' + (k++) + ')';

    const last = lastDataRow_(ws);
    const copy = ws.copyTo(ss).setName(name);
    SpreadsheetApp.flush();

    // Фіксуємо бали/суми та ліміт фонду значеннями, щоб зміни матриці не переписали історію
    if (last >= 2) {
      const r = copy.getRange(2, COL.PTS, last - 1, 2);
      r.setValues(r.getValues());
      const below = copy.getMaxRows() - last;
      if (below > 0) copy.getRange(last + 1, COL.PTS, below, 2).clearContent();
    } else {
      copy.getRange(2, COL.PTS, copy.getMaxRows() - 1, 2).clearContent();
    }
    copy.getRange('Q7').setValue(st.fund);
    copy.getRange('Q2').setValue(name);
    copy.setTabColor('#6b7280');

    // Захист: архів змінює лише керівництво (може ще затверджувати статуси)
    copy.getProtections(SpreadsheetApp.ProtectionType.RANGE).forEach(p => p.remove());
    const prot = copy.protect().setDescription('Архів: ' + name);
    prot.removeEditors(prot.getEditors());
    const eds = statusEditors_();
    if (eds.length) prot.addEditors(eds);
    if (prot.canDomainEdit()) prot.setDomainEdit(false);

    ss.setActiveSheet(copy);
    ss.moveActiveSheet(ss.getNumSheets());

    // Рядок у «Архіві» (живі формули — якщо статус затвердять пізніше, підсумок оновиться)
    const ar = sh_(S.ARCHIVE);
    const q = "'" + name.replace(/'/g, "''") + "'!";
    ar.appendRow([name, '', '', '', '', '', new Date()]);
    const r = ar.getLastRow();
    ar.getRange(r, 2, 1, 5).setFormulas([[
      '=' + q + 'Q3', '=' + q + 'Q4', '=' + q + 'Q5', '=' + q + 'Q6',
      '=HYPERLINK("#gid=' + copy.getSheetId() + '","Відкрити")',
    ]]);

    // Очищаємо поточний тиждень (формули в H2/I2 і підсумок лишаються)
    const n = ws.getMaxRows() - 1;
    ws.getRange(2, 1, n, 7).clearContent();
    ws.getRange(2, COL.PROOF, n, 5).clearContent();
    const next = weekLabel_(new Date(Date.now() + 2 * 3600000)); // тригер ~23:00 нд → наступний тиждень
    sh_(S.SETTINGS).getRange('B6').setValue(next);
    ws.getRange('Q2').setValue(next);
    ss.setActiveSheet(ws);
    dropCache_();
  } finally {
    lock.releaseLock();
  }
}

/* ===================== SETUP ===================== */

/** Запустіть один раз з редактора. Безпечно запускати повторно — дані не стирає. */
function setup() {
  const ss = ss_();
  ss.setSpreadsheetTimeZone(TZ);
  ss.setSpreadsheetLocale('en_GB'); // формули нижче написані з комами; з укр./рос. локаллю вони не розпізнаються
  const get = name => ss.getSheetByName(name) || ss.insertSheet(name);

  // --- Налаштування
  const set = get(S.SETTINGS);
  if (set.getRange('A1').getValue() === '') {
    set.getRange('A1:C6').setValues([
      ['Параметр', 'Значення', 'Пояснення'],
      ['Ціна 1 бала, $', 500, '1 бал = 500 доларів'],
      ['Ліміт тижневого фонду, $', 1000000, 'Граничний фонд за Указом Прем\'єр-міністра (ст. 22.3 Закону про ДВВ). Тестове значення.'],
      ['Дедлайн у неділю (година)', 21, 'Після цієї години в неділю сайт не приймає подачі. Архів — щонеділі ~23:00.'],
      ['Подача через сайт відкрита', 'ТАК', 'ТАК / НІ'],
      ['Поточний тиждень', weekLabel_(new Date()), 'Заповнюється автоматично'],
    ]);
    set.getRange('A1:C1').setFontWeight('bold');
    set.setColumnWidth(1, 230); set.setColumnWidth(2, 160); set.setColumnWidth(3, 520);
  }

  // --- Матриця
  const mx = get(S.MATRIX);
  if (mx.getRange('A1').getValue() === '') {
    mx.getRange(1, 1, 1, 9).setValues([['Код', 'Категорія', 'Завдання', 'Бали за 1', 'Ліміт / тиждень', 'Хто може (через кому)', 'Доказ', 'Активне', 'Для списку (авто)']]);
    mx.getRange(2, 1, DEFAULT_MATRIX.length, 7).setValues(DEFAULT_MATRIX);
    mx.getRange(2, 8, DEFAULT_MATRIX.length, 1).insertCheckboxes().check();
    mx.getRange('A1:I1').setFontWeight('bold').setBackground('#1f3a2e').setFontColor('#ffffff');
    mx.setFrozenRows(1);
    mx.setColumnWidth(3, 380); mx.setColumnWidth(6, 200); mx.setColumnWidth(7, 260); mx.setColumnWidth(9, 300);
  }

  mx.getRange('I2').setFormula('=ARRAYFORMULA(IF(A2:A="","",A2:A&" · "&C2:C))');

  // --- Особовий склад
  const ro = get(S.ROSTER);
  if (ro.getRange('A1').getValue() === '') {
    ro.getRange('A1:F1').setValues([['Static ID', 'Нік', 'Звання', 'Підрозділ', 'Догана активна до', 'Примітка']])
      .setFontWeight('bold').setBackground('#1f3a2e').setFontColor('#ffffff');
    ro.setFrozenRows(1);
    ro.getRange('A:A').setNumberFormat('@');
    ro.getRange('E:E').setNumberFormat('dd.MM.yyyy');
    ro.getRange('C2:C').setDataValidation(SpreadsheetApp.newDataValidation().requireValueInList(RANKS, true).build());
    ro.getRange('D2:D').setDataValidation(SpreadsheetApp.newDataValidation().requireValueInList(UNITS, true).build());
  }
  // Премія за поточний тиждень (рахується з «Поточного тижня», після архівації сама обнуляється)
  const W = "'" + S.WEEK + "'!";
  ro.getRange('G1:H1').setValues([['Схвалено балів (тиждень)', 'До виплати за тиждень, $']])
    .setFontWeight('bold').setBackground('#1f3a2e').setFontColor('#ffffff');
  ro.getRange('G2').setFormula('=ARRAYFORMULA(IF(A2:A="","",SUMIFS(' + W + 'H2:H,' + W + 'C2:C,A2:A&"",' + W + 'L2:L,"Схвалено")))');
  ro.getRange('H2').setFormula('=ARRAYFORMULA(IF(A2:A="","",SUMIFS(' + W + 'I2:I,' + W + 'C2:C,A2:A&"",' + W + 'L2:L,"Схвалено")))');
  ro.getRange('H2:H').setNumberFormat('#,##0 "$"');
  ro.setColumnWidth(7, 190); ro.setColumnWidth(8, 200);

  // --- Поточний тиждень
  const ws = get(S.WEEK);
  ws.getRange(1, 1, 1, HEAD.length).setValues([HEAD])
    .setFontWeight('bold').setBackground('#1f3a2e').setFontColor('#ffffff').setWrap(true);
  ws.setFrozenRows(1);
  ws.getRange('C:C').setNumberFormat('@');
  ws.getRange('A2:A').setNumberFormat('dd.MM.yyyy HH:mm');
  ws.getRange('I2:I').setNumberFormat('#,##0 "$"');
  // Бали = «Бали за 1» з матриці × кількість. Завдання шукається за кодом («С01 · …» або просто «С01»),
  // а якщо коду немає — за назвою. Порожня кількість = 1.
  const M = "'" + S.MATRIX + "'!";
  ws.getRange('H2').setFormula(
    '=ARRAYFORMULA(IF(F2:F="","",IFERROR(VLOOKUP(TRIM(REGEXEXTRACT(F2:F&" ","^([^ ·]+)")),{' + M + 'A2:A,' + M + 'D2:D},2,FALSE),' +
    'IFERROR(VLOOKUP(TRIM(F2:F),{' + M + 'C2:C,' + M + 'D2:D},2,FALSE),0))*IF(G2:G="",1,G2:G)))');
  ws.getRange('I2').setFormula(
    "=ARRAYFORMULA(IF(H2:H=\"\",\"\",H2:H*'" + S.SETTINGS + "'!B2))");

  const dv = SpreadsheetApp.newDataValidation;
  ws.getRange('D2:D').setDataValidation(dv().requireValueInList(RANKS, true).build());
  ws.getRange('E2:E').setDataValidation(dv().requireValueInList(UNITS, true).build());
  ws.getRange('F2:F').setDataValidation(dv().requireValueInRange(mx.getRange('I2:I'), true)
    .setHelpText('Оберіть завдання зі списку — бали порахуються автоматично').build());
  ws.getRange('G2:G').setDataValidation(dv().requireNumberGreaterThan(0).setAllowInvalid(false).build());
  ws.getRange('L2:L').setDataValidation(dv().requireValueInList(STATUSES, true).build());

  // Підсумок прямо на аркуші тижня (копіюється разом з ним в архів)
  ws.getRange('P1:Q8').setValues([
    ['ПІДСУМОК ТИЖНЯ', ''],
    ['Тиждень', settings_().weekLabel],
    ['Подач (рядків)', ''],
    ['Очікують перевірки', ''],
    ['Схвалено балів', ''],
    ['До виплати, $', ''],
    ['Ліміт фонду, $', ''],
    ['Залишок фонду, $', ''],
  ]);
  ws.getRange('Q3:Q8').setFormulas([
    ['=COUNTA(F2:F)'],
    ['=COUNTIFS(F2:F,"<>",L2:L,"<>Схвалено",L2:L,"<>Відхилено")'],
    ['=SUMIF(L2:L,"Схвалено",H2:H)'],
    ['=SUMIF(L2:L,"Схвалено",I2:I)'],
    ["='" + S.SETTINGS + "'!B3"],
    ['=Q7-Q6'],
  ]);
  ws.getRange('Q6:Q8').setNumberFormat('#,##0 "$"');
  ws.getRange('P1').setFontWeight('bold');
  ws.getRange('P9').setValue('ВІДОМІСТЬ НА ВИПЛАТУ (лише схвалене)').setFontWeight('bold');
  ws.getRange('P10').setFormula(
    '=IFERROR(QUERY(A2:N,"select C, B, sum(H), sum(I) where L = \'Схвалено\' group by C, B order by sum(H) desc ' +
    'label C \'Static ID\', B \'Нік\', sum(H) \'Бали\', sum(I) \'До виплати, $\'",0),"Ще немає схвалених подач")');
  ws.setColumnWidth(COL.NICK, 170); ws.setColumnWidth(COL.TASK, 330); ws.setColumnWidth(COL.PROOF, 220);
  ws.setColumnWidth(COL.NOTE, 200); ws.setColumnWidth(16, 160); ws.setColumnWidth(17, 170);

  // Кольори статусів
  const rng = ws.getRange('L2:L');
  ws.setConditionalFormatRules([
    SpreadsheetApp.newConditionalFormatRule().whenTextEqualTo('Схвалено').setBackground('#d1fae5').setRanges([rng]).build(),
    SpreadsheetApp.newConditionalFormatRule().whenTextEqualTo('Відхилено').setBackground('#fee2e2').setRanges([rng]).build(),
    SpreadsheetApp.newConditionalFormatRule().whenTextEqualTo('На перевірці').setBackground('#fef3c7').setRanges([rng]).build(),
  ]);

  // Захист: статус/перевірив, формули і підсумок — лише власник (+ кого він додасть у захищений діапазон)
  ws.getProtections(SpreadsheetApp.ProtectionType.RANGE).forEach(p => p.remove());
  [['L:M', 'Статус затверджує лише керівництво (ст. 54.2 Статуту)'], ['H:I', 'Формули балів'], ['P:Z', 'Підсумок']]
    .forEach(([a, d]) => {
      const p = ws.getRange(a).protect().setDescription(d);
      p.removeEditors(p.getEditors());
      if (p.canDomainEdit()) p.setDomainEdit(false);
    });
  [mx, set].forEach(sh => {
    if (!sh.getProtections(SpreadsheetApp.ProtectionType.SHEET).length) {
      const p = sh.protect().setDescription('Лише керівництво');
      p.removeEditors(p.getEditors());
      if (p.canDomainEdit()) p.setDomainEdit(false);
    }
  });

  // --- Архів
  const ar = get(S.ARCHIVE);
  if (ar.getRange('A1').getValue() === '') {
    ar.getRange('A1:G1').setValues([['Тиждень', 'Подач', 'Очікують', 'Схвалено балів', 'Виплачено, $', 'Аркуш', 'Заархівовано']])
      .setFontWeight('bold').setBackground('#1f3a2e').setFontColor('#ffffff');
    ar.setFrozenRows(1);
    ar.getRange('E2:E').setNumberFormat('#,##0 "$"');
    ar.setColumnWidth(1, 220);
  }

  // Порядок аркушів
  [S.WEEK, S.ARCHIVE, S.MATRIX, S.ROSTER, S.SETTINGS].forEach((n, i) => {
    ss.setActiveSheet(ss.getSheetByName(n)); ss.moveActiveSheet(i + 1);
  });
  const def = ss.getSheetByName('Аркуш1') || ss.getSheetByName('Лист1') || ss.getSheetByName('Sheet1');
  if (def && def.getLastRow() === 0 && ss.getSheets().length > 5) ss.deleteSheet(def);
  ss.setActiveSheet(ws);

  // Пароль адмін-панелі (якщо ще не задано) — дивіться «Журнал виконання»
  const props = PropertiesService.getScriptProperties();
  if (!props.getProperty('ADMIN_PASSWORD')) {
    const pw = 'ngu-' + Utilities.getUuid().slice(0, 8);
    props.setProperty('ADMIN_PASSWORD', pw);
    Logger.log('ПАРОЛЬ АДМІН-ПАНЕЛІ: ' + pw);
  }

  // Тригер архіву: щонеділі 23:00 за Києвом
  ScriptApp.getProjectTriggers().filter(t => ['weeklyArchive', 'onSheetEdit', 'onSheetOpen'].indexOf(t.getHandlerFunction()) >= 0)
    .forEach(t => ScriptApp.deleteTrigger(t));
  ScriptApp.newTrigger('onSheetEdit').forSpreadsheet(ss).onEdit().create();
  ScriptApp.newTrigger('onSheetOpen').forSpreadsheet(ss).onOpen().create();
  ScriptApp.newTrigger('weeklyArchive').timeBased().onWeekDay(ScriptApp.WeekDay.SUNDAY).atHour(23).inTimezone(TZ).create();
}

/** Меню: новий випадковий пароль адмінки (показується у вікні) */
function resetAdminPassword() {
  const pw = 'ngu-' + Utilities.getUuid().slice(0, 8);
  PropertiesService.getScriptProperties().setProperty('ADMIN_PASSWORD', pw);
  try { SpreadsheetApp.getUi().alert('Новий пароль адмін-панелі: ' + pw); } catch (e) { Logger.log('ПАРОЛЬ АДМІН-ПАНЕЛІ: ' + pw); }
}
