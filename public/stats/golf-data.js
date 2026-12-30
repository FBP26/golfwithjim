// Shared data loader for the Golf Stats pages. Keeps the last copy so pages open instantly and work offline.
const override = new URLSearchParams(location.search).get("api");
export const API = override && /^http:\/\/(localhost|127\.0\.0\.1):\d+$/.test(override) ? override : "https://golf-stats.fbp-api-worker.workers.dev";
const CACHE_KEY = "golfStatsData.v1";

export function cachedData() {
  try { const raw = localStorage.getItem(CACHE_KEY); return raw ? JSON.parse(raw) : null; } catch { return null; }
}

export async function loadData({ fresh = false } = {}) {
  const cached = cachedData();
  try {
    const response = await fetch(`${API}/data`, { cache: fresh ? "no-cache" : "default" });
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    const data = await response.json();
    try { localStorage.setItem(CACHE_KEY, JSON.stringify(data)); } catch {}
    return expand(data);
  } catch (error) {
    if (cached) return { ...expand(cached), offline: true };
    throw error;
  }
}

// The course somebody last picked, on Stats or Hole preview, remembered on their device. Hole preview opens on it.
const COURSE_KEY = "golfCourse.v1";
export const lastCourse = () => { try { return localStorage.getItem(COURSE_KEY) || ""; } catch { return ""; } };
export const rememberCourse = c => { try { if (c) localStorage.setItem(COURSE_KEY, c); } catch {} };

const GREEN = ["miss", "gir", "sgir"];
// Turns the compact arrays into friendly objects with per-round totals.
export function expand(data) {
  const rounds = data.rounds.map(([id, date, player, course, roundNumber, notes, revision, savedAt]) => ({ id, date, player, course, roundNumber, notes, revision, savedAt, holes: [] }));
  const holes = data.holes.map(([r, hole, tees, score, par, yards, handicap, fir, green]) => {
    const h = { round: rounds[r], hole, tees, score, par, yards, handicap, fir: fir == null ? null : Boolean(fir), green: green == null ? null : GREEN[green], diff: score - par };
    rounds[r].holes.push(h);
    return h;
  });
  for (const [r, hole, note] of data.conditions || []) { const h = rounds[r]?.holes.find(x => x.hole === hole); if (h) h.condition = note; }
  for (const r of rounds) {
    r.holes.sort((a, b) => a.hole - b.hole);
    r.score = r.holes.reduce((s, h) => s + h.score, 0);
    r.par = r.holes.reduce((s, h) => s + h.par, 0);
    r.count = r.holes.length;
    r.full = r.count === 18;
    r.yards = r.holes.reduce((s, h) => s + (h.yards || 0), 0);
    r.tees = [...new Set(r.holes.map(h => h.tees))].join(" / ");
    r.year = Number(r.date.slice(0, 4));
  }
  const layouts = new Map();
  for (const [course, tees, hole, par, yards, handicap] of data.layouts) {
    if (!layouts.has(course)) layouts.set(course, new Map());
    const byTee = layouts.get(course);
    if (!byTee.has(tees)) byTee.set(tees, []);
    byTee.get(tees).push({ hole, par, yards, handicap });
  }
  const courses = new Map(data.courses.map(c => [c.name, c]));
  const players = [...new Set(rounds.map(r => r.player))].sort((a, b) => a.localeCompare(b));
  return { ...data, rounds, holes, layouts, courseInfo: courses, players };
}

// Rounds already saved that look like the one being entered: same golfer, course and date,
// or every hole entered so far (3 or more) matching a saved round hole for hole.
export function findDuplicates(data, { player, course, date, scores, id }) {
  if (!data?.rounds || !player || !course) return [];
  const mine = data.rounds.filter(r => r.id !== id && r.course === course && r.player.toLowerCase() === player.toLowerCase());
  const out = [];
  for (const r of mine.filter(r => r.date === date)) out.push({ round: r, why: "date" });
  const entered = Object.entries(scores || {}).filter(([, s]) => s).map(([h, s]) => [Number(h), s]);
  if (entered.length >= 3) for (const r of mine) {
    if (r.date === date) continue;
    if (entered.every(([h, s]) => r.holes.find(x => x.hole === h)?.score === s)) out.push({ round: r, why: "match", n: entered.length });
  }
  return out;
}

export const resultName = diff => diff <= -2 ? "eagle" : diff === -1 ? "birdie" : diff === 0 ? "par" : diff === 1 ? "bogey" : diff === 2 ? "double" : "triple";
export const RESULTS = ["eagle", "birdie", "par", "bogey", "double", "triple"];
export const toPar = n => n === 0 ? "E" : n > 0 ? `+${n}` : String(n);
export const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
export const fmtDate = iso => new Date(`${iso}T12:00:00`).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" });

// Clicking anywhere in a date box opens the calendar, not just the little icon.
if (typeof document !== "undefined") document.addEventListener("click", e => {
  const el = e.target;
  if (el instanceof HTMLInputElement && el.type === "date" && !el.disabled && !el.readOnly) { try { el.showPicker(); } catch {} }
});

// In-page yes/no box. Used instead of the browser's confirm(), which some browsers
// (like the browser pane in the Claude app) answer "Cancel" automatically.
export function ask(message, { ok = "OK", cancel = "Cancel" } = {}) {
  if (!document.getElementById("ask-style")) {
    const st = document.createElement("style"); st.id = "ask-style";
    st.textContent = `dialog.ask{max-width:min(520px,calc(100vw - 32px));border:1px solid var(--line2,#888);border-radius:14px;padding:20px;background:var(--card,#fff);color:var(--ink,#111);box-shadow:0 18px 50px rgba(0,0,0,.45)}dialog.ask::backdrop{background:rgba(0,0,0,.55)}dialog.ask p{margin:0 0 18px;white-space:pre-line;font-size:17px;line-height:1.45}dialog.ask .row{display:flex;gap:10px;justify-content:flex-end;flex-wrap:wrap}dialog.ask button{min-height:44px;padding:0 18px;border-radius:10px;font:inherit;font-weight:700;cursor:pointer;border:1px solid var(--line2,#888);background:transparent;color:inherit}dialog.ask button.yes{background:var(--accent,#0a7a45);border-color:transparent;color:#fff}`;
    document.head.append(st);
  }
  return new Promise(resolve => {
    const d = document.createElement("dialog"); d.className = "ask";
    d.innerHTML = `<p></p><div class="row"><button type="button" class="no"></button><button type="button" class="yes"></button></div>`;
    d.querySelector("p").textContent = message;
    d.querySelector(".no").textContent = cancel; d.querySelector(".yes").textContent = ok;
    const done = v => { d.close(); d.remove(); resolve(v); };
    d.querySelector(".yes").onclick = () => done(true);
    d.querySelector(".no").onclick = () => done(false);
    d.addEventListener("cancel", e => { e.preventDefault(); done(false); });
    document.body.append(d); d.showModal(); d.querySelector(".yes").focus();
  });
}

// GitHub Pages lets browsers keep a page for up to 10 minutes, so a normal refresh can show an
// old version. On load, ask the server for the page directly; if its script/style versions differ
// from the ones running, reload once to pick up the new version.
(async () => {
  try {
    const marks = doc => [...doc.querySelectorAll('script[src*="?v="], link[href*="?v="]')].map(e => e.getAttribute("src") || e.getAttribute("href")).sort().join("|");
    const res = await fetch(location.pathname + "?fresh=" + Date.now(), { cache: "no-store" });
    if (!res.ok) return;
    const live = marks(new DOMParser().parseFromString(await res.text(), "text/html"));
    if (!live || live === marks(document)) return;
    const k = "golfReloadedFor", seen = sessionStorage.getItem(k);
    if (seen === live) return; // already tried once for this version
    sessionStorage.setItem(k, live);
    location.reload();
  } catch {}
})();
