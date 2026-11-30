import { priceObservations, mergePriceDay, qualifyDeals, offerKey, dealPolicy } from "../src/price-history.js";

// Nov 30: past days' prices never change once the day is over, so each day is also kept in a compact form
// (course_price_compact: repeated text stored once per day, rows as small arrays). Every 15-minute run now reads
// the full rows only for the day(s) being updated and the compact rows for the rest of the 56-day history.
const COMPACT_FIELDS = ["source", "rate", "party", "date", "lead", "seenAt"];
export function compactDay(rows) {
  const strings = [], index = new Map();
  const id = value => { const key = String(value); if (!index.has(key)) { index.set(key, strings.length); strings.push(key) } return index.get(key) };
  return JSON.stringify({ v: 1, observed: rows[0]?.observed ?? null, course: rows[0]?.course ?? null, s: strings, r: rows.map(row => [...COMPACT_FIELDS.map(field => id(row[field])), row.band, row.median]) });
}
export function expandDay(payload) {
  const day = JSON.parse(payload), s = day.s;
  return day.r.map(r => ({ course: day.course, observed: day.observed, source: s[r[0]], rate: s[r[1]], party: s[r[2]], date: s[r[3]], lead: s[r[4]], seenAt: s[r[5]], band: r[6], median: r[7] }));
}
const ensured = new WeakSet();
async function ensureCompactTable(db) {
  if (ensured.has(db)) return;
  await db.prepare("CREATE TABLE IF NOT EXISTS course_price_compact (course TEXT NOT NULL, observed_day TEXT NOT NULL, payload TEXT NOT NULL, PRIMARY KEY (course, observed_day))").run();
  ensured.add(db);
}
const inList = list => JSON.stringify(list);

export async function recordPrices(env, feed, { now = Date.now(), publish = true } = {}) {
  await ensureCompactTable(env.DB);
  const grouped = Map.groupBy(priceObservations(feed, now), row => JSON.stringify([row.course, row.observed]));
  const courseOffers = Map.groupBy(feed.teeTimes, offer => offer.course);
  const courses = [...courseOffers.keys()];
  const since = new Date(now - 56 * 86400000).toISOString().slice(0, 10);
  const liveDays = [...new Set([...grouped.values()].map(rows => rows[0].observed))];
  const updates = [];
  const teeTimes = [];
  for (let offset = 0; offset < courses.length; offset += 5) {
    const batch = courses.slice(offset, offset + 5);
    // full rows for the day(s) this run merges into; compact rows for every other day in the window
    const full = (await env.DB.prepare("SELECT course, observed_day, payload FROM course_price_days WHERE course IN (SELECT value FROM json_each(?)) AND observed_day >= ? AND observed_day IN (SELECT value FROM json_each(?))").bind(inList(batch), since, inList(liveDays)).all()).results;
    const existing = new Map(full.map(row => [JSON.stringify([row.course, row.observed_day]), JSON.parse(row.payload)]));
    const history = [...existing.values()].flat();
    const compact = (await env.DB.prepare("SELECT course, observed_day, payload FROM course_price_compact WHERE course IN (SELECT value FROM json_each(?)) AND observed_day >= ? AND observed_day NOT IN (SELECT value FROM json_each(?))").bind(inList(batch), since, inList(liveDays)).all()).results;
    const have = new Set(compact.map(row => JSON.stringify([row.course, row.observed_day])));
    for (const row of compact) history.push(...expandDay(row.payload));
    // first run (or a gap): build the compact copy of any past day that only has full rows
    const days = (await env.DB.prepare("SELECT course, observed_day FROM course_price_days WHERE course IN (SELECT value FROM json_each(?)) AND observed_day >= ? AND observed_day NOT IN (SELECT value FROM json_each(?))").bind(inList(batch), since, inList(liveDays)).all()).results;
    const missing = days.filter(row => !have.has(JSON.stringify([row.course, row.observed_day])));
    for (let i = 0; i < missing.length; i += 10) {
      const part = missing.slice(i, i + 10);
      const rows = (await env.DB.prepare("SELECT course, observed_day, payload FROM course_price_days WHERE (course, observed_day) IN (SELECT json_extract(value, '$[0]'), json_extract(value, '$[1]') FROM json_each(?))").bind(JSON.stringify(part.map(row => [row.course, row.observed_day]))).all()).results;
      const writes = [];
      for (const row of rows) { const parsed = JSON.parse(row.payload); history.push(...parsed); if (parsed.length) writes.push({ course: row.course, day: row.observed_day, payload: compactDay(parsed) }) }
      if (writes.length) await env.DB.prepare("INSERT INTO course_price_compact (course, observed_day, payload) SELECT json_extract(value, '$.course'), json_extract(value, '$.day'), json_extract(value, '$.payload') FROM json_each(?) WHERE true ON CONFLICT(course, observed_day) DO UPDATE SET payload=excluded.payload").bind(JSON.stringify(writes)).run();
    }
    for (const [key, rows] of grouped) {
      if (!batch.includes(rows[0].course)) continue;
      const before = existing.get(key) || [];
      const merged = mergePriceDay(before, rows);
      if (JSON.stringify(before) !== JSON.stringify(merged)) updates.push({ course: rows[0].course, day: rows[0].observed, payload: JSON.stringify(merged), compact: compactDay(merged) });
    }
    teeTimes.push(...qualifyDeals(batch.flatMap(course => courseOffers.get(course)), history, now, feed.sourceChecks || []));
  }
  for (let offset = 0; offset < updates.length; offset += 5) {
    const part = JSON.stringify(updates.slice(offset, offset + 5));
    await env.DB.prepare("INSERT INTO course_price_days (course, observed_day, payload) SELECT json_extract(value, '$.course'), json_extract(value, '$.day'), json_extract(value, '$.payload') FROM json_each(?) WHERE true ON CONFLICT(course, observed_day) DO UPDATE SET payload=excluded.payload").bind(part).run();
    await env.DB.prepare("INSERT INTO course_price_compact (course, observed_day, payload) SELECT json_extract(value, '$.course'), json_extract(value, '$.day'), json_extract(value, '$.compact') FROM json_each(?) WHERE true ON CONFLICT(course, observed_day) DO UPDATE SET payload=excluded.payload").bind(part).run();
  }
  if (publish) {
    const payload = { checkedAt: feed.checkedAt, computedAt: new Date(now).toISOString(), policy: dealPolicy, deals: teeTimes.filter(offer => offer.deal).map(offer => ({ key: offerKey(offer), deal: offer.deal })) };
    await env.DB.prepare("INSERT INTO price_state (id, payload) VALUES (1, ?) ON CONFLICT(id) DO UPDATE SET payload=excluded.payload").bind(JSON.stringify(payload)).run();
    const cutoff = new Date(now - 400 * 86400000).toISOString().slice(0, 10);
    await env.DB.prepare("DELETE FROM course_price_days WHERE observed_day < ?").bind(cutoff).run();
    await env.DB.prepare("DELETE FROM course_price_compact WHERE observed_day < ?").bind(cutoff).run();
  }
  return { ...feed, teeTimes };
}

export async function priceRequest(env, url) {
  if (url.pathname === "/prices/current") {
    const row = await env.DB.prepare("SELECT payload FROM price_state WHERE id=1").first();
    return row ? JSON.parse(row.payload) : { deals: [], checkedAt: null, policy: dealPolicy };
  }
  const course = url.searchParams.get("course");
  if (!course) return { courses: (await env.DB.prepare("SELECT course, MIN(observed_day) AS firstSeen, MAX(observed_day) AS lastSeen FROM course_price_days GROUP BY course ORDER BY course").all()).results, policy: dealPolicy };
  if (course.length > 200) throw new Error("Invalid course.");
  const days = Math.min(400, Math.max(1, Number(url.searchParams.get("days")) || 90));
  const rows = (await env.DB.prepare("SELECT payload FROM course_price_days WHERE course=? AND observed_day>=? ORDER BY observed_day").bind(course, new Date(Date.now() - days * 86400000).toISOString().slice(0, 10)).all()).results;
  return { course, observations: rows.flatMap(row => JSON.parse(row.payload)), policy: dealPolicy };
}
