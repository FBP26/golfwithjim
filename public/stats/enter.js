import { API, loadData, cachedData, expand, resultName, toPar, esc, findDuplicates, fmtDate, ask } from "./golf-data.js?v=20261229p";

const DRAFT_KEY = "golfEntryDraft.v1";
const KEY_KEY = "golfEntryKey";
const $ = s => document.querySelector(s);
const store = {
  get(k) { try { return localStorage.getItem(k); } catch { return null; } },
  set(k, v) { try { localStorage.setItem(k, v); } catch {} },
  del(k) { try { localStorage.removeItem(k); } catch {} },
};
const uuid = () => (crypto.randomUUID ? crypto.randomUUID() : "10000000-1000-4000-8000-100000000000".replace(/[018]/g, c => (c ^ crypto.getRandomValues(new Uint8Array(1))[0] & 15 >> c / 4).toString(16)));
const todayIso = () => new Intl.DateTimeFormat("en-CA", { timeZone: "America/New_York" }).format(new Date());

let data = null;
let outing = freshOuting();
let mode = ["K", "C", "E", "F"].includes(store.get("golfEntryMode")) ? store.get("golfEntryMode") : "E";
const cursor = { golfer: 0, hole: null, down: true, seg: 0 };

function freshOuting() {
  return { date: todayIso(), course: "", tees: "", plan: "18", golfers: [] };
}
function saveDraft() { store.set(DRAFT_KEY, JSON.stringify(outing)); renderSummary(); }

// ---------- course + hole helpers ----------
function teesFor(course) { return [...(data?.layouts.get(course)?.keys() || [])]; }
function layout(course, tees) { return data?.layouts.get(course)?.get(tees) || []; }
function planHoles(golfer) {
  const holes = layout(outing.course, golfer?.tees || outing.tees).map(h => h.hole);
  return holes; // the whole card; whatever holes get scores are the holes played
}
function holeTees(golfer, hole) { return golfer?.holeTees?.[hole] || golfer?.tees || outing.tees; }
function baseMeta(golfer, hole) { return layout(outing.course, holeTees(golfer, hole)).find(h => h.hole === hole) || layout(outing.course, golfer?.tees || outing.tees).find(h => h.hole === hole) || { hole, par: 4 }; }
function holeMeta(golfer, hole) {
  const base = baseMeta(golfer, hole), c = golfer?.cond?.[hole];
  return c ? { ...base, par: c.par ?? base.par, yards: c.yards === undefined ? base.yards : c.yards } : base;
}
function allHoles() { const set = new Set(); for (const g of outing.golfers.length ? outing.golfers : [null]) for (const h of planHoles(g)) set.add(h); return [...set].sort((a, b) => a - b); }
function entry(g, hole) { return g.scores[hole] || (g.scores[hole] = {}); }
function cls(score, par) { return score ? `r-${resultName(score - par)}` : "r-blank"; }
function totals(g) {
  let s = 0, p = 0, n = 0;
  for (const h of planHoles(g)) { const e = g.scores[h]; if (e?.s) { s += e.s; p += holeMeta(g, h).par; n++; } }
  return { s, p, n, label: n ? `${s} (${toPar(s - p)}) thru ${n}` : "no scores yet" };
}
function setScore(g, hole, score) {
  const e = entry(g, hole);
  const par = holeMeta(g, hole).par;
  if (score != null && (score < 1 || score > par + 3)) { toast(`Max is triple bogey (${par + 3}) on a par ${par}.`); return false; }
  e.s = score;
  g.savedAt = null;
  saveDraft();
  return true;
}
function toggleMark(g, hole, mark) {
  const e = entry(g, hole);
  const par = holeMeta(g, hole).par;
  if (mark === "f") { if (par === 3) return; e.f = !e.f; }
  if (mark === "g") e.g = e.g === "gir" ? null : "gir";
  if (mark === "sg") { if (par === 3) return; e.g = e.g === "sgir" ? null : "sgir"; }
  g.savedAt = null;
  saveDraft();
}

// ---------- setup panel ----------
function renderSetup() {
  const open = true; // setup stays open; no separate "Done" step
  $("#setup").hidden = !open; $("#setup-summary").hidden = open;
  $("#setup-line").textContent = `${outing.course} · ${outing.tees}${outing.segs?.length ? ` + ${outing.segs.map((_, i) => segLabel(i + 1)).join(", ")}` : ""}`;
  $("#setup-sub").textContent = `${new Date(`${outing.date}T12:00`).toLocaleDateString("en-US", { weekday: "short", month: "short", day: "numeric" })} · ${outing.golfers.map(g => g.name).join(", ")}`;
  $("#date").value = outing.date;
  const courses = (data?.courses || []).map(c => c.name).sort((a, b) => a.localeCompare(b));
  $("#course").innerHTML = (outing.course && courses.includes(outing.course) ? "" : `<option value="">Pick a course…</option>`) + courses.map(n => `<option ${n === outing.course ? "selected" : ""}>${esc(n)}</option>`).join("");
  const picks = [...new Set([...topPlayers(), ...outing.golfers.map(g => g.name)])];
  const on = (p) => outing.golfers.some(g => g.name.toLowerCase() === p.toLowerCase());
  $("#golfer-picks").innerHTML = picks.map(p => `<button type="button" data-pick="${esc(p)}" aria-pressed="${on(p)}">${on(p) ? "✓ " : ""}${esc(p)}</button>`).join("");
  const tees = teesFor(outing.course);
  $("#tees").innerHTML = tees.length ? tees.map(t => `<option ${t === outing.tees ? "selected" : ""}>${esc(t)}</option>`).join("") : `<option value="">Pick a course first</option>`;
  // Only needed when the course has more than one set of tees: pick each golfer's tees.
  // Round numbers and fairway/green tracking are worked out automatically on save.
  $("#golfers").innerHTML = !outing.golfers.length ? `<span class="muted">Add at least one golfer.</span>`
    : tees.length > 1 ? outing.golfers.map((g, i) => `
    <span class="golfer-chip" data-i="${i}">
      <strong>${esc(g.name)}</strong>
      <select data-act="gtees" aria-label="${esc(g.name)} tees">${tees.map(t => `<option ${t === (g.tees || outing.tees) ? "selected" : ""}>${esc(t)}</option>`).join("")}</select>
    </span>`).join("") : "";
  renderDateSaved();
}
// Show what's already saved for the chosen date, so a card isn't entered twice.
function renderDateSaved() {
  const el = $("#date-saved"); if (!el) return;
  if (!data || !outing.date) { el.hidden = true; return; }
  const own = new Set(outing.golfers.flatMap(g => [g.id, ...(g.segInfo || []).map(x => x?.id)]).filter(Boolean));
  const ours = new Set(segs().map(s => s.course).filter(Boolean));
  const saved = data.rounds.filter(r => r.date === outing.date && !own.has(r.id));
  if (!saved.length) { el.hidden = true; el.innerHTML = ""; return; }
  const byCourse = new Map();
  for (const r of saved) { if (!byCourse.has(r.course)) byCourse.set(r.course, new Map()); const m = byCourse.get(r.course); if (!m.has(r.player)) m.set(r.player, []); m.get(r.player).push(r); }
  const hit = [...byCourse.keys()].some(c => ours.has(c));
  const courses = [...byCourse.keys()].sort((a, b) => (ours.has(b) - ours.has(a)) || a.localeCompare(b));
  const line = c => {
    const players = [...byCourse.get(c).entries()].sort((a, b) => a[0].localeCompare(b[0]));
    return `<div class="dsc ${hit && !ours.has(c) ? "other" : ""}"><b>${esc(c)}</b>${players.map(([p, rs]) => `<span class="dsp">${esc(p)} ${rs.sort((a, b) => a.roundNumber - b.roundNumber).map(r => `${r.score}${r.count < 18 ? ` (${r.count} holes)` : ""}`).join(" + ")}</span>`).join("")}</div>`;
  };
  el.className = `date-saved ${hit ? "hit" : ""}`;
  el.innerHTML = `<h4>${hit ? `⚠ Already saved at ${esc([...ours].filter(c => byCourse.has(c)).join(", "))} on ${fmtDate(outing.date)}` : `Already saved on ${fmtDate(outing.date)}`}</h4>${courses.map(line).join("")}`;
  el.hidden = false;
}
function nearPlayer(raw) {
  const q = raw.toLowerCase().replace(/[^a-z0-9]/g, "");
  if (!q || !data) return null;
  const lev = (a, b) => { const d = Array.from({ length: b.length + 1 }, (_, i) => i); for (let i = 1; i <= a.length; i++) { let prev = d[0]; d[0] = i; for (let j = 1; j <= b.length; j++) { const t = d[j]; d[j] = Math.min(d[j] + 1, d[j - 1] + 1, prev + (a[i - 1] === b[j - 1] ? 0 : 1)); prev = t; } } return d[b.length]; };
  let best = null, bestD = 9;
  for (const p of data.players) { const k = p.toLowerCase().replace(/[^a-z0-9]/g, ""); const dist = k.startsWith(q) || q.startsWith(k) ? 0.5 : lev(q, k); if (dist < bestD) { best = p; bestD = dist; } }
  return bestD <= Math.max(1, Math.floor(q.length / 4)) + 0.5 ? best : null;
}
function golferHint() {
  const el = $("#golfer-hint"), v = $("#golfer-input").value.trim(); if (!el) return;
  renderSuggest(false);
  // While the list shows matches, let the list do the talking.
  if (!v || !data || suggestState.items.length) { el.textContent = ""; el.className = "golfer-hint"; return; }
  const known = data.players.find(p => p.toLowerCase() === v.toLowerCase());
  const near = known ? null : nearPlayer(v);
  el.className = `golfer-hint ${known ? "ok" : "new"}`;
  el.innerHTML = known ? `✓ ${esc(known)} · existing player` : `New player: “${esc(v)}” isn’t in your history${near ? `. Did you mean <button type="button" data-near="${esc(near)}">${esc(near)}</button>?` : "."}`;
}
// ---------- golfer autocomplete list ----------
const suggestState = { items: [], active: -1, open: false };
function playerUsage() {
  const counts = new Map();
  for (const r of data?.rounds || []) counts.set(r.player, (counts.get(r.player) || 0) + 1);
  return counts;
}
function renderSuggest(showAll) {
  const ul = $("#golfer-suggest"), input = $("#golfer-input"); if (!ul) return;
  const v = input.value.trim().toLowerCase();
  const usage = playerUsage();
  const byUse = (a, b) => (usage.get(b) || 0) - (usage.get(a) || 0) || a.localeCompare(b);
  let items = [];
  if (data && (v || showAll)) {
    const players = [...data.players];
    if (!v) items = players.sort((a, b) => a.localeCompare(b));
    else {
      const starts = players.filter(p => p.toLowerCase().startsWith(v)).sort(byUse);
      const word = players.filter(p => !starts.includes(p) && p.toLowerCase().split(/[\s()]+/).some(w => w.startsWith(v))).sort(byUse);
      const inside = v.length > 1 ? players.filter(p => !starts.includes(p) && !word.includes(p) && p.toLowerCase().includes(v)).sort(byUse) : [];
      items = [...starts, ...word, ...inside];
      if (items.length === 1 && items[0].toLowerCase() === v) items = [];
    }
  }
  suggestState.items = items; suggestState.active = items.length && v ? 0 : -1; suggestState.open = items.length > 0;
  const added = (p) => outing.golfers.some(g => g.name.toLowerCase() === p.toLowerCase());
  const mark = (p) => { const i = v ? p.toLowerCase().indexOf(v) : -1; return i < 0 ? esc(p) : `${esc(p.slice(0, i))}<b>${esc(p.slice(i, i + v.length))}</b>${esc(p.slice(i + v.length))}`; };
  ul.innerHTML = items.map((p, i) => `<li role="option" id="sg-${i}" data-name="${esc(p)}" class="${i === suggestState.active ? "on" : ""} ${added(p) ? "added" : ""}"><span>${mark(p)}</span><span class="meta">${added(p) ? "added" : `${usage.get(p) || 0} round${usage.get(p) === 1 ? "" : "s"}`}</span></li>`).join("");
  ul.hidden = !suggestState.open;
  input.setAttribute("aria-expanded", String(suggestState.open));
}
function closeSuggest() { suggestState.open = false; suggestState.items = []; const ul = $("#golfer-suggest"); if (ul) ul.hidden = true; $("#golfer-input")?.setAttribute("aria-expanded", "false"); }
function moveSuggest(step) {
  if (!suggestState.open) { renderSuggest(true); return; }
  const n = suggestState.items.length; if (!n) return;
  suggestState.active = (suggestState.active + step + n) % n;
  document.querySelectorAll("#golfer-suggest li").forEach((li, i) => li.classList.toggle("on", i === suggestState.active));
  $(`#sg-${suggestState.active}`)?.scrollIntoView({ block: "nearest" });
}
async function pickSuggest(name) {
  await addGolfers(name); $("#golfer-input").value = ""; closeSuggest(); golferHint(); $("#golfer-input").focus();
}
async function addGolfers(text) {
  const names = text.split(/[,\n]/).map(s => s.trim()).filter(Boolean);
  for (const raw of names) {
    const known = data?.players.find(p => p.toLowerCase() === raw.toLowerCase());
    if (!known && data) {
      const near = nearPlayer(raw);
      if (near && await ask(`“${raw}” isn’t a saved player. Did you mean ${near}?`, { ok: `Use ${near}`, cancel: `Add “${raw}” as new` })) { if (!outing.golfers.some(g => g.name === near)) outing.golfers.push({ name: near, tees: "", round: 1, track: true, id: uuid(), revision: null, scores: {} }); continue; }
      if (!near && !await ask(`Add “${raw}” as a NEW player? They aren’t in your history yet.`, { ok: "Add new player", cancel: "Cancel" })) continue;
    }
    const name = known || raw;
    if (outing.golfers.some(g => g.name.toLowerCase() === name.toLowerCase())) continue;
    outing.golfers.push({ name, tees: "", round: 1, track: true, id: uuid(), revision: null, scores: {} });
  }
  saveDraft(); renderSetup(); renderMode();
}
// Top 20 golfers by holes played in the last 3 years, most first.
function topPlayers() {
  if (!data) return ["Jim"];
  const c = new Date(); c.setFullYear(c.getFullYear() - 3); const cutoff = c.toISOString().slice(0, 10);
  const counts = new Map();
  for (const r of data.rounds) if (r.date >= cutoff) counts.set(r.player, (counts.get(r.player) || 0) + (r.holes?.length || 0));
  return [...counts].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])).slice(0, 20).map(([p]) => p);
}
function usualGroup() {
  if (!data) return [];
  const cutoff = new Date(Date.now() - 365 * 86400000).toISOString().slice(0, 10);
  const jimDays = new Set(data.rounds.filter(r => r.player === "Jim" && r.date >= cutoff).map(r => `${r.date}|${r.course}`));
  const counts = new Map();
  for (const r of data.rounds) if (r.player !== "Jim" && jimDays.has(`${r.date}|${r.course}`)) counts.set(r.player, (counts.get(r.player) || 0) + 1);
  return ["Jim", ...[...counts].sort((a, b) => b[1] - a[1]).slice(0, 3).map(([p]) => p)];
}

// ---------- modes ----------
function needSetup() {
  if (!outing.course || !layout(outing.course, outing.tees).length) return `<div class="card empty"><p><b>Pick a course and tees</b> to start.</p><p class="muted">Not listed? Ask Claude to add the course or tees.</p></div>`;
  if (!outing.golfers.length) return `<div class="card empty"><p><b>Add golfers</b> above to start entering scores.</p></div>`;
  return "";
}
function holeHeader(hole, golfer, extra = "") {
  const m = holeMeta(golfer, hole);
  const holes = allHoles();
  const i = holes.indexOf(hole);
  return `<div class="hole-head"><div><h2>Hole ${hole}</h2><div class="meta">Par ${m.par}${m.yards ? ` · ${m.yards} yds` : ""}${m.handicap ? ` · Hcp ${m.handicap}` : ""}${extra}</div></div>
    <div class="navs"><button type="button" data-act="hole" data-hole="${holes[Math.max(0, i - 1)]}" aria-label="Previous hole">‹</button><button type="button" data-act="hole" data-hole="${holes[Math.min(holes.length - 1, i + 1)]}" aria-label="Next hole">›</button></div></div>`;
}
const names = { "-3": "Albatross", "-2": "Eagle", "-1": "Birdie", 0: "Par", 1: "Bogey", 2: "Double", 3: "Triple" };
function chipRange(par) { const out = []; for (let s = Math.max(1, par - 2); s <= par + 3; s++) out.push(s); return out; }
function marksHtml(g, hole, gi, tiny = false) {
  if (!g.track) return "";
  const e = g.scores[hole] || {};
  const par = holeMeta(g, hole).par;
  const c = tiny ? "mark tiny" : "mark";
  return `<div class="marks">${par === 3 ? "" : `<button type="button" class="${c}" data-act="mark" data-m="f" data-g="${gi}" data-hole="${hole}" aria-pressed="${Boolean(e.f)}">${tiny ? "F" : "Fairway"}</button>`}
    <button type="button" class="${c}" data-act="mark" data-m="g" data-g="${gi}" data-hole="${hole}" aria-pressed="${e.g === "gir"}">${tiny ? "G" : "Green"}</button>
    <button type="button" class="${c}" data-act="mark" data-m="sg" data-g="${gi}" data-hole="${hole}" aria-pressed="${e.g === "sgir"}" ${par === 3 ? "disabled" : ""}>${tiny ? "SG" : "Super green"}</button></div>`;
}
function progressHtml(g, gi, current) {
  return `<div class="progress">${planHoles(g).map(h => { const e = g.scores[h]; const par = holeMeta(g, h).par; return `<button type="button" data-act="hole" data-g="${gi}" data-hole="${h}" class="${cls(e?.s, par)} ${h === current ? "cur" : ""}" aria-label="Hole ${h}${e?.s ? `, ${e.s}` : ""}"><small>${h}</small>${e?.s || (h === current ? "•" : "")}</button>`; }).join("")}</div>`;
}

function modeA() {
  const gi = Math.min(cursor.golfer, outing.golfers.length - 1);
  const g = outing.golfers[gi];
  const holes = planHoles(g);
  if (!holes.includes(cursor.hole)) cursor.hole = holes.find(h => !g.scores[h]?.s) ?? holes[0];
  const hole = cursor.hole, par = holeMeta(g, hole).par, e = g.scores[hole] || {};
  return `${outing.golfers.length > 1 ? `<label class="field">Entering for<select data-act="pickgolfer">${outing.golfers.map((x, i) => `<option value="${i}" ${i === gi ? "selected" : ""}>${esc(x.name)} — ${esc(totals(x).label)}</option>`).join("")}</select></label>` : ""}
    ${holeHeader(hole, g, ` · ${esc(g.name)} ${esc(totals(g).label)}`)}
    ${g.track ? `<p class="muted">Mark fairway / green first, then tap the score. It saves and moves on.</p>${marksHtml(g, hole, gi)}` : `<p class="muted">Tap the score. It saves and moves to the next hole.</p>`}
    <div class="chips">${chipRange(par).map(s => `<button type="button" class="chip ${cls(s, par)} ${e.s === s ? "picked" : ""}" data-act="score" data-g="${gi}" data-hole="${hole}" data-s="${s}"><b>${s}</b><span>${names[s - par]}</span></button>`).join("")}</div>
    <button type="button" class="btn" data-act="clear" data-g="${gi}" data-hole="${hole}">Clear hole ${hole} (didn’t play it)</button>
    ${progressHtml(g, gi, hole)}`;
}

function modeB() {
  const holes = allHoles();
  if (!holes.includes(cursor.hole)) cursor.hole = holes.find(h => outing.golfers.some(g => planHoles(g).includes(h) && !g.scores[h]?.s)) ?? holes[0];
  const hole = cursor.hole;
  const entered = outing.golfers.filter(g => g.scores[hole]?.s).length;
  return `${holeHeader(hole, outing.golfers[0], ` · ${entered} of ${outing.golfers.length} entered`)}
    <p class="muted">One tap per golfer. When everyone has a score it jumps to the next hole.</p>
    ${outing.golfers.map((g, gi) => {
      if (!planHoles(g).includes(hole)) return "";
      const par = holeMeta(g, hole).par, e = g.scores[hole] || {};
      return `<article class="golfer-row"><header><div><strong>${esc(g.name)}</strong> <span class="muted">${esc(totals(g).label)}</span></div>${marksHtml(g, hole, gi, true)}</header>
        <div class="chips small">${chipRange(par).map(s => `<button type="button" class="chip ${cls(s, par)} ${e.s === s ? "picked" : ""}" data-act="score" data-g="${gi}" data-hole="${hole}" data-s="${s}" aria-label="${esc(g.name)} ${s}"><b>${s}</b></button>`).join("")}</div></article>`;
    }).join("")}`;
}

let scanRows = null;
function modeD() {
  const sample = outing.golfers.length ? outing.golfers.slice(0, 3).map(g => `${g.name}  ${planHoles(g).map(h => g.scores[h]?.s ?? "").join(" ").trim()}`).join("\n") : "";
  return `<div class="card quick"><div class="row"><label class="btn primary" for="scan-file">📷 Snap or upload scorecards</label><input id="scan-file" type="file" accept="image/*" capture="environment" multiple hidden><span class="muted" id="scan-status">The card reader fills the box below. Check it before saving.</span></div></div>
    <div class="card quick"><label class="field" for="quick-text"><b style="color:var(--ink)">One line per golfer</b> — name, then the scores in hole order</label>
      <textarea id="quick-text" spellcheck="false" placeholder="Jim 5 4 6 3 6 5 5 3 5 | 4 4 5 6 6 3 5 4 6&#10;RJ 44535443 4 | 545463445&#10;Sam +0 +1 0 -1 0 +1 ...">${esc(store.get("golfQuickText") || sample)}</textarea>
      <p class="muted">Spaces optional (5453 = 5,4,5,3). Add <b>f</b> fairway, <b>g</b> green, <b>gg</b> super green after a score (5fg). Start with + or − for strokes vs par (+1 0 -1). New names are added as golfers.</p>
      <div class="row"><button class="btn soft" type="button" data-act="parse">Check these lines</button><button class="btn" type="button" data-act="apply" ${scanRows ? "" : "disabled"}>Use them for this outing</button></div>
      <div id="quick-preview" class="preview">${scanRows ? previewHtml(scanRows) : ""}</div></div>`;
}
function parseQuick(textValue) {
  const holes = allHoles();
  return textValue.split("\n").map(line => line.trim()).filter(Boolean).map(line => {
    const m = line.match(/^([^\d+\-|:]+?)[\s:]+(.+)$/);
    if (!m) return { line, error: "Couldn’t find a name and scores." };
    const name = m[1].trim();
    const rest = m[2].replace(/\|/g, " ").trim();
    const relative = /^[+\-]/.test(rest);
    let tokens = rest.split(/[\s,]+/).filter(Boolean).flatMap(t => /^\d{2,}$/.test(t) && !relative ? t.split("") : [t]);
    const known = data?.players.find(p => p.toLowerCase() === name.toLowerCase()) || outing.golfers.find(g => g.name.toLowerCase() === name.toLowerCase())?.name;
    const golfer = outing.golfers.find(g => g.name.toLowerCase() === (known || name).toLowerCase());
    const playHoles = golfer ? planHoles(golfer) : holes;
    const scores = [], warnings = [];
    tokens.slice(0, playHoles.length).forEach((t, i) => {
      const hole = playHoles[i]; const par = holeMeta(golfer, hole).par;
      const tm = t.match(/^([+\-]?\d+|x|-)(f)?(gg|g)?$/i);
      if (!tm || tm[1] === "x" || tm[1] === "-") { scores.push({ hole, s: null }); return; }
      let s = relative || /^[+\-]/.test(tm[1]) ? par + Number(tm[1]) : Number(tm[1]);
      if (s > par + 3) { warnings.push(`hole ${hole} ${s} is over triple bogey`); s = null; }
      if (s != null && s < 1) { warnings.push(`hole ${hole} can't be ${s}`); s = null; }
      if (s != null && s <= par - 2) warnings.push(`eagle or better on ${hole}?`);
      scores.push({ hole, s, f: Boolean(tm[2]) && par !== 3, g: tm[3] ? (tm[3].toLowerCase() === "gg" ? "sgir" : "gir") : null });
    });
    if (tokens.length > playHoles.length) warnings.push(`${tokens.length} scores for ${playHoles.length} holes — extras ignored`);
    const count = scores.filter(x => x.s).length;
    if (count && count < playHoles.length) warnings.push(`only ${count} of ${playHoles.length} holes`);
    const total = scores.reduce((a, x) => a + (x.s || 0), 0);
    const parTotal = scores.filter(x => x.s).reduce((a, x) => a + holeMeta(golfer, x.hole).par, 0);
    return { name: known || name, isNew: !known, scores, total, toPar: total - parTotal, count, warnings, marks: scores.some(x => x.f || x.g) };
  });
}
function previewHtml(rows) {
  return rows.map(r => r.error ? `<div class="line"><span class="dot warn"></span><b>${esc(r.line)}</b><span class="muted">${esc(r.error)}</span></div>` :
    `<div class="line"><span class="dot ${r.warnings.length || r.isNew ? "warn" : ""}"></span><b>${esc(r.name)}</b><span>${r.total || "–"} ${r.count ? `(${toPar(r.toPar)})` : ""}</span><span class="muted">${r.count} holes${r.marks ? " · F/G marked" : ""}${r.isNew ? " · new golfer" : ""}${r.warnings.length ? " · " + esc(r.warnings.join("; ")) : ""}</span></div>`).join("");
}
function applyQuick(rows) {
  for (const r of rows.filter(x => !x.error)) {
    let g = outing.golfers.find(x => x.name.toLowerCase() === r.name.toLowerCase());
    if (!g) { g = { name: r.name, tees: "", round: 1, track: r.marks, id: uuid(), revision: null, scores: {} }; outing.golfers.push(g); }
    for (const x of r.scores) if (x.s) g.scores[x.hole] = { s: x.s, f: x.f, g: x.g };
  }
  saveDraft(); renderSetup(); toast(`Filled ${rows.filter(x => !x.error).length} golfers. Check them in C or E, then save.`);
}
async function scanFiles(files) {
  const status = $("#scan-status");
  const key = await getKey(); if (!key) return;
  const lines = [];
  for (const [i, file] of [...files].entries()) {
    status.textContent = `Reading card ${i + 1} of ${files.length}…`;
    try {
      const image = await shrink(file);
      const res = await fetch(`${API}/scan`, { method: "POST", headers: { "Content-Type": "application/json", "X-Golf-Key": key }, body: JSON.stringify({ image, players: data?.players || [], holes: allHoles().length || 18 }) });
      const body = await res.json();
      if (res.status === 401) { store.del(KEY_KEY); throw new Error("Wrong passcode."); }
      if (!res.ok) throw new Error(body.error || `HTTP ${res.status}`);
      for (const r of body.rows) lines.push(`${r.name || "?"} ${r.scores.map(s => s ?? "x").join(" ")}`);
    } catch (e) { lines.push(`# card ${i + 1}: ${e.message}`); }
  }
  const box = $("#quick-text");
  box.value = [box.value.trim(), ...lines].filter(Boolean).join("\n");
  store.set("golfQuickText", box.value);
  status.textContent = "Done. Check every line against the card (x = couldn’t read), then press Check these lines.";
}
function shrink(file) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => { const scale = Math.min(1, 1600 / Math.max(img.width, img.height)); const c = document.createElement("canvas"); c.width = img.width * scale; c.height = img.height * scale; c.getContext("2d").drawImage(img, 0, 0, c.width, c.height); URL.revokeObjectURL(img.src); resolve(c.toDataURL("image/jpeg", 0.85)); };
    img.onerror = () => reject(new Error("Couldn’t open that photo."));
    img.src = URL.createObjectURL(file);
  });
}

// ---------- E · Computer grid: one card, one or more nines in play order ----------
function segs() { return [{ course: outing.course, tees: outing.tees, plan: "18" }, ...(outing.segs || [])]; }
function segLayout(si, g) { const s = segs()[si]; const t = si === 0 ? (g?.tees || s.tees) : s.tees; return layout(s.course, t).length ? layout(s.course, t) : layout(s.course, s.tees); }
function segHoles(si, g) {
  if (si === 0) return planHoles(g);
  const s = segs()[si], hs = segLayout(si, g).map(h => h.hole);
  return s.plan === "front" ? hs.filter(h => h <= 9) : s.plan === "back" ? hs.filter(h => h >= 10) : hs;
}
function segAllHoles(si) { const set = new Set(); for (const g of outing.golfers) for (const h of segHoles(si, g)) set.add(h); return [...set].sort((a, b) => a - b); }
function segBase(si, g, h) { return si === 0 ? baseMeta(g, h) : (segLayout(si, g).find(x => x.hole === h) || { hole: h, par: 4 }); }
function condMap(g, si) { if (!g) return {}; if (si === 0) return g.cond || (g.cond = {}); g.segCond = g.segCond || []; return g.segCond[si - 1] || (g.segCond[si - 1] = {}); }
function segMeta(si, g, h) { if (si === 0) return holeMeta(g, h); const b = segBase(si, g, h), c = g?.segCond?.[si - 1]?.[h]; return c ? { ...b, par: c.par ?? b.par, yards: c.yards === undefined ? b.yards : c.yards } : b; }
let kedit = null, kNeed = 0;
function segScores(g, si) { if (si === 0) return g.scores; g.segScores = g.segScores || []; return g.segScores[si - 1] || (g.segScores[si - 1] = {}); }
function segInfo(g, si) { g.segInfo = g.segInfo || []; return g.segInfo[si - 1] || (g.segInfo[si - 1] = { id: uuid(), revision: null }); }
function complexOf(course) { return data?.courseInfo?.get(course)?.complex || ""; }
function shortName(course) { const c = complexOf(course); const m = c && course.match(/\(([^)]*)\)\s*$/); return m ? m[1] : course; }
function segLabel(si) { const s = segs()[si]; const part = s.plan === "front" ? " · Front 9" : s.plan === "back" ? " · Back 9" : ""; return `${shortName(s.course)}${part}`; }
function addOptions() {
  const c = complexOf(outing.course);
  const sibs = c ? (data?.courses || []).filter(x => x.complex === c && layout(x.name, teesFor(x.name)[0]).length) : [];
  if (sibs.length > 1) return (data?.courses || []).filter(x => x.complex === c && layout(x.name, teesFor(x.name)[0]).length).map(x => ({ course: x.name, plan: "18", label: shortName(x.name) }));
  return [{ course: outing.course, plan: "18", label: `More holes at ${shortName(outing.course)}` }];
}
function addSeg(course, plan) {
  const tees = teesFor(course);
  const prev = segs().at(-1);
  outing.segs = [...(outing.segs || []), { course, plan, tees: tees.includes(prev.tees) ? prev.tees : tees.includes(outing.tees) ? outing.tees : tees[0] || "" }];
  saveDraft(); kRender();
}
async function removeSeg(si) {
  if (si === 0 || !outing.segs?.[si - 1]) return;
  const has = outing.golfers.some(g => Object.values(g.segScores?.[si - 1] || {}).some(e => e?.s));
  if (has && !await ask(`Remove ${segLabel(si)} and the scores entered on it?`)) return;
  outing.segs.splice(si - 1, 1);
  for (const g of outing.golfers) { g.segScores?.splice(si - 1, 1); g.segInfo?.splice(si - 1, 1); g.segCond?.splice(si - 1, 1); }
  cursor.seg = 0; saveDraft(); kRender();
}
function swapSeg(i, j) {
  const all = segs(); if (j < 0 || j >= all.length) return;
  const [a, b] = [Math.min(i, j), Math.max(i, j)];
  const sa = all[a], sb = all[b];
  const put = (k, s) => { if (k === 0) { outing.course = s.course; outing.tees = s.tees; } else outing.segs[k - 1] = { ...s }; };
  put(a, sb); put(b, sa);
  for (const g of outing.golfers) {
    const xa = segScores(g, a), xb = segScores(g, b);
    if (a === 0) { g.scores = xb; g.segScores[b - 1] = xa; } else { g.segScores[a - 1] = xb; g.segScores[b - 1] = xa; }
    { const ca = condMap(g, a), cb = condMap(g, b); if (a === 0) { g.cond = cb; g.segCond[b - 1] = ca; } else { g.segCond[a - 1] = cb; g.segCond[b - 1] = ca; } }
    if (a === 0) { const ia = { id: g.id, revision: g.revision }, ib = segInfo(g, b); g.id = ib.id; g.revision = ib.revision; g.segInfo[b - 1] = ia; }
    else { const ia = segInfo(g, a), ib = segInfo(g, b); g.segInfo[a - 1] = ib; g.segInfo[b - 1] = ia; }
    if (a === 0 && g.tees && !teesFor(outing.course).includes(g.tees)) g.tees = "";
    g.savedAt = null;
  }
  if (cursor.seg === a) cursor.seg = b; else if (cursor.seg === b) cursor.seg = a;
  saveDraft(); renderSetup(); kRender();
}
function modeE() {
  const all = segs();
  cursor.seg = Math.min(cursor.seg || 0, all.length - 1);
  cursor.golfer = Math.min(cursor.golfer, outing.golfers.length - 1);
  if (!segAllHoles(cursor.seg).includes(cursor.hole)) cursor.hole = segAllHoles(cursor.seg)[0];
  const multi = all.length > 1, g0 = outing.golfers[0];
  // Each nine (or half of an 18) is a "part" followed by its subtotal column, like Out / In on a paper card.
  const parts = all.flatMap((s, si) => {
    const hs = segAllHoles(si);
    if (hs.length > 9) return [{ si, holes: hs.filter(h => h <= 9), sub: "Out", first: true }, { si, holes: hs.filter(h => h >= 10), sub: "In" }];
    return [{ si, holes: hs, sub: multi ? shortName(s.course) : "", first: true }];
  });
  const showSub = parts.length > 1;
  const span = si => parts.filter(p => p.si === si).reduce((n, p) => n + p.holes.length + (showSub ? 1 : 0), 0);
  const segHead = all.map((s, si) => {
    const tees = teesFor(s.course);
    const teeSel = si > 0 && tees.length > 1 ? `<select data-act="segtees" data-seg="${si}" aria-label="Tees">${tees.map(t => `<option ${t === s.tees ? "selected" : ""}>${esc(t)}</option>`).join("")}</select>` : `<span class="muted">${esc(s.tees)}</span>`;
    const ctl = multi ? `<span class="segctl"><button type="button" data-act="segmove" data-seg="${si}" data-dir="-1" ${si === 0 ? "disabled" : ""} aria-label="Played earlier">◀</button><button type="button" data-act="segmove" data-seg="${si}" data-dir="1" ${si === all.length - 1 ? "disabled" : ""} aria-label="Played later">▶</button>${si > 0 ? `<button type="button" data-act="segdel" data-seg="${si}" aria-label="Remove ${esc(segLabel(si))}">×</button>` : ""}</span>` : "";
    return `<th colspan="${span(si)}" class="seghead"><div><b>${multi ? `${si + 1}. ` : ""}${esc(segLabel(si))}</b>${teeSel}${ctl}</div></th>`;
  }).join("");
  const holeHead = parts.map(p => p.holes.map(h => `<th>${h}</th>`).join("") + (showSub ? `<th class="sub">${esc(p.sub)}</th>` : "")).join("");
  const pc = (si, h) => { const c = condMap(g0, si)[h]; const m = segMeta(si, g0, h); return `<td class="par kpar ${c ? "chg" : ""} ${kedit?.si === si && kedit.hole === h ? "on" : ""}" data-act="kpar" data-seg="${si}" data-hole="${h}" title="${c ? esc(c.note || "Temporary change") : "Click to change par or yards for this day"}">${m.par}${c ? "*" : ""}</td>`; };
  const parSum = (si, hs) => hs.reduce((t, h) => t + segMeta(si, g0, h).par, 0);
  const parRow = parts.map(p => p.holes.map(h => pc(p.si, h)).join("") + (showSub ? `<td class="par sub">${parSum(p.si, p.holes)}</td>` : "")).join("");
  const parTot = parts.reduce((t, p) => t + parSum(p.si, p.holes), 0);
  const rows = outing.golfers.map((g, gi) => {
    let tot = 0;
    const cells = parts.map(p => {
      const sc = segScores(g, p.si), mine = segHoles(p.si, g);
      let sub = 0;
      const tds = p.holes.map(h => {
        if (!mine.includes(h)) return `<td class="kc off"></td>`;
        const e = sc[h] || {}, par = segMeta(p.si, g, h).par; sub += e.s || 0;
        const cur = cursor.seg === p.si && cursor.golfer === gi && cursor.hole === h;
        return `<td class="kc ${cls(e.s, par)} ${cur ? "cur" : ""} ${e.f && e.g === "sgir" ? "both" : ""}" data-act="kcell" data-seg="${p.si}" data-g="${gi}" data-hole="${h}"><span class="ks">${e.s || ""}</span>${e.f ? '<b class="mf">F</b>' : ""}${e.g === "gir" ? '<b class="mg">G</b>' : ""}${e.g === "sgir" ? '<b class="mg gg">GG</b>' : ""}</td>`;
      }).join("");
      tot += sub;
      return tds + (showSub ? `<td class="tot sub">${sub || ""}</td>` : "");
    }).join("");
    return `<tr><td class="name">${esc(g.name)}</td>${cells}<td class="tot">${tot || ""}</td></tr>`;
  }).join("");
  let ed = "";
  if (kedit) {
    const h = kedit.hole, si = kedit.si, b = segBase(si, g0, h), c = condMap(g0, si)[h] || {};
    ed = `<div class="kedit"><b>${multi ? `${esc(segLabel(si))} ` : ""}hole ${h} this day</b><span class="muted">Normally par ${b.par}${b.yards ? `, ${b.yards} yds` : ""}</span>
      <label>Par<input id="ke-par" type="number" min="3" max="6" value="${c.par ?? b.par}"></label>
      <label>Yards<input id="ke-yds" type="number" min="1" max="1000" value="${c.yards === undefined ? b.yards ?? "" : c.yards ?? ""}"></label>
      <label class="grow">Reason<input id="ke-note" maxlength="300" value="${esc(c.note || "Under repair")}"></label>
      <button type="button" class="btn primary" data-act="keapply">Apply to everyone</button>${c.par !== undefined || c.yards !== undefined ? `<button type="button" class="btn" data-act="keclear">Back to normal</button>` : ""}<button type="button" class="btn" data-act="kecancel">Cancel</button></div>`;
  }
  return `${ed}<div class="gridwrap kgrid" id="kgrid" tabindex="0" aria-label="Scorecard. Type scores here.">
    <table class="kcard" style="min-width:${kNeed = 150 + 64 + parts.reduce((n, p) => n + p.holes.length * 56 + (showSub ? 64 : 0), 0)}px"><colgroup><col class="cname">${parts.map(p => p.holes.map(() => "<col>").join("") + (showSub ? '<col class="csub">' : "")).join("")}<col class="csub"></colgroup>
    <thead>${multi ? `<tr class="segrow"><th></th>${segHead}<th></th></tr>` : ""}<tr><th></th>${holeHead}<th class="sub">Tot</th></tr></thead>
    <tbody><tr class="parrow"><td class="name">Par</td>${parRow}<td class="par sub">${parTot}</td></tr>${rows}</tbody></table></div>`;
}
function kAdvance() {
  const g = outing.golfers[cursor.golfer], hs = segHoles(cursor.seg, g), i = hs.indexOf(cursor.hole);
  if (i < hs.length - 1) { cursor.hole = hs[i + 1]; return; }
  if (cursor.seg < segs().length - 1) { cursor.seg++; cursor.hole = segHoles(cursor.seg, g)[0]; return; }
  if (cursor.golfer < outing.golfers.length - 1) { cursor.golfer++; cursor.seg = 0; cursor.hole = segHoles(0, outing.golfers[cursor.golfer])[0]; return; }
  toast("Last box. Press Save when you're done.");
}
function kRender() { renderMode(); $("#kgrid")?.focus({ preventScroll: true }); followCursor(); }
// ---------- shared across all layouts: parts (nines), per-hole access, totals ----------
// A "part" is one nine in play order (an 18 is two parts, Out and In), like the columns on a paper card.
function partsList() {
  const all = segs(), multi = all.length > 1;
  return all.flatMap((s, si) => {
    const hs = segAllHoles(si);
    if (hs.length > 9) return [{ si, holes: hs.filter(h => h <= 9), sub: "Out" }, { si, holes: hs.filter(h => h >= 10), sub: "In" }];
    return hs.length ? [{ si, holes: hs, sub: multi ? shortName(s.course) : (hs[0] >= 10 ? "In" : "Out") }] : [];
  });
}
function partName(p) {
  const multi = segs().length > 1, nine = p.sub === "Out" ? "Front 9" : p.sub === "In" ? "Back 9" : "";
  return multi ? `${p.si + 1}. ${segLabel(p.si)}${nine && segAllHoles(p.si).length > 9 ? ` · ${nine}` : ""}` : nine || p.sub;
}
function flatFor(g) { return segs().flatMap((_, si) => segHoles(si, g).map(h => ({ si, h }))); }
function flatAll() { return partsList().flatMap(p => p.holes.map(h => ({ si: p.si, h }))); }
const samePos = (a, si, h) => a.si === si && a.h === h;
function scoreAt(g, si, h) { return segScores(g, si)[h]; }
function setScoreAt(g, si, h, s) {
  const par = segMeta(si, g, h).par;
  if (s < 1 || s > par + 3) { toast(`Max is triple bogey (${par + 3}) on a par ${par}.`); return false; }
  const sc = segScores(g, si); (sc[h] = sc[h] || {}).s = s;
  g.savedAt = null; saveDraft(); return true;
}
function markAt(g, si, h, mark) {
  const par = segMeta(si, g, h).par, sc = segScores(g, si), e = sc[h] || (sc[h] = {});
  if (mark === "f") { if (par === 3) return; e.f = !e.f; }
  if (mark === "g") e.g = e.g === "gir" ? null : "gir";
  if (mark === "sg") { if (par === 3) return; e.g = e.g === "sgir" ? null : "sgir"; }
  g.track = true; g.savedAt = null; saveDraft();
}
function golferTotals(g) {
  let s = 0, p = 0, n = 0;
  segs().forEach((_, si) => { const sc = segScores(g, si); for (const h of segHoles(si, g)) if (sc[h]?.s) { s += sc[h].s; p += segMeta(si, g, h).par; n++; } });
  return { s, p, n, label: n ? `${s} (${toPar(s - p)}) thru ${n}` : "no scores yet" };
}
function partTotal(g, p) { let s = 0, n = 0; const sc = segScores(g, p.si); for (const h of p.holes) if (sc[h]?.s) { s += sc[h].s; n++; } return { s, n }; }
const markText = e => `${e?.f ? "F" : ""}${e?.g === "gir" ? "G" : e?.g === "sgir" ? "GG" : ""}`;

// ---------- Phone keypad: light up Fairway / Green / GG, tap the result, it moves to the next hole ----------
const kp = { f: false, g: null, at: "" };
function modeK() {
  cursor.golfer = Math.max(0, Math.min(cursor.golfer, outing.golfers.length - 1));
  const g = outing.golfers[cursor.golfer], flat = flatFor(g), multi = segs().length > 1;
  if (!flat.some(x => samePos(x, cursor.seg, cursor.hole))) { const open = flat.find(x => !scoreAt(g, x.si, x.h)?.s) || flat[0]; cursor.seg = open.si; cursor.hole = open.h; }
  const si = cursor.seg, h = cursor.hole, m = segMeta(si, g, h), par = m.par, cond = condMap(g, si)[h];
  const at = `${cursor.golfer}|${si}|${h}`;
  if (kp.at !== at) { const e = scoreAt(g, si, h) || {}; kp.f = !!e.f; kp.g = e.g === "gir" || e.g === "sgir" ? e.g : null; kp.at = at; }
  const who = outing.golfers.map((x, i) => { const t = golferTotals(x); return `<button type="button" data-act="kpgolfer" data-g="${i}" aria-pressed="${i === cursor.golfer}">${esc(x.name)}${t.n ? ` <small>${t.s}</small>` : ""}</button>`; }).join("");
  const nines = partsList().map(p => {
    const mine = segHoles(p.si, g), t = partTotal(g, p);
    const cells = p.holes.map(x => {
      if (!mine.includes(x)) return `<span class="kpc off"></span>`;
      const e = scoreAt(g, p.si, x) || {}, pp = segMeta(p.si, g, x).par;
      return `<button type="button" class="kpc ${cls(e.s, pp)} ${p.si === si && x === h ? "cur" : ""}" data-act="kphole" data-seg="${p.si}" data-hole="${x}" aria-label="Hole ${x}${e.s ? `, ${e.s}` : ""}"><small>${x}</small><b>${e.s || ""}</b><i>${markText(e)}</i></button>`;
    }).join("");
    return `<div class="kpn"><div class="kpn-h"><span>${esc(partName(p))}</span><b>${t.n ? t.s : ""}</b></div><div class="kpn-c">${cells}</div></div>`;
  }).join("");
  const res = [-2, -1, 0, 1, 2, 3].map(dd => { const v = par + dd; return v < 1 ? `<button type="button" disabled><b>–</b><span>${names[dd]}</span></button>` : `<button type="button" class="${cls(v, par)} ${scoreAt(g, si, h)?.s === v ? "picked" : ""}" data-act="kpscore" data-s="${v}"><b>${v}</b><span>${v === 1 ? "Ace" : names[dd]}</span></button>`; }).join("");
  const i = flat.findIndex(x => samePos(x, si, h));
  return `<div class="kpi">
    <div class="kpi-who" role="group" aria-label="Golfer">${who}</div>
    <div class="kpi-nines">${nines}</div>
    <div class="kpi-hole"><h3>${multi ? `${esc(segLabel(si))} · ` : ""}Hole ${h}</h3><span>Par ${par}${m.yards ? ` · ${m.yards} yds` : ""}${m.handicap ? ` · Hcp ${m.handicap}` : ""}</span>${cond ? `<span class="kpi-cond">${esc(cond.note || "Changed today")}</span>` : ""}</div>
    <div class="kpi-tog">
      <button type="button" data-act="kptog" data-m="f" aria-pressed="${kp.f && par !== 3}" ${par === 3 ? "disabled" : ""}>${par === 3 ? "No fairway" : "Fairway"}</button>
      <button type="button" data-act="kptog" data-m="g" aria-pressed="${kp.g === "gir"}">Green</button>
      <button type="button" data-act="kptog" data-m="sg" aria-pressed="${kp.g === "sgir" && par !== 3}" ${par === 3 ? "disabled" : ""}>${par === 3 ? "No GG" : "GG"}</button>
    </div>
    <div class="kpi-res">${res}</div>
    <div class="kpi-nav"><button type="button" class="btn" data-act="kpback" ${i <= 0 ? "disabled" : ""}>‹ Back</button><button type="button" class="btn" data-act="kpclear" ${scoreAt(g, si, h)?.s ? "" : "disabled"}>Clear hole</button><button type="button" class="btn" data-act="kpnext">${i < flat.length - 1 ? "Next hole ›" : cursor.golfer < outing.golfers.length - 1 ? "Next golfer ›" : "Done"}</button></div>
  </div>`;
}
function kpMove(step) {
  const g = outing.golfers[cursor.golfer], flat = flatFor(g), i = flat.findIndex(x => samePos(x, cursor.seg, cursor.hole));
  const n = flat[i + step];
  if (n) { cursor.seg = n.si; cursor.hole = n.h; return; }
  if (step > 0 && cursor.golfer < outing.golfers.length - 1) { cursor.golfer++; const f = flatFor(outing.golfers[cursor.golfer]); const o = f.find(x => !scoreAt(outing.golfers[cursor.golfer], x.si, x.h)?.s) || f[0]; cursor.seg = o.si; cursor.hole = o.h; toast(`${g.name} done: ${golferTotals(g).label}. Now ${outing.golfers[cursor.golfer].name}.`); return; }
  if (step > 0) toast("Last hole. Press Save when you're done.");
}

// Keep the box being filled in view: once it gets low on the screen the page moves down with it, one row at a time.
// The page never moves so far that the number pad would slide out from under your thumb.
function followCursor() {
  const cell = $("#mode .cur"); if (!cell) return;
  const bar = $(".save-bar").getBoundingClientRect(), pad = $("#mode .keypad"), head = $(".gwj"), c = cell.getBoundingClientRect();
  const top = getComputedStyle(head).position === "sticky" ? head.offsetHeight : 0, bottom = Math.min(bar.top, innerHeight) - (pad ? pad.offsetHeight : 0), room = bottom - top;
  let by = 0;
  if (pad) {
    if (c.bottom > top + room * 0.6) by = c.bottom - (top + room * 0.6);
    else if (c.top < top + 44) by = c.top - (top + room * 0.25);
    if (by > 0) by = Math.max(0, Math.min(by, $("#mode .gridwrap").getBoundingClientRect().bottom + 12 - bottom));
  } else if (c.bottom > bottom - 8) by = c.bottom - bottom + 24; else if (c.top < top + 8) by = c.top - top - 60;
  if (Math.abs(by) > 2) scrollTo({ top: Math.max(0, scrollY + by), behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" });
}

// ---------- Phone card: holes down the side, a column per golfer, number pad at the bottom ----------
function modeC() {
  cursor.golfer = Math.max(0, Math.min(cursor.golfer, outing.golfers.length - 1));
  const flatU = flatAll();
  if (!flatU.some(x => samePos(x, cursor.seg, cursor.hole))) { cursor.seg = flatU[0].si; cursor.hole = flatU[0].h; }
  const g = outing.golfers[cursor.golfer], multi = segs().length > 1, g0 = outing.golfers[0];
  const head = `<tr><th>Hole</th><th>Par</th>${outing.golfers.map((x, gi) => `<th class="${gi === cursor.golfer ? "on" : ""}">${esc(x.name)}</th>`).join("")}</tr>`;
  let parAll = 0;
  const body = partsList().map(p => {
    const parSum = p.holes.reduce((t, h) => t + segMeta(p.si, g0, h).par, 0); parAll += parSum;
    const rows = p.holes.map(h => `<tr><th>${h}</th><th class="muted">${segMeta(p.si, g0, h).par}${condMap(g0, p.si)[h] ? "*" : ""}</th>${outing.golfers.map((x, gi) => {
      if (!segHoles(p.si, x).includes(h)) return "<td></td>";
      const e = scoreAt(x, p.si, h) || {}, par = segMeta(p.si, x, h).par, mk = markText(e);
      return `<td><div class="cell ${cls(e.s, par)} ${cursor.golfer === gi && samePos({ si: cursor.seg, h: cursor.hole }, p.si, h) ? "cur" : ""}" data-act="cell" data-g="${gi}" data-seg="${p.si}" data-hole="${h}" role="button" tabindex="0" aria-label="${esc(x.name)} hole ${h}">${e.s || ""}${mk ? `<sup>${mk}</sup>` : ""}</div></td>`;
    }).join("")}</tr>`).join("");
    const sub = `<tr class="subrow"><th colspan="2">${esc(p.sub)} <span class="muted">${parSum}</span></th>${outing.golfers.map(x => { const t = partTotal(x, p); return `<td class="tot">${t.n ? t.s : ""}</td>`; }).join("")}</tr>`;
    return (multi ? `<tr class="partrow"><th colspan="${2 + outing.golfers.length}">${esc(partName(p))}</th></tr>` : "") + rows + sub;
  }).join("");
  const tot = `<tr class="subrow"><th colspan="2">Total <span class="muted">${parAll}</span></th>${outing.golfers.map(x => `<td class="tot">${golferTotals(x).s || ""}</td>`).join("")}</tr>`;
  const m = segMeta(cursor.seg, g, cursor.hole);
  return `<div class="row"><span class="muted"><b>${esc(g.name)}</b> · ${multi ? `${esc(segLabel(cursor.seg))} ` : ""}hole ${cursor.hole} · par ${m.par}</span>
      <div class="tabs" role="group" aria-label="Fill order"><button type="button" data-act="dir" data-down="1" aria-selected="${cursor.down}">Down each golfer ↓</button><button type="button" data-act="dir" data-down="0" aria-selected="${!cursor.down}">Across each hole →</button></div></div>
    <div class="gridwrap"><table class="cardgrid">${head}${body}${tot}</table></div>
    <div class="keypad">${/* no 1 or 9 (Dec 28, Jim) */ [2, 3, 4, 5, 6, 7, 8].map(n => `<button type="button" data-act="key" data-k="${n}">${n}</button>`).join("")}
      <button type="button" class="mk" data-act="key" data-k="f">F</button><button type="button" class="mk" data-act="key" data-k="g">G</button><button type="button" class="mk" data-act="key" data-k="sg">GG</button><button type="button" data-act="key" data-k="del" aria-label="Delete">⌫</button></div>`;
}
function keypad(k) {
  const g = outing.golfers[cursor.golfer]; if (!g) return;
  if (k === "f" || k === "g" || k === "sg") { markAt(g, cursor.seg, cursor.hole, k); renderMode(); return; }
  if (k === "del") { delete segScores(g, cursor.seg)[cursor.hole]; g.savedAt = null; saveDraft(); renderMode(); return; }
  if (!setScoreAt(g, cursor.seg, cursor.hole, Number(k))) return;
  advanceCursor(); renderMode(); followCursor();
}
function advanceCursor() {
  const g = outing.golfers[cursor.golfer];
  if (cursor.down) {
    const f = flatFor(g), i = f.findIndex(x => samePos(x, cursor.seg, cursor.hole));
    if (f[i + 1]) { cursor.seg = f[i + 1].si; cursor.hole = f[i + 1].h; }
    else if (cursor.golfer < outing.golfers.length - 1) { cursor.golfer++; const n = flatFor(outing.golfers[cursor.golfer])[0]; cursor.seg = n.si; cursor.hole = n.h; }
    return;
  }
  for (let gi = cursor.golfer + 1; gi < outing.golfers.length; gi++) if (segHoles(cursor.seg, outing.golfers[gi]).includes(cursor.hole)) { cursor.golfer = gi; return; }
  const u = flatAll(), i = u.findIndex(x => samePos(x, cursor.seg, cursor.hole));
  if (u[i + 1]) { cursor.golfer = 0; cursor.seg = u[i + 1].si; cursor.hole = u[i + 1].h; }
}

// ---------- Classic scorecard: one golfer at a time, a table per nine ----------
function modeF() {
  const gi = Math.max(0, Math.min(cursor.golfer, outing.golfers.length - 1)), g = outing.golfers[gi];
  const tees = teesFor(outing.course), multi = segs().length > 1;
  let row = 0;
  const side = p => {
    const mine = segHoles(p.si, g), hs = p.holes.filter(h => mine.includes(h));
    if (!hs.length) return "";
    const par = hs.reduce((t, h) => t + segMeta(p.si, g, h).par, 0), yds = hs.reduce((t, h) => t + (segMeta(p.si, g, h).yards || 0), 0);
    const sc = segScores(g, p.si), scored = hs.filter(h => sc[h]?.s), total = scored.reduce((t, h) => t + sc[h].s, 0), spar = scored.reduce((t, h) => t + segMeta(p.si, g, h).par, 0);
    const mixed = g.mixed && p.si === 0;
    return `<section class="classic-nine"><div class="nine-head"><b>${esc(partName(p))}</b><span class="muted">Par ${par}${yds ? ` · ${yds.toLocaleString()} yd` : ""}</span></div>
      <table class="classic"><thead><tr><th>Hole</th><th>Par</th><th>Yds</th><th>Score</th><th>FIR</th><th>GIR</th><th>GG</th>${mixed ? "<th>Tees</th>" : ""}</tr></thead><tbody>
      ${hs.map(h => { const m = segMeta(p.si, g, h), e = sc[h] || {}, r = row++, c = condMap(g, p.si)[h]; return `<tr class="${c ? "cond" : ""}" title="${c ? esc(c.note || "Changed today") : ""}"><td><b>${h}</b></td><td>${m.par}${c ? "*" : ""}</td><td class="muted">${m.yards ?? "--"}</td>
        <td><input class="classic-score ${cls(e.s, m.par)}" data-cg="${gi}" data-seg="${p.si}" data-hole="${h}" data-row="${r}" data-col="0" value="${e.s ?? ""}" inputmode="numeric" maxlength="1" autocomplete="off" aria-label="Hole ${h} score"></td>
        <td><input type="checkbox" data-cg="${gi}" data-seg="${p.si}" data-hole="${h}" data-row="${r}" data-col="1" data-stat="f" ${e.f ? "checked" : ""} ${m.par === 3 ? "disabled" : ""} aria-label="Hole ${h} fairway"></td>
        <td><input type="checkbox" data-cg="${gi}" data-seg="${p.si}" data-hole="${h}" data-row="${r}" data-col="2" data-stat="g" ${e.g === "gir" ? "checked" : ""} aria-label="Hole ${h} green in regulation" title="Putting for birdie"></td>
        <td><input type="checkbox" data-cg="${gi}" data-seg="${p.si}" data-hole="${h}" data-row="${r}" data-col="3" data-stat="sg" ${e.g === "sgir" ? "checked" : ""} ${m.par === 3 ? "disabled" : ""} aria-label="Hole ${h} super green" title="Putting for eagle"></td>
        ${mixed ? `<td><select data-cg="${gi}" data-hole-tees="${h}" aria-label="Hole ${h} tees">${tees.map(t => `<option ${t === holeTees(g, h) ? "selected" : ""}>${esc(t)}</option>`).join("")}</select></td>` : ""}</tr>`; }).join("")}
      </tbody></table><div class="nine-total"><b>${esc(p.sub)} ${scored.length ? total : "--"}</b> <span class="muted">${scored.length ? toPar(total - spar) : "--"} · ${scored.length} of ${hs.length} holes</span></div></section>`;
  };
  const t = golferTotals(g), n = flatFor(g).length;
  return `<div class="card classic-head">
      <label class="field">Golfer<select data-act="pickgolfer">${outing.golfers.map((x, i) => `<option value="${i}" ${i === gi ? "selected" : ""}>${esc(x.name)}</option>`).join("")}</select></label>
      <div class="classic-total"><b>${t.n ? t.s : "--"}</b> <span>${t.n ? toPar(t.s - t.p) : "E"}</span><small class="muted">${t.n} of ${n} holes</small></div>
      ${tees.length > 1 ? `<label class="check"><input type="checkbox" data-classic="mixed" ${g.mixed ? "checked" : ""}> Mixed tees</label>` : ""}
    </div>
    <p class="muted keys">Type a score and it jumps to the next hole. <b>Enter</b> / <b>↓</b> next hole · <b>↑</b> previous · <b>←</b> <b>→</b> across score, FIR, GIR, GG · <b>Space</b> ticks a box.</p>
    <div class="classic-wrap">${partsList().map(side).join("")}</div>
    ${g.savedAt && outing.golfers.length > 1 && gi < outing.golfers.length - 1 ? `<div class="notice">Saved. <button type="button" class="btn" data-act="nextgolfer">Next golfer: ${esc(outing.golfers[gi + 1].name)}</button></div>` : ""}`;
}
function classicMove(from, rowStep, colStep) {
  const all = [...document.querySelectorAll("#mode [data-col][data-row]")];
  const row = Number(from.dataset.row), col = Number(from.dataset.col);
  let target;
  if (rowStep) { const r = row + rowStep; target = all.find(i => Number(i.dataset.row) === r && Number(i.dataset.col) === col && !i.disabled) || all.find(i => Number(i.dataset.row) === r && i.dataset.col === "0"); }
  else { const cells = all.filter(i => Number(i.dataset.row) === row && !i.disabled); target = cells[cells.indexOf(from) + colStep]; }
  if (target) { target.focus(); target.select?.(); }
  return target;
}

// ---------- the same options under every layout: more holes, holes changed today, notes ----------
const exOpen = { cond: false, notes: false };
let exSel = "";
function applyCond(si, hole, par, yards, note) {
  if (!(par >= 3 && par <= 6)) { toast("Par must be 3 to 6."); return false; }
  for (const x of outing.golfers) {
    if (!segHoles(si, x).includes(hole)) continue;
    const b = segBase(si, x, hole), m = condMap(x, si);
    if (par === b.par && (yards ?? null) === (b.yards ?? null)) delete m[hole];
    else m[hole] = { par, yards, note: note || "Temporary change" };
    x.savedAt = null;
  }
  saveDraft(); return true;
}
function extrasHtml() {
  const all = segs(), multi = all.length > 1, g0 = outing.golfers[0];
  const more = `<div class="ex-row"><b>Played more holes?</b>${addOptions().map(o => `<button type="button" class="btn" data-act="segadd" data-course="${esc(o.course)}" data-plan="${o.plan}">+ ${esc(o.label)}</button>`).join("")}</div>
    ${multi ? `<ol class="ex-segs">${all.map((s, si) => { const tees = teesFor(s.course); return `<li><b>${si + 1}. ${esc(segLabel(si))}</b>${si > 0 && tees.length > 1 ? `<select data-act="segtees" data-seg="${si}" aria-label="Tees">${tees.map(t => `<option ${t === s.tees ? "selected" : ""}>${esc(t)}</option>`).join("")}</select>` : `<span class="muted">${esc(s.tees)}</span>`}<span class="segctl"><button type="button" data-act="segmove" data-seg="${si}" data-dir="-1" ${si === 0 ? "disabled" : ""} aria-label="Played earlier">▲</button><button type="button" data-act="segmove" data-seg="${si}" data-dir="1" ${si === all.length - 1 ? "disabled" : ""} aria-label="Played later">▼</button>${si > 0 ? `<button type="button" data-act="segdel" data-seg="${si}" aria-label="Remove ${esc(segLabel(si))}">×</button>` : ""}</span></li>`; }).join("")}</ol>` : ""}`;
  const changes = all.flatMap((_, si) => Object.entries(g0?.cond && si === 0 ? g0.cond : g0?.segCond?.[si - 1] || {}).map(([h, c]) => ({ si, h: Number(h), c })));
  const parts = partsList();
  if (!exSel || !parts.some(p => p.holes.some(h => `${p.si}:${h}` === exSel))) exSel = parts[0] ? `${parts[0].si}:${parts[0].holes[0]}` : "";
  const [ssi, sh] = exSel.split(":").map(Number), sm = g0 ? segMeta(ssi, g0, sh) : { par: 4 }, sc = g0 ? condMap(g0, ssi)[sh] : null;
  const cond = `<details class="ex" data-ex="cond" ${exOpen.cond ? "open" : ""}><summary>Holes played differently today${changes.length ? ` <span class="badge">${changes.length}</span>` : ""} <span class="muted">temporary tees, repairs</span></summary>
    ${changes.length ? `<ul class="ex-list">${changes.map(x => `<li><b>${multi ? `${x.si + 1}. ${esc(segLabel(x.si))} ` : ""}hole ${x.h}</b> par ${x.c.par}${x.c.yards ? `, ${x.c.yards} yds` : ""} · ${esc(x.c.note || "")} <button type="button" class="btn" data-act="exclear" data-seg="${x.si}" data-hole="${x.h}">Back to normal</button></li>`).join("")}</ul>` : ""}
    <div class="ex-form"><label>Hole<select id="ex-hole">${parts.map(p => `<optgroup label="${esc(partName(p))}">${p.holes.map(h => `<option value="${p.si}:${h}" ${`${p.si}:${h}` === exSel ? "selected" : ""}>Hole ${h} · par ${g0 ? segBase(p.si, g0, h).par : ""}</option>`).join("")}</optgroup>`).join("")}</select></label>
      <label>Par<input id="ex-par" type="number" min="3" max="6" value="${sm.par}"></label>
      <label>Yards<input id="ex-yds" type="number" min="1" max="1000" value="${sm.yards ?? ""}"></label>
      <label class="grow">Reason<input id="ex-note" maxlength="300" value="${esc(sc?.note || "Under repair")}"></label>
      <button type="button" class="btn primary" data-act="exapply">Apply to everyone</button></div></details>`;
  const withNotes = outing.golfers.filter(x => x.notes?.trim()).length;
  const notes = `<details class="ex" data-ex="notes" ${exOpen.notes ? "open" : ""}><summary>Notes${withNotes ? ` <span class="badge">${withNotes}</span>` : ""}</summary>
    ${outing.golfers.map((x, i) => `<label class="field">${esc(x.name)}<textarea data-note="${i}" rows="2" maxlength="2000">${esc(x.notes || "")}</textarea></label>`).join("")}</details>`;
  return `<section class="card extras">${more}${cond}${notes}</section>`;
}

document.addEventListener("paste", event => {
  if (mode !== "E" || event.target.id !== "kgrid") return;
  const g = outing.golfers[cursor.golfer]; if (!g) return;
  const nums = event.clipboardData.getData("text").split(/[\s,\t|]+/).filter(Boolean).flatMap(t => /^\d{2,}$/.test(t) ? t.split("") : [t]).map(Number);
  if (!nums.length) return; event.preventDefault();
  let si = cursor.seg, hs = segHoles(si, g), i = hs.indexOf(cursor.hole);
  for (const n of nums) {
    if (i >= hs.length) { si++; if (si >= segs().length) break; hs = segHoles(si, g); i = 0; }
    const h = hs[i]; if (n >= 1 && n <= segMeta(si, g, h).par + 3) { const sc = segScores(g, si); (sc[h] = sc[h] || {}).s = n; } i++;
  }
  g.savedAt = null; saveDraft(); kRender();
});
document.addEventListener("keydown", event => {
  if (mode !== "E" || event.target.id !== "kgrid") return;
  const g = outing.golfers[cursor.golfer]; if (!g) return;
  const si = cursor.seg, hole = cursor.hole, par = segMeta(si, g, hole).par, k = event.key, sc = segScores(g, si);
  const e = sc[hole] || (sc[hole] = {});
  if (/^[0-9]$/.test(k)) {
    event.preventDefault();
    const s = Number(k);
    if (s < 1 || s > par + 3) { const c = document.querySelector(".kc.cur"); if (c) { c.classList.remove("flash"); void c.offsetWidth; c.classList.add("flash"); } return; }
    e.s = s; g.savedAt = null; saveDraft(); kAdvance(); kRender(); return;
  }
  const lk = k.toLowerCase();
  if (lk === "f" || lk === "g" || lk === "s") {
    event.preventDefault();
    if (!g.track) { g.track = true; renderSetup(); }
    if (lk === "f" && par !== 3) e.f = !e.f;
    if (lk === "g") e.g = e.g === "gir" ? null : "gir";
    if (lk === "s" && par !== 3) e.g = e.g === "sgir" ? null : "sgir";
    g.savedAt = null; saveDraft(); kRender(); return;
  }
  const hs = segHoles(si, g), i = hs.indexOf(hole);
  if (k === "ArrowRight") { if (i < hs.length - 1) cursor.hole = hs[i + 1]; else if (si < segs().length - 1) { cursor.seg++; cursor.hole = segHoles(cursor.seg, g)[0]; } }
  else if (k === "ArrowLeft") { if (i > 0) cursor.hole = hs[i - 1]; else if (si > 0) { cursor.seg--; cursor.hole = segHoles(cursor.seg, g).at(-1); } }
  else if (k === "ArrowDown") { if (cursor.golfer < outing.golfers.length - 1) cursor.golfer++; }
  else if (k === "ArrowUp") { if (cursor.golfer > 0) cursor.golfer--; }
  else if (k === "Enter") { if (cursor.golfer < outing.golfers.length - 1) { cursor.golfer++; cursor.seg = 0; cursor.hole = segHoles(0, outing.golfers[cursor.golfer])[0]; } else toast("Last golfer. Press Save when you're done."); }
  else if (k === "Backspace" || k === "Delete") { delete sc[hole]; g.savedAt = null; saveDraft(); }
  else return;
  event.preventDefault(); kRender();
});

function renderMode() {
  document.querySelectorAll(".mode-tabs button").forEach(b => b.setAttribute("aria-selected", String(b.dataset.mode === mode)));
  document.body.classList.toggle("wide", mode === "E");
  const blocker = needSetup();
  kNeed = 0;
  $("#mode").innerHTML = blocker || ({ K: modeK, C: modeC, E: modeE, F: modeF }[mode] || modeE)() + extrasHtml();
  // Size the page to the card: wide enough for 27 holes, no wider than needed for 18.
  // Before golfers are added there's no card yet; size for the course's holes anyway so the page doesn't jump.
  if (mode === "E" && !kNeed) {
    const parts = segs().flatMap((s, si) => { const n = segLayout(si).map(h => h.hole).filter(h => si === 0 || s.plan === "18" || (s.plan === "front" ? h <= 9 : h >= 10)).length || (si === 0 ? 18 : 0); return n > 9 ? [9, n - 9] : n ? [n] : []; });
    kNeed = 150 + 64 + parts.reduce((t, n) => t + n * 56 + (parts.length > 1 ? 64 : 0), 0);
  }
  $("main").style.maxWidth = mode === "E" && kNeed ? `min(calc(100vw - 16px), ${Math.max(1100, kNeed + 34)}px)` : "";
  renderSummary();
}
function dupKey(g) { return `${outing.date}|${outing.course}|${g.name}`; }
function dupMessages(g) {
  if (!data || g.dupOk === dupKey(g)) return [];
  return segs().flatMap((s, si) => {
    const info = si === 0 ? g : segInfo(g, si);
    if (info.revision || !s.course) return [];
    const scores = Object.fromEntries(Object.entries(segScores(g, si)).map(([h, e]) => [h, e?.s]));
    if (!Object.values(scores).some(Boolean)) return []; // nothing entered on this part yet
    // Rounds saved from this same card (other parts of the day) are not duplicates.
    const own = new Set([g.id, ...(g.segInfo || []).map(x => x?.id)].filter(Boolean));
    return findDuplicates(data, { player: g.name, course: s.course, date: outing.date, scores, id: info.id }).filter(d => !own.has(d.round.id)).map(d =>
      d.why === "date" ? `${g.name} already has a round saved at ${s.course} on ${fmtDate(outing.date)} (${d.round.score}).`
        : `${g.name}'s first ${d.n} holes on ${shortName(s.course)} match the round saved on ${fmtDate(d.round.date)} (${d.round.score}).`);
  });
}
function renderDup() {
  const el = $("#dupwarn"); if (!el) return;
  const msgs = outing.golfers.flatMap(dupMessages);
  el.hidden = !msgs.length;
  if (msgs.length) el.innerHTML = `<b>This may already be entered</b>${msgs.map(esc).join("<br>")}<br><button type="button" data-act="dupok">Not a duplicate, keep going</button>`;
}
function renderSummary() {
  renderDup();
  const lab = g => golferTotals(g).label;
  $("#summary").innerHTML = outing.golfers.map(g => `<span><b>${esc(g.name)}</b> ${esc(lab(g))}${g.savedAt ? " ✓" : ""}</span>`).join("") || `<span class="muted">Drafts save on this device automatically.</span>`;
}

// ---------- events ----------
function nextHoleFor(g, hole) { const hs = planHoles(g); const i = hs.indexOf(hole); return hs[i + 1]; }
document.addEventListener("click", async event => {
  const el = event.target.closest("[data-act]"); if (!el) return;
  const act = el.dataset.act, gi = Number(el.dataset.g), hole = Number(el.dataset.hole), g = outing.golfers[gi];
  if (act === "hole") { cursor.hole = hole; if (!Number.isNaN(gi)) cursor.golfer = gi; renderMode(); }
  if (act === "score") {
    if (!setScore(g, hole, Number(el.dataset.s))) return;
    if (mode === "A") { const n = nextHoleFor(g, hole); if (n) cursor.hole = n; else toast(`${g.name} is done: ${totals(g).label}.`); }
    if (mode === "B" && outing.golfers.every(x => !planHoles(x).includes(hole) || x.scores[hole]?.s)) {
      renderMode(); const hs = allHoles(); const n = hs[hs.indexOf(hole) + 1];
      setTimeout(() => { if (n && cursor.hole === hole) { cursor.hole = n; renderMode(); } else if (!n) toast("All holes in. Press Save rounds."); }, 350); return;
    }
    renderMode();
  }
  if (act === "mark") { toggleMark(g, hole, el.dataset.m); renderMode(); }
  if (act === "clear") { delete g.scores[hole]; saveDraft(); renderMode(); }
  if (act === "cell") { cursor.golfer = gi; cursor.seg = Number(el.dataset.seg) || 0; cursor.hole = hole; renderMode(); }
  if (act === "kcell") { cursor.seg = Number(el.dataset.seg) || 0; cursor.golfer = gi; cursor.hole = hole; kRender(); }
  if (act === "segadd") addSeg(el.dataset.course, el.dataset.plan);
  if (act === "kpar") { const si = Number(el.dataset.seg); kedit = kedit?.si === si && kedit.hole === hole ? null : { si, hole }; renderMode(); $("#ke-par")?.focus(); }
  if (act === "kecancel") { kedit = null; kRender(); }
  if (act === "keclear" && kedit) { for (const x of outing.golfers) { delete condMap(x, kedit.si)[kedit.hole]; x.savedAt = null; } kedit = null; saveDraft(); kRender(); }
  if (act === "keapply" && kedit) {
    const yv = $("#ke-yds").value.trim();
    if (applyCond(kedit.si, kedit.hole, Number($("#ke-par").value), yv ? Number(yv) : null, $("#ke-note").value.trim())) { kedit = null; kRender(); }
  }
  if (act === "exapply") {
    const [si, h] = ($("#ex-hole")?.value || "").split(":").map(Number), yv = $("#ex-yds").value.trim();
    if (applyCond(si, h, Number($("#ex-par").value), yv ? Number(yv) : null, $("#ex-note").value.trim())) { renderMode(); toast(`Hole ${h} changed for everyone.`); }
  }
  if (act === "exclear") { const si = Number(el.dataset.seg); for (const x of outing.golfers) { delete condMap(x, si)[hole]; x.savedAt = null; } saveDraft(); renderMode(); }
  if (act === "kpgolfer") { cursor.golfer = gi; cursor.hole = null; kp.at = ""; renderMode(); }
  if (act === "kphole") { cursor.seg = Number(el.dataset.seg) || 0; cursor.hole = hole; renderMode(); }
  if (act === "kptog") {
    const m = el.dataset.m, x = outing.golfers[cursor.golfer];
    if (m === "f") kp.f = !kp.f; else { const v = m === "sg" ? "sgir" : "gir"; kp.g = kp.g === v ? null : v; }
    const e = scoreAt(x, cursor.seg, cursor.hole); // already scored: change the marks right away
    if (e?.s) { e.f = kp.f && segMeta(cursor.seg, x, cursor.hole).par !== 3; e.g = kp.g; x.track = true; x.savedAt = null; saveDraft(); }
    renderMode();
  }
  if (act === "kpscore") {
    const x = outing.golfers[cursor.golfer], si = cursor.seg, h = cursor.hole, par = segMeta(si, x, h).par;
    if (!setScoreAt(x, si, h, Number(el.dataset.s))) return;
    const e = scoreAt(x, si, h); e.f = kp.f && par !== 3; e.g = par === 3 && kp.g === "sgir" ? null : kp.g; if (e.f || e.g) x.track = true; saveDraft();
    kp.at = ""; kpMove(1); renderMode(); followCursor();
  }
  if (act === "kpback") { kp.at = ""; kpMove(-1); renderMode(); followCursor(); }
  if (act === "kpnext") { kp.at = ""; kpMove(1); renderMode(); followCursor(); }
  if (act === "kpclear") { const x = outing.golfers[cursor.golfer]; delete segScores(x, cursor.seg)[cursor.hole]; x.savedAt = null; kp.at = ""; saveDraft(); renderMode(); }
  if (act === "nextgolfer") { cursor.golfer = Math.min(cursor.golfer + 1, outing.golfers.length - 1); renderMode(); scrollTo({ top: $("#mode").offsetTop - 10, behavior: "smooth" }); }
  if (act === "segmove") swapSeg(Number(el.dataset.seg), Number(el.dataset.seg) + Number(el.dataset.dir));
  if (act === "segdel") removeSeg(Number(el.dataset.seg));
  if (act === "dupok") { for (const x of outing.golfers) if (dupMessages(x).length) x.dupOk = dupKey(x); saveDraft(); }
  if (act === "dir") { cursor.down = el.dataset.down === "1"; renderMode(); }
  if (act === "key") keypad(el.dataset.k);
  if (act === "gremove") { const i = Number(el.closest(".golfer-chip").dataset.i); const x = outing.golfers[i]; if (Object.keys(x.scores).length && !await ask(`Remove ${x.name} and the scores entered for them?`)) return; outing.golfers.splice(i, 1); saveDraft(); renderSetup(); renderMode(); }
  if (act === "parse") { const t = $("#quick-text").value; store.set("golfQuickText", t); scanRows = parseQuick(t); renderMode(); }
  if (act === "apply" && scanRows) { applyQuick(scanRows); scanRows = null; mode = "C"; store.set("golfEntryMode", mode); renderMode(); }
});
document.addEventListener("keydown", event => {
  if (mode !== "C" || event.target.closest("input, textarea, select")) return;
  if (/^[1-9]$/.test(event.key)) { keypad(event.key); event.preventDefault(); }
  else if (event.key === "f" || event.key === "g") { keypad(event.key); event.preventDefault(); }
  else if (event.key === "s") { keypad("sg"); event.preventDefault(); }
  else if (event.key === "Backspace") { keypad("del"); event.preventDefault(); }
});
// Desk grid (E)
function parseCell(v) { const m = String(v).trim().match(/^(\d)(f)?(gg|g)?$/i); return m ? { s: Number(m[1]), f: Boolean(m[2]), g: m[3] ? (m[3].toLowerCase() === "gg" ? "sgir" : "gir") : null } : null; }
document.addEventListener("input", event => {
  const input = event.target;
  if (input.closest(".desk")) {
    const g = outing.golfers[Number(input.dataset.g)], hole = Number(input.dataset.hole), par = holeMeta(g, hole).par;
    const v = input.value.trim();
    if (!v) { delete g.scores[hole]; saveDraft(); input.className = "r-blank"; return; }
    const p = parseCell(v);
    if (!p) return;
    if (p.s > par + 3) { toast(`Max is ${par + 3} on a par ${par}.`); return; }
    g.scores[hole] = { s: p.s, f: p.f && par !== 3, g: p.g };
    if ((p.f || p.g) && !g.track) g.track = true;
    saveDraft();
    input.className = cls(p.s, par);
    if (/^\d$/.test(v)) focusDesk(input, 1);
  }
  if (input.id === "quick-text") store.set("golfQuickText", input.value);
});
document.addEventListener("keydown", event => {
  const input = event.target; if (!input.closest?.(".desk")) return;
  const wasFresh = input.dataset.fresh === "1";
  if (!/^[fg]$/i.test(event.key)) input.dataset.fresh = "";
  if (/^[fg]$/i.test(event.key) && (!input.value || wasFresh)) {
    // f / g typed right after a score jumped here: mark the box that was just filled.
    event.preventDefault();
    const row = [...document.querySelectorAll(`.desk input[data-g="${input.dataset.g}"]`)];
    const prev = row[row.indexOf(input) - 1]; if (!prev?.value) return;
    const g = outing.golfers[Number(prev.dataset.g)], hole = Number(prev.dataset.hole);
    if (!g.track) g.track = true;
    const k = event.key.toLowerCase();
    toggleMark(g, hole, k === "g" && g.scores[hole]?.g === "gir" ? "sg" : k);
    const e = g.scores[hole]; prev.value = `${e.s}${e.f ? "f" : ""}${e.g === "gir" ? "g" : e.g === "sgir" ? "gg" : ""}`;
    prev.className = cls(e.s, holeMeta(g, hole).par);
    return;
  }
  if (event.key === "Enter") { event.preventDefault(); const next = document.querySelector(`.desk input[data-g="${Number(input.dataset.g) + 1}"]`); if (next) next.focus(); else { renderMode(); toast("Last golfer. Press Save rounds when you're done."); } }
  if (event.key === "ArrowRight" && input.selectionStart === input.value.length) focusDesk(input, 1);
  if (event.key === "ArrowLeft" && input.selectionStart === 0) focusDesk(input, -1);
  if (event.key === "ArrowDown") document.querySelector(`.desk input[data-g="${Number(input.dataset.g) + 1}"][data-hole="${input.dataset.hole}"]`)?.focus();
  if (event.key === "ArrowUp") document.querySelector(`.desk input[data-g="${Number(input.dataset.g) - 1}"][data-hole="${input.dataset.hole}"]`)?.focus();
});
document.addEventListener("focusin", event => { if (event.target.closest?.(".desk")) event.target.select(); });
document.addEventListener("focusout", event => { if (event.target.closest?.(".desk") && !event.relatedTarget?.closest?.(".desk")) renderSummary(); });
document.addEventListener("paste", event => {
  const input = event.target; if (!input.closest?.(".desk")) return;
  const tokens = event.clipboardData.getData("text").split(/[\s,\t|]+/).filter(Boolean).flatMap(t => /^\d{2,}$/.test(t) ? t.split("") : [t]);
  if (tokens.length < 2) return;
  event.preventDefault();
  const g = outing.golfers[Number(input.dataset.g)];
  const hs = planHoles(g); let i = hs.indexOf(Number(input.dataset.hole));
  for (const t of tokens) { const hole = hs[i++]; if (!hole) break; const p = parseCell(t); if (p && p.s <= holeMeta(g, hole).par + 3) g.scores[hole] = { s: p.s, f: p.f, g: p.g }; }
  saveDraft(); renderMode();
});
function focusDesk(input, step) {
  const all = [...document.querySelectorAll(`.desk input[data-g="${input.dataset.g}"]`)];
  const next = all[all.indexOf(input) + step];
  if (next) { next.dataset.fresh = step > 0 ? "1" : ""; next.focus(); next.select(); } else if (step > 0) document.querySelector(`.desk input[data-g="${Number(input.dataset.g) + 1}"]`)?.focus();
}

document.addEventListener("change", event => {
  const el = event.target;
  if (el.id === "scan-file" && el.files.length) scanFiles(el.files);
  const chip = el.closest(".golfer-chip"); if (!chip) return;
  const g = outing.golfers[Number(chip.dataset.i)];
  if (el.dataset.act === "gtees") g.tees = el.value === outing.tees ? "" : el.value;
  if (el.dataset.act === "ground") g.round = Math.max(1, Math.min(10, Number(el.value) || 1));
  if (el.dataset.act === "gtrack") g.track = el.checked;
  saveDraft(); renderMode();
});
document.addEventListener("click", event => {
  const el = event.target.closest("[data-act=pickgolfer]"); if (el) return;
});
$("#mode").addEventListener("change", event => { if (event.target.dataset.act === "segtees") { outing.segs[Number(event.target.dataset.seg) - 1].tees = event.target.value; saveDraft(); kRender(); return; } if (event.target.dataset.act === "pickgolfer") { cursor.golfer = Number(event.target.value); cursor.hole = null; renderMode(); } });
document.querySelector(".mode-tabs").addEventListener("click", event => { const b = event.target.closest("[data-mode]"); if (!b) return; mode = b.dataset.mode; store.set("golfEntryMode", mode); renderMode(); });

$("#date").addEventListener("change", e => { outing.date = e.target.value; saveDraft(); renderDateSaved(); renderDup(); });
$("#course").addEventListener("change", e => {
  const value = e.target.value.trim();
  const match = data?.courses.find(c => c.name.toLowerCase() === value.toLowerCase());
  outing.course = match ? match.name : value;
  const tees = teesFor(outing.course);
  outing.tees = tees.includes(outing.tees) ? outing.tees : lastTees(outing.course) || tees[0] || "";
  for (const g of outing.golfers) if (!tees.includes(g.tees)) g.tees = "";
  saveDraft(); renderSetup(); renderMode();
});
$("#tees").addEventListener("change", e => { outing.tees = e.target.value; saveDraft(); renderSetup(); renderMode(); });
$("#golfer-input").addEventListener("keydown", async e => {
  if (e.key === "ArrowDown") { e.preventDefault(); moveSuggest(1); return; }
  if (e.key === "ArrowUp") { e.preventDefault(); moveSuggest(-1); return; }
  if (e.key === "Escape") { closeSuggest(); return; }
  if (e.key === "Enter") {
    e.preventDefault();
    const pick = suggestState.open && suggestState.active >= 0 ? suggestState.items[suggestState.active] : null;
    if (pick) { pickSuggest(pick); return; }
    await addGolfers(e.target.value); e.target.value = ""; closeSuggest(); golferHint();
  }
});
$("#golfer-input").addEventListener("focus", () => { if ($("#golfer-input").value.trim()) renderSuggest(false); });
$("#golfer-input").addEventListener("blur", () => setTimeout(closeSuggest, 150));
$("#golfer-toggle")?.addEventListener("mousedown", e => e.preventDefault());
$("#golfer-toggle")?.addEventListener("click", () => { if (suggestState.open) closeSuggest(); else renderSuggest(true); $("#golfer-input").focus(); });
$("#golfer-suggest")?.addEventListener("mousedown", e => e.preventDefault());
$("#golfer-suggest")?.addEventListener("click", e => { const li = e.target.closest("li[data-name]"); if (li) pickSuggest(li.dataset.name); });
$("#golfer-input").addEventListener("input", golferHint);
$("#golfer-hint")?.addEventListener("click", e => { const b = e.target.closest("[data-near]"); if (b) { $("#golfer-input").value = b.dataset.near; golferHint(); $("#golfer-input").focus(); } });
$("#add-golfer").addEventListener("click", async () => { await addGolfers($("#golfer-input").value); $("#golfer-input").value = ""; closeSuggest(); golferHint(); });
$("#golfer-picks").addEventListener("click", async e => {
  const b = e.target.closest("[data-pick]"); if (!b) return;
  const name = b.dataset.pick, i = outing.golfers.findIndex(g => g.name.toLowerCase() === name.toLowerCase());
  if (i < 0) return addGolfers(name);
  const g = outing.golfers[i];
  if (Object.keys(g.scores || {}).length && !await ask(`Remove ${g.name} and their entered scores from this outing?`)) return;
  outing.golfers.splice(i, 1); saveDraft(); renderSetup(); renderMode();
});
$("#edit-setup").addEventListener("click", () => { outing.setupOpen = true; saveDraft(); renderSetup(); });
$("#new-round").addEventListener("click", () => $("#new-outing").click());
$("#new-round-bar").addEventListener("click", () => $("#new-outing").click());
$("#new-outing").addEventListener("click", async () => {
  const unsaved = outing.golfers.some(g => g.dirty !== false && Object.keys(g.scores).length && !g.savedAt);
  if (unsaved && !await ask("Start over? Unsaved scores on this device will be cleared.")) return;
  const keep = { course: outing.course, tees: outing.tees };
  outing = { ...freshOuting(), ...keep, segs: [], setupOpen: true }; cursor.hole = null; cursor.golfer = 0; scanRows = null; store.del("golfQuickText"); $("#status").textContent = ""; saveDraft(); renderSetup(); renderMode(); scrollTo({ top: 0, behavior: "smooth" });
});
function lastTees(course) { const r = data?.rounds.filter(x => x.course === course && x.player === "Jim").at(-1); return r?.holes[0]?.tees; }

// ---------- saving ----------
function getKey() {
  const saved = store.get(KEY_KEY); if (saved) return Promise.resolve(saved);
  const dialog = $("#key-dialog");
  return new Promise(resolve => {
    $("#key-input").value = "";
    dialog.onclose = () => { const v = $("#key-input").value.trim(); if (dialog.returnValue === "ok" && v) { store.set(KEY_KEY, v); resolve(v); } else resolve(null); };
    dialog.showModal();
  });
}
function buildRounds() {
  const all = segs();
  // Note the day's order only for parts somebody actually scored.
  const played = all.map((_, si) => si).filter(si => outing.golfers.some(g => Object.values(segScores(g, si)).some(e => e?.s)));
  const order = played.length > 1 ? `${played.reduce((n, si) => n + Math.max(...outing.golfers.map(g => segHoles(si, g).filter(h => segScores(g, si)[h]?.s).length)), 0)} holes: ${played.map(si => segLabel(si)).join(" → ")}` : "";
  return outing.golfers.flatMap(g => { const track = g.track && all.some((_, si) => Object.values(segScores(g, si)).some(e => e?.f || e?.g === "gir" || e?.g === "sgir")); return all.map((s, si) => {
    const sc = segScores(g, si);
    const holes = segHoles(si, g).filter(h => sc[h]?.s).map(h => {
      const e = sc[h], par = segMeta(si, g, h).par;
      let extra = {};
      const c = condMap(g, si)[h], base = segBase(si, g, h);
      if (c && ((c.par ?? base.par) !== base.par || (c.yards !== undefined && c.yards !== base.yards))) extra = { par: c.par ?? base.par, length: c.yards === undefined ? base.yards ?? null : c.yards, condition_note: c.note || "Temporary change" };
      return { hole: h, tees: si === 0 ? holeTees(g, h) : s.tees, score: e.s, fir: track && par !== 3 ? Boolean(e.f) : null, green: track ? (e.g || "miss") : null, ...extra };
    });
    const info = si === 0 ? g : segInfo(g, si);
    // Round number: next free number for this golfer, course and day (ignoring rounds saved from this card).
    const own = new Set([g.id, ...(g.segInfo || []).map(x => x?.id)].filter(Boolean));
    const taken = (data?.rounds || []).filter(r => r.date === outing.date && r.course === s.course && r.player.toLowerCase() === g.name.toLowerCase() && !own.has(r.id)).map(r => r.roundNumber || 1);
    const round = (taken.length ? Math.max(...taken) + 1 : 1) + all.slice(0, si).filter(x => x.course === s.course).length;
    const notes = [g.notes || "", order].filter(Boolean).join(" · ");
    return { golfer: g, si, expected: segHoles(si, g).length, par: h => segMeta(si, g, h).par, payload: { id: info.id, revision: info.revision, played_on: outing.date, player: g.name, course: s.course, round_number: round, notes, holes } };
  }); }).filter(r => r.payload.holes.length);
}
$("#save").addEventListener("click", async () => {
  const status = $("#status");
  const rounds = buildRounds();
  if (!outing.course || !rounds.length) { status.textContent = "Nothing to save yet."; return; }
  const fullNine = hs => { const set = new Set(hs.map(h => h.hole)); const nine = a => [...Array(9)].every((_, i) => set.has(a + i)); return hs.length === 9 && (nine(1) || nine(10)); };
  const partial = rounds.filter(r => r.payload.holes.length < r.expected && !fullNine(r.payload.holes)).map(r => `${r.golfer.name} ${shortName(r.payload.course)} (${r.payload.holes.length} holes)`);
  if (partial.length && !await ask(`Save partial rounds for ${partial.join(", ")}?`)) return;
  const eagles = rounds.flatMap(r => r.payload.holes.filter(h => h.score <= r.par(h.hole) - 2).map(h => `${r.golfer.name} ${h.score} on hole ${h.hole}`));
  if (eagles.length && !await ask(`Double-check: eagle or better for ${eagles.join(", ")}. Save?`)) return;
  const key = await getKey(); if (!key) return;
  status.textContent = `Saving ${rounds.length} round${rounds.length > 1 ? "s" : ""}…`;
  $("#save").disabled = true;
  try {
    const res = await fetch(`${API}/rounds`, { method: "POST", headers: { "Content-Type": "application/json", "X-Golf-Key": key }, body: JSON.stringify({ rounds: rounds.map(r => r.payload) }) });
    const body = await res.json().catch(() => ({}));
    if (res.status === 401) { store.del(KEY_KEY); throw new Error("Wrong passcode. Try saving again."); }
    if (!res.ok) throw new Error(body.details?.length ? body.details.map(d => d.error).join(" · ") : body.error || `HTTP ${res.status}`);
    noteSaved(body.saved.map(x => x.id));
    for (const saved of body.saved) for (const g of outing.golfers) {
      if (g.id === saved.id) { g.revision = saved.revision; g.savedAt = new Date().toISOString(); }
      (g.segInfo || []).forEach(x => { if (x?.id === saved.id) { x.revision = saved.revision; g.savedAt = new Date().toISOString(); } });
    }
    saveDraft();
    status.textContent = `Saved ${body.saved.length} round${body.saved.length > 1 ? "s" : ""}. You can keep editing; saving again updates them. For another course or day, tap New round.`;
    toast("Saved ✓");
    loadData({ fresh: true }).then(d => { data = d; renderDateSaved(); renderRecent(); }).catch(() => {});
  } catch (e) {
    status.textContent = navigator.onLine ? e.message : "You're offline. Scores are kept on this device; press Save again when you have signal.";
  } finally { $("#save").disabled = false; }
});

// ---------- recent rounds, newest date played first; one saved in the last 10 minutes stays on top so you can see it went in ----------
// The scores feed doesn't say when a round was saved. saved-times.json has the times up to Dec 28, 2026; saves made on this device are noted here.
// Anything else typed in on the site (its id is a random "4" one, imported rounds have "5") was saved later on another device, so it goes on top without a time.
const SAVED_KEY = "golfSavedTimes.v1", savedBefore = new Map();
let recentAll = false;
const savedHere = () => { try { return JSON.parse(store.get(SAVED_KEY) || "{}"); } catch { return {}; } };
function noteSaved(ids) { const now = new Date().toISOString(), m = { ...savedHere(), ...Object.fromEntries(ids.map(id => [id, now])) }; store.set(SAVED_KEY, JSON.stringify(Object.fromEntries(Object.entries(m).sort((a, b) => b[1].localeCompare(a[1])).slice(0, 400)))); }
function renderRecent() {
  const el = $("#recent"); if (!data || !savedBefore.size) { el.hidden = true; return; }
  const here = savedHere(), days = new Map();
  for (const r of data.rounds) {
    const typed = r.id[14] === "4"; // entered on this site; the rest came over from the old sheet, so there's no saved time
    const at = here[r.id] || r.savedAt || savedBefore.get(r.id) || "", k = `${r.date}|${r.course}`;
    if (!days.has(k)) days.set(k, { date: r.date, course: r.course, at: "", other: false, who: new Map() });
    const d = days.get(k); if (at > d.at) d.at = at; if (typed && !at) d.other = true;
    if (!d.who.has(r.player)) d.who.set(r.player, []); d.who.get(r.player).push(r);
  }
  const fresh = d => Boolean(d.at) && Date.now() - new Date(d.at) < 600000;
  const list = [...days.values()].sort((a, b) => (fresh(b) - fresh(a)) || b.date.localeCompare(a.date) || b.at.localeCompare(a.at) || a.course.localeCompare(b.course));
  const when = d => { if (d.other) return "saved on another device"; if (!d.at) return ""; if (fresh(d)) return `<span class="just">✓ just saved</span>`; return `saved ${new Date(d.at).toLocaleString("en-US", { timeZone: "America/New_York", month: "short", day: "numeric", hour: "numeric", minute: "2-digit" })}`; };
  const few = matchMedia("(max-width: 700px)").matches ? 1 : 3; // keep it short on phones
  el.innerHTML = `<h2>Recent rounds</h2><ul>${list.slice(0, recentAll ? 15 : few).map(d => `<li><div><b>${esc(d.course)}</b> · ${fmtDate(d.date)} <small>${when(d)}</small></div><div class="rs">${[...d.who].sort((a, b) => a[0].localeCompare(b[0])).map(([p, rs]) => `<span>${esc(p)} <b>${rs.sort((a, b) => a.roundNumber - b.roundNumber).map(r => r.score + (r.count < 18 ? `<i> (${r.count} holes)</i>` : "")).join(" + ")}</b></span>`).join("")}</div></li>`).join("")}</ul>${list.length > few ? `<button type="button" class="more-rounds" id="recent-more" aria-expanded="${recentAll}">${recentAll ? "Show fewer" : "Show more"}</button>` : ""}`;
  el.hidden = !list.length;
}
$("#recent").addEventListener("click", e => { if (e.target.id === "recent-more") { recentAll = !recentAll; renderRecent(); } });
fetch("saved-times.json").then(r => r.json()).then(list => { for (const [at, ids] of list) for (const id of ids) savedBefore.set(id, at); renderRecent(); }).catch(() => {});
// The number pad sits right on top of the save bar, however tall the bar is.
new ResizeObserver(() => document.documentElement.style.setProperty("--save-h", `${$(".save-bar").offsetHeight}px`)).observe($(".save-bar"));

let toastTimer;
function toast(message) {
  let el = document.querySelector(".toast"); if (!el) { el = document.createElement("div"); el.className = "toast"; el.setAttribute("role", "status"); document.body.append(el); }
  el.textContent = message; clearTimeout(toastTimer); toastTimer = setTimeout(() => el.remove(), 2600);
}
function fillLists() {
  $("#player-list").innerHTML = data.players.map(p => `<option value="${esc(p)}">`).join("");
}

(async function start() {
  try { const draft = JSON.parse(store.get(DRAFT_KEY) || "null"); if (draft?.golfers) outing = draft; } catch {}
  const cached = cachedData();
  if (cached) { data = expand(cached); fillLists(); }
  renderSetup(); renderMode();
  try { data = await loadData(); fillLists(); renderSetup(); renderMode(); renderRecent(); if (data.offline) $("#status").textContent = "Offline: using the last downloaded course list."; }
  catch { $("#status").textContent = "Couldn't reach the golf database. Check your connection."; }
})();

// ---------- Classic scorecard events ----------
function rerenderFocus(gi, si, hole, col) {
  renderMode();
  const el = document.querySelector(`#mode [data-cg="${gi}"][data-seg="${si}"][data-hole="${hole}"][data-col="${col}"]`);
  if (el) { el.focus(); el.select?.(); }
}
$("#mode").addEventListener("input", event => {
  const el = event.target;
  if (el.dataset.note !== undefined) { const x = outing.golfers[Number(el.dataset.note)]; if (x) { x.notes = el.value; x.savedAt = null; saveDraft(); } return; }
  if (mode !== "F" || !el.classList.contains("classic-score")) return;
  const gi = Number(el.dataset.cg), g = outing.golfers[gi], si = Number(el.dataset.seg) || 0, hole = Number(el.dataset.hole);
  const v = el.value.trim();
  if (!v) { const e = segScores(g, si)[hole]; if (e) delete e.s; g.savedAt = null; saveDraft(); el.className = "classic-score r-blank"; renderSummary(); return; }
  if (!/^[1-9]$/.test(v)) { el.value = ""; return; }
  if (!setScoreAt(g, si, hole, Number(v))) { el.value = ""; return; }
  const f = flatFor(g), i = f.findIndex(x => samePos(x, si, hole)), n = f[i + 1] || f[i];
  rerenderFocus(gi, n.si, n.h, 0);
});
$("#mode").addEventListener("change", async event => {
  const el = event.target;
  if (el.id === "ex-hole") { exSel = el.value; renderMode(); return; }
  if (mode !== "F") return;
  const gi = Number(el.dataset.cg), g = outing.golfers[Number.isNaN(gi) ? cursor.golfer : gi], si = Number(el.dataset.seg) || 0, hole = Number(el.dataset.hole);
  if (el.dataset.stat) {
    const sc = segScores(g, si), e = sc[hole] || (sc[hole] = {});
    if (el.dataset.stat === "f") e.f = el.checked;
    if (el.dataset.stat === "g") e.g = el.checked ? "gir" : null;   // Green and Super green are one or the other
    if (el.dataset.stat === "sg") e.g = el.checked ? "sgir" : null;
    g.track = true; g.savedAt = null; saveDraft(); rerenderFocus(gi, si, hole, Number(el.dataset.col));
  }
  if (el.dataset.holeTees) { g.holeTees = g.holeTees || {}; if (el.value === (g.tees || outing.tees)) delete g.holeTees[hole]; else g.holeTees[hole] = el.value; g.savedAt = null; saveDraft(); renderMode(); }
  const golfer = outing.golfers[cursor.golfer];
  if (el.dataset.classic === "mixed") { golfer.mixed = el.checked; if (!el.checked) golfer.holeTees = {}; saveDraft(); renderMode(); }
});
$("#mode").addEventListener("keydown", event => {
  const el = event.target; if (mode !== "F" || !el.dataset.col) return;
  const isText = el.classList.contains("classic-score");
  if (event.key === "Enter" || event.key === "ArrowDown") { event.preventDefault(); classicMove(el, 1, 0); }
  else if (event.key === "ArrowUp") { event.preventDefault(); classicMove(el, -1, 0); }
  else if (event.key === "ArrowRight" && (!isText || el.selectionEnd === el.value.length)) { event.preventDefault(); classicMove(el, 0, 1); }
  else if (event.key === "ArrowLeft" && (!isText || el.selectionStart === 0)) { event.preventDefault(); classicMove(el, 0, -1); }
  else if (event.key === "Backspace" && isText && !el.value) { event.preventDefault(); const prev = classicMove(el, -1, 0); if (prev) prev.select(); }
});
$("#mode").addEventListener("focusin", event => { if (mode === "F" && event.target.classList?.contains("classic-score")) event.target.select(); });
// keep the option panels open across redraws
document.addEventListener("toggle", event => { const k = event.target?.dataset?.ex; if (k) exOpen[k] = event.target.open; }, true);
document.addEventListener("click", event => { const sum = event.target.closest?.("details[data-ex] > summary"); if (sum) exOpen[sum.parentElement.dataset.ex] = !sum.parentElement.open; }, true);
