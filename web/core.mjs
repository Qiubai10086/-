export class QueryError extends Error {
  constructor(message, code) { super(message); this.code = code; }
}

// The school page replaces Array#some/filter with index-first callbacks and
// Array#every with an implementation that always returns true. Keep these
// operations local so official-page globals remain untouched.
export function anyValue(values, predicate) {
  for (const value of values) if (predicate(value)) return true;
  return false;
}

export function filterValues(values, predicate) {
  const result = [];
  for (const value of values) if (predicate(value)) result.push(value);
  return result;
}

function allValues(values, predicate) {
  for (const value of values) if (!predicate(value)) return false;
  return true;
}

export function mask(values, upper = 12) {
  const unique = [...new Set(values)];
  if (!unique.length || anyValue(unique, n => !Number.isInteger(n) || n < 1 || n > upper)) throw new QueryError('所选节次或周次无效');
  return unique.reduce((sum, n) => sum + 2 ** (n - 1), 0);
}

export function dateOffset(date, days) {
  const value = new Date(`${date}T00:00:00Z`);
  if (!Number.isFinite(value.getTime()) || value.toISOString().slice(0, 10) !== date) throw new QueryError('日期无效');
  value.setUTCDate(value.getUTCDate() + days);
  return value.toISOString().slice(0, 10);
}

export function schoolDay(date, config) {
  if (date < config.minDate || date > config.maxDate) throw new QueryError('日期超出学校当前允许查询的范围');
  const anchor = dateOffset(config.schoolDate, -((config.week - 1) * 7 + config.weekday - 1));
  const delta = (Date.parse(`${date}T00:00:00Z`) - Date.parse(`${anchor}T00:00:00Z`)) / 86400000;
  if (!Number.isInteger(delta) || delta < 0) throw new QueryError('无法确定教学周，请重新打开学校查询页');
  return {week: Math.floor(delta / 7) + 1, weekday: delta % 7 + 1};
}

export async function queryAll(fetchPage, conditions, {signal, pageSize = 15, maxPages = 100} = {}) {
  const rooms = [], seen = new Set();
  let totals;
  for (let page = 1; page <= maxPages; page++) {
    if(signal?.aborted) throw new DOMException('Cancelled','AbortError');
    const data = await fetchPage(conditions, page, pageSize, signal);
    const current = Number(data?.currentPage), pages = Number(data?.totalPage), total = Number(data?.totalResult);
    if (!Array.isArray(data?.items) || !allValues([current, pages, total], Number.isInteger) || current !== page || pages < 0 || total < 0 || (total > 0 && pages === 0)) throw new QueryError('学校响应格式或分页信息异常');
    if (pages > maxPages) throw new QueryError('结果页数超过安全上限，请缩小查询范围');
    if (totals && (totals[0] !== pages || totals[1] !== total)) throw new QueryError('翻页过程中结果数量发生变化，请刷新重查');
    totals = [pages, total];
    for (const row of data.items) {
      const code = String(row?.cdbh || ''), name = String(row?.cdmc || '');
      if (!code || !name || seen.has(code)) throw new QueryError('分页出现重复记录或缺少教室编号，结果不完整');
      seen.add(code);
      rooms.push({code, name, building: String(row.lh || ''), capacity: row.zws ?? null});
    }
    if (page >= pages) {
      if (rooms.length !== total || (!total && pages > 1)) throw new QueryError('实际教室数量与学校总数不符，结果不完整');
      return {rooms, pages, total, complete: true};
    }
    if (!data.items.length) throw new QueryError('中间分页为空，结果不完整');
  }
  throw new QueryError('未能取完全部分页');
}

export function roomLabel(name, buildingName = '') {
  const full = String(name).trim(), prefix = String(buildingName).trim();
  if (!prefix || prefix === '全部' || !full.startsWith(prefix)) return full;
  const short = full.slice(prefix.length).replace(/^[\s\-—–_:：]+/u, '').trim();
  return short || full;
}

export function roomRows(periods, minimum = 1) {
  const rooms = new Map();
  for (const [period, value] of Object.entries(periods)) {
    if (!value.complete) continue;
    for (const room of value.rooms) {
      if (!rooms.has(room.code)) rooms.set(room.code, {...room, free: new Set()});
      rooms.get(room.code).free.add(Number(period));
    }
  }
  return filterValues([...rooms.values()].map(room => {
    const spans = [];
    for (let i = 1; i <= 12;) {
      const free = room.free.has(i), start = i;
      // A matching room may also contain shorter free windows. Preserve their
      // availability separately from whether each window meets the filter.
      while (++i <= 12 && room.free.has(i) === free) {}
      spans.push({start, end: i - 1, free, matches: free && i - start >= minimum});
    }
    return {...room, spans};
  }), room => anyValue(room.spans, s => s.matches))
    .sort((a, b) => a.name.localeCompare(b.name, 'zh-CN', {numeric: true}));
}

export async function readJson(response) {
  if (/\/users\/sign_in|\/login_slogin/.test(response.url || '')) throw new QueryError('登录已失效，请重新连接学校', 'AUTH_EXPIRED');
  if (!(response.headers.get('content-type') || '').includes('json')) throw new QueryError('未收到查询数据，可能需要重新登录 VPN 或教务系统','AUTH_REQUIRED');
  let value;
  try { value = await response.json(); } catch { throw new QueryError('服务返回的数据格式异常，请重试','INVALID_RESPONSE'); }
  if (!response.ok || value?.error) throw new QueryError(typeof value?.error==='string' ? value.error : `服务请求失败（${response.status}）`,value?.code);
  return value;
}
