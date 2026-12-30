import { rememberCourse, loadData, cachedData, expand, resultName, RESULTS, toPar, esc, fmtDate } from "./golf-data.js?v=20261229r";
import { esriTile, wantsSummer, choosePhotos, photoDates, summerSet, nativeZoom } from "./photos.js?v=20261229f";
import { drawHolePicture } from "./hole-pic.js?v=20261229c";
import { withPublished } from "./hole-lines.js?v=20261229p";
import { makeGolferViews } from "./golfer.js?v=20261229ze";

const $ = s => document.querySelector(s);
const COLORS = { eagle: "var(--eagle)", birdie: "var(--birdie)", par: "#7f9c8a", bogey: "#e9b679", double: "var(--double)", triple: "var(--triple)" };
const LABEL = { eagle: "Eagle", birdie: "Birdie", par: "Par", bogey: "Bogey", double: "Double", triple: "Triple" };
const VIEWS = [["me", "My stats"], ["best", "The best"], ["handicaps", "Handicaps"], ["trophies", "Trophy room"], ["course", "Course"]];
const MORE = [["overview", "Group overview"], ["rounds", "All rounds"], ["holes", "Holes"], ["years", "Years"], ["golfers", "Golfers"], ["map", "Map"]];
let D = null;
const state = { view: "me", player: "", year: "", course: "", window: "", me: "", span: "" };
// Whose stats this device shows on My stats: picked once, then remembered. Jim's own devices start on Jim.
const ME_KEY = "golfMe.v1";
const remembered = () => { try { return localStorage.getItem(ME_KEY) || (localStorage.getItem("golfEntryKey") ? "Jim" : ""); } catch { return ""; } };

// ---------- filters ----------
function readHash() {
  const p = new URLSearchParams(location.hash.slice(1));
  for (const k of Object.keys(state)) if (p.has(k)) state[k] = p.get(k);
  if (!p.has("view")) { state.view = "me"; if (p.get("player") && !p.has("me")) state.me = p.get("player"); }
  if (!state.me) state.me = remembered();
}
function writeHash() {
  const p = new URLSearchParams(); for (const [k, v] of Object.entries(state)) if (v && !(k === "view" && v === "me") && !((k === "me" || k === "span") && state.view !== "me")) p.set(k, v);
  history.replaceState(null, "", `#${p}`);
}
const complexOf = course => D.courseInfo.get(course)?.complex || course.split(" (")[0];
// Nine-hole loops and repair-day holes are stored as separate pieces (Hollows Lake + Cottage, Pendleton 14 under repair).
// Like the Tableau "complex" view, pieces played by the same golfer on the same day add up to one card.
function cardsOf(rounds) {
  const groups = new Map();
  for (const r of rounds) { const k = `${r.date}|${r.player}|${r.roundNumber}|${complexOf(r.course)}`; if (!groups.has(k)) groups.set(k, []); groups.get(k).push(r); }
  return [...groups.values()].map(ps => {
    if (ps.length === 1) return ps[0];
    const holes = ps.flatMap(p => p.holes);
    const score = holes.reduce((t, h) => t + h.score, 0), par = holes.reduce((t, h) => t + h.par, 0);
    return { ...ps[0], id: ps[0].id, course: complexOf(ps[0].course), courses: ps.map(p => p.course), tees: [...new Set(ps.map(p => p.tees))].join(" / "), holes, score, par, count: holes.length, full: holes.length === 18, pieces: ps };
  });
}
const fullCards = rounds => cardsOf(rounds).filter(c => c.full);
const cardById = new Map();
const rid = r => { if (!r.pieces) return r.id; cardById.set(`${r.id}*`, r); return `${r.id}*`; };
function filteredRounds({ ignorePlayer = false, ignoreCourse = false } = {}) {
  const cutoff = state.window ? new Date(Date.now() - Number(state.window) * 86400000).toISOString().slice(0, 10) : "";
  return D.rounds.filter(r => (ignorePlayer || !state.player || r.player === state.player) && (!state.year || String(r.year) === state.year) && (ignoreCourse || !state.course || r.course === state.course || complexOf(r.course) === state.course) && (!cutoff || r.date >= cutoff));
}
const holesOf = rounds => rounds.flatMap(r => r.holes);
function fillFilters() {
  const opt = (v, l, sel) => `<option value="${esc(v)}" ${v === sel ? "selected" : ""}>${esc(l)}</option>`;
  const counts = new Map(); for (const r of D.rounds) counts.set(r.player, (counts.get(r.player) || 0) + 1);
  $("#f-player").innerHTML = opt("", "Everyone", state.player) + [...counts].sort((a, b) => b[1] - a[1]).map(([p, n]) => opt(p, `${p} (${n})`, state.player)).join("");
  $("#f-year").innerHTML = opt("", "All years", state.year) + [...new Set(D.rounds.map(r => r.year))].sort((a, b) => b - a).map(y => opt(String(y), y, state.year)).join("");
  const complexes = new Map(); for (const r of D.rounds) { const c = complexOf(r.course); if (!complexes.has(c)) complexes.set(c, new Set()); complexes.get(c).add(r.course); }
  $("#f-course").innerHTML = opt("", "All courses", state.course) + [...complexes].sort((a, b) => a[0].localeCompare(b[0])).map(([c, set]) => set.size > 1 || !set.has(c) ? `<optgroup label="${esc(c)}">${opt(c, `${c} (all)`, state.course)}${[...set].sort().map(x => opt(x, x, state.course)).join("")}</optgroup>` : opt(c, c, state.course)).join("");
  $("#f-window").value = state.window;
}
for (const id of ["player", "year", "course", "window"]) document.addEventListener("change", e => { if (e.target.id === `f-${id}`) { state[id] = e.target.value; if (id === "course") rememberCourse(state.course); writeHash(); render(); } });

// ---------- helpers ----------
const avg = xs => xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : NaN;
const fmt = (n, d = 1) => Number.isFinite(n) ? n.toFixed(d) : "–";
const pct = (a, b) => b ? `${(100 * a / b).toFixed(1)}%` : "–";
function resultCounts(holes) { const c = Object.fromEntries(RESULTS.map(r => [r, 0])); for (const h of holes) c[resultName(h.diff)]++; return c; }
function summaryText(r) { const c = resultCounts(r.holes); return RESULTS.filter(k => c[k]).map(k => `${c[k]} ${k === "triple" ? "triple" : k}${c[k] > 1 ? (k === "birdie" ? "s" : k === "eagle" ? "s" : "s") : ""}`).join(", ").replace(/triples/g, "triples").replace(/doubles/g, "doubles"); }
function accuracy(holes) {
  const fh = holes.filter(h => h.fir != null), gh = holes.filter(h => h.green != null);
  return { fir: fh.filter(h => h.fir).length, firN: fh.length, gir: gh.filter(h => h.green !== "miss").length, sgir: gh.filter(h => h.green === "sgir").length, girN: gh.length };
}
// `at` is the hole someone opened the card from (a birdie, an eagle): it gets a bright outline.
// Opened under a row in a list (`row`), it doesn't repeat what the row says: "tees" adds only the tees, "score" the round's score too.
function scorecard(r, at = 0, row = "") {
  if (r.pieces && row) return r.pieces.map((p, i) => scorecard({ ...p, pieces: undefined }, at, i === r.pieces.length - 1 ? "last" : "part")).join("");
  if (r.pieces) return `<div><b>${fmtDate(r.date)}</b> · ${esc(r.player)} · ${r.score} (${toPar(r.score - r.par)}) over ${r.pieces.length} parts</div>` + r.pieces.map(p => scorecard({ ...p, pieces: undefined }, at)).join("");
  const cells = (hs, f) => hs.map(f).join("");
  const front = r.holes.filter(h => h.hole <= 9), back = r.holes.filter(h => h.hole >= 10);
  const sum = (hs, k) => hs.reduce((s, h) => s + (h[k] || 0), 0);
  const mark = h => `${h.fir ? "F" : ""}${h.green === "gir" ? "G" : h.green === "sgir" ? "GG" : ""}`;
  const block = hs => hs.length ? `<tr><th>Hole</th>${cells(hs, h => `<th${h.hole === at ? ' class="at"' : ""}>${h.hole}</th>`)}<th>${hs[0].hole <= 9 ? "OUT" : "IN"}</th></tr>
    <tr><th>Par</th>${cells(hs, h => `<td>${h.par}</td>`)}<td>${sum(hs, "par")}</td></tr>
    <tr><th>${esc(r.player)}</th>${cells(hs, h => `<td class="r-${resultName(h.diff)}${h.hole === at ? " at" : ""}" title="${h.condition ? esc(h.condition) : ""}">${h.score}${h.condition ? "*" : ""}</td>`)}<td><b>${sum(hs, "score")}</b></td></tr>
    ${hs.some(h => h.fir != null || h.green != null) ? `<tr><th>F/G</th>${cells(hs, h => `<td>${mark(h)}</td>`)}<td></td></tr>` : ""}` : "";
  const grid = `<table class="scorecard">${block(front)}${block(back)}</table>`;
  if (row === "part" || row === "last") return `<div><b>${esc(r.course)}</b> · ${esc(r.tees)} · ${r.score} (${toPar(r.score - r.par)})${grid}${row === "last" ? partnersLine(r) : ""}</div>`;
  if (row) return `<div>${grid}<div class="muted">${row === "score" ? `<b>${r.score} (${toPar(r.score - r.par)})</b> · ` : ""}${esc(r.tees)} tees</div>${partnersLine(r)}</div>`;
  return `<div><b>${fmtDate(r.date)}</b> · ${esc(r.course)} · ${esc(r.tees)} · ${r.score} (${toPar(r.score - r.par)})${r.count < 18 ? ` · ${r.count} holes` : ""}${grid}${partnersLine(r)}</div>`;
}
const outingKey = r => `${r.date}|${complexOf(r.course)}`;
let outings = null;
function partnersOf(r) {
  if (!outings) { outings = new Map(); for (const x of D.rounds) { const k = outingKey(x); if (!outings.has(k)) outings.set(k, []); outings.get(k).push(x); } }
  return (outings.get(outingKey(r)) || []).filter(x => x.player !== r.player);
}
function partnersLine(r) { const p = partnersOf(r); return p.length ? `<div class="muted">With ${p.map(x => `${esc(x.player)} ${x.score}${x.count < 18 ? `/${x.count}` : ""}`).join(", ")}</div>` : ""; }

// tooltips
const tip = $("#tip");
document.addEventListener("pointerover", e => { if (e.pointerType !== "mouse" || tip.classList.contains("sheet")) return; const t = e.target.closest("[data-tip]"); if (!t) return; tip.innerHTML = tipStore.get(t.dataset.tip) || ""; tip.hidden = false; });
document.addEventListener("pointermove", e => { if (tip.hidden || e.pointerType !== "mouse" || tip.classList.contains("sheet")) return; const x = Math.min(e.clientX + 14, innerWidth - tip.offsetWidth - 8); const y = e.clientY + 16 + tip.offsetHeight > innerHeight ? e.clientY - tip.offsetHeight - 10 : e.clientY + 16; tip.style.left = `${Math.max(8, x)}px`; tip.style.top = `${Math.max(8, y)}px`; });
document.addEventListener("pointerout", e => { if (e.pointerType === "mouse" && !tip.classList.contains("sheet") && e.target.closest("[data-tip]")) tip.hidden = true; });
// On a touch screen there's no hovering: a tap opens the same information in a panel along the bottom.
const closeTip = () => { tip.hidden = true; tip.classList.remove("sheet"); document.querySelectorAll(".tip-on").forEach(x => x.classList.remove("tip-on")); };
const openSheet = html => { tip.innerHTML = `<button type="button" class="tip-x" aria-label="Close">✕</button>${html}`; tip.style.left = tip.style.top = ""; tip.classList.add("sheet"); tip.hidden = false; };
let lastPointer = "mouse"; document.addEventListener("pointerdown", e => { lastPointer = e.pointerType; }, true);
document.addEventListener("click", e => {
  const q = e.target.closest(".q"); if (q) { e.stopPropagation(); e.preventDefault(); openSheet(`<p><b>${esc(q.dataset.term)}</b></p><p>${TERMS[q.dataset.term]}</p>`); return; }
  if (e.target.closest("#tip") && !e.target.closest(".tip-x")) return;
  if (tip.classList.contains("sheet")) { closeTip(); if (e.target.closest(".tip-x")) return; }
  if (lastPointer === "mouse" || e.target.closest("tr.clickable, a, button")) return;
  let t = e.target.closest("[data-tip]");
  const svg = e.target.closest("svg.chart"); // dots are small, so take the closest one to the finger
  if (!t && svg) { let near = 26; for (const c of svg.querySelectorAll("circle[data-tip]")) { const b = c.getBoundingClientRect(), d = Math.hypot(b.x + b.width / 2 - e.clientX, b.y + b.height / 2 - e.clientY); if (d < near) { near = d; t = c; } } }
  if (t) { closeTip(); t.classList.add("tip-on"); openSheet(tipStore.get(t.dataset.tip) || ""); }
}, true);
document.addEventListener("keydown", e => { if (e.key === "Escape" && !tip.hidden) closeTip(); });
// Golf shorthand, explained: every column name listed here gets a "?" to tap.
const TERMS = {
  "Index": "The estimated handicap index: the average of the best scores from the last 20, adjusted for how hard each course is. Lower is better.",
  "Last 5 avg": "The average adjusted score from the last 5 rounds. ▼ means playing better than usual, ▲ worse. It runs higher than the index because the index only uses the best rounds.",
  "Counts": "How many scores the index is built from. With 20 or more scores, the best 8 of the latest 20 count.",
  "Rating": "The course rating: what a scratch golfer is expected to shoot from those tees. The number shown is what that did to this score.",
  "Slope": "How much harder the course gets for a regular golfer. 113 is average, and a higher slope helps your handicap.",
  "Differential": "One round turned into a handicap number: 113 ÷ slope × (score − rating). Your index is the average of the best ones.",
  "Index after": "The handicap index once that round was added, and how much it moved.",
  "Holes/18": "Holes played divided by 18: how many full rounds' worth of golf that is.",
};
function addHelp() {
  document.querySelectorAll("#view table th").forEach(th => { const t = th.textContent.trim(); if (!TERMS[t] || th.querySelector(".q")) return; th.dataset.name = t; th.insertAdjacentHTML("beforeend", ` <button type="button" class="q" data-term="${esc(t)}" aria-label="What does ${esc(t)} mean?">?</button>`); });
}
const tipStore = new Map(); let tipN = 0;
const tipAttr = html => { const id = `t${tipN++}`; tipStore.set(id, html); return `data-tip="${id}"`; };

// ---------- charts (plain SVG) ----------
// Drawn at about the size they're shown, so the writing stays readable on a phone.
const phone = () => innerWidth < 700, chartW = () => phone() ? 360 : 1400;
let wasPhone = phone(); addEventListener("resize", () => { if (phone() !== wasPhone) { wasPhone = phone(); if (D) render(); } });
function lineChart(points, { height = 240, yLabel = "", rolling = 0 } = {}) {
  if (!points.length) return `<p class="muted">No full 18-hole rounds for these filters.</p>`;
  const W = chartW(), H = phone() ? Math.min(height, 220) : height, L = 36, B = 22, T = 10;
  const ys = points.map(p => p.y), min = Math.floor(Math.min(...ys) / 5) * 5, max = Math.ceil(Math.max(...ys) / 5) * 5 || 1;
  const x = i => L + (W - L - 10) * (points.length === 1 ? .5 : i / (points.length - 1));
  const y = v => T + (H - T - B) * (1 - (v - min) / Math.max(1, max - min));
  const ticks = []; for (let v = min; v <= max; v += Math.max(5, Math.round((max - min) / 5 / 5) * 5)) ticks.push(v);
  const roll = rolling ? points.map((_, i) => avg(points.slice(Math.max(0, i - rolling + 1), i + 1).map(p => p.y))) : [];
  const years = []; points.forEach((p, i) => { const yr = p.date?.slice(0, 4); if (yr && (i === 0 || points[i - 1].date.slice(0, 4) !== yr) && (!years.length || x(i) - x(years.at(-1)[0]) > 34)) years.push([i, yr]); });
  return `<svg class="chart" viewBox="0 0 ${W} ${H}" role="img" aria-label="${esc(yLabel)}">
    ${ticks.map(v => `<line class="grid" x1="${L}" x2="${W - 10}" y1="${y(v)}" y2="${y(v)}"/><text x="${L - 6}" y="${y(v) + 4}" text-anchor="end">${v}</text>`).join("")}
    ${years.map(([i, yr]) => `<text x="${x(i)}" y="${H - 6}">${yr}</text>`).join("")}
    ${points.map((p, i) => `<circle cx="${x(i)}" cy="${y(p.y)}" r="${points.length > 300 ? 2 : phone() && points.length > 80 ? 2.5 : 3.5}" fill="${p.color || "var(--birdie)"}" opacity="${points.length > 300 ? .35 : .8}" ${p.tip ? tipAttr(p.tip) : ""}/>`).join("")}
    ${rolling ? `<polyline pointer-events="none" fill="none" stroke="var(--brand2)" stroke-width="3" stroke-linejoin="round" points="${roll.map((v, i) => `${x(i)},${y(v)}`).join(" ")}"/>` : ""}
  </svg>`;
}
function stackedBars(groups, keys, colors, { height = 260, labels = {} } = {}) {
  if (!groups.length) return `<p class="muted">Nothing to show.</p>`;
  const W = chartW(), H = phone() ? Math.min(height, 230) : height, L = 40, B = 34, T = 8;
  const max = Math.max(...groups.map(g => keys.reduce((s, k) => s + (g.values[k] || 0), 0))) || 1;
  const bw = (W - L - 10) / groups.length;
  const y = v => (H - T - B) * v / max;
  const every = Math.ceil(groups.length / (phone() ? 6 : 24));
  return `<svg class="chart" viewBox="0 0 ${W} ${H}" role="img">
    ${[0, .25, .5, .75, 1].map(f => `<line class="grid" x1="${L}" x2="${W - 10}" y1="${T + (H - T - B) * (1 - f)}" y2="${T + (H - T - B) * (1 - f)}"/><text x="${L - 6}" y="${T + (H - T - B) * (1 - f) + 4}" text-anchor="end">${Math.round(max * f)}</text>`).join("")}
    ${groups.map((g, i) => { let acc = 0; return keys.map(k => { const v = g.values[k] || 0; if (!v) return ""; const h = y(v); acc += h; return `<rect x="${L + i * bw + 1}" y="${H - B - acc}" width="${Math.max(1, bw - 2)}" height="${h}" fill="${colors[k] || "var(--brand2)"}" ${tipAttr(`<b>${esc(g.label)}</b><br>${esc(labels[k] || k)}: ${v}${g.tip ? `<br>${g.tip}` : ""}`)}/>`; }).join("") + (i % every === 0 ? `<text x="${L + i * bw + bw / 2}" y="${H - B + 14}" text-anchor="middle">${esc(g.short ?? g.label)}</text>` : ""); }).join("")}
  </svg>`;
}
function hbars(rows, { color = "var(--brand2)", fmtv = v => v } = {}) {
  const max = Math.max(...rows.map(r => r.v), 1);
  return `<div class="bars">${rows.map(r => `<${r.href ? `a href="${r.href}"` : "div"} class="bar"><span>${esc(r.label)}</span><div class="track"><div class="fill" style="width:${100 * r.v / max}%;background:${r.color || color}"></div></div><span class="num">${r.note ?? fmtv(r.v)}</span></${r.href ? "a" : "div"}>`).join("")}</div>`;
}
function heatTable(rows, cols, cell, { first = "", firstCells = r => r.label, rowAttr = () => "" } = {}) {
  const all = rows.flatMap(r => cols.map(c => cell(r, c)).filter(Number.isFinite)); const max = Math.max(...all, 1);
  return `<div class="scroll"><table class="data heat"><thead><tr><th>${esc(first)}</th>${cols.map(c => `<th class="n">${esc(LABEL[c] || c)}</th>`).join("")}</tr></thead><tbody>${rows.map(r => `<tr ${rowAttr(r)}><td>${firstCells(r)}</td>${cols.map(c => { const v = cell(r, c); const a = Number.isFinite(v) && v ? .12 + .7 * v / max : 0; return `<td class="h" style="background:rgba(47,98,201,${a.toFixed(2)});color:${a > .5 ? "#fff" : "inherit"}">${v || ""}</td>`; }).join("")}</tr>`).join("")}</tbody></table></div>`;
}
const card = (title, explain, body) => `<section class="card"><h2>${esc(title)}</h2>${explain ? `<p class="explain">${explain}</p>` : ""}${body}</section>`;
const legend = keys => `<div class="legend">${keys.map(k => `<span><i style="background:${COLORS[k]}"></i>${LABEL[k]}</span>`).join("")}</div>`;

// ---------- views ----------
function overview() {
  const rounds = filteredRounds(), holes = holesOf(rounds), full = fullCards(rounds);
  const best = full.reduce((b, r) => (!b || byBest(r, b) < 0 ? r : b), null);
  const acc = accuracy(holes);
  const byPar = [3, 4, 5].map(p => { const hs = holes.filter(h => h.par === p); return { label: `Par ${p}s`, v: avg(hs.map(h => h.score)), n: hs.length, over: avg(hs.map(h => h.diff)) }; });
  const counts = resultCounts(holes);
  const now = Date.now();
  const windows = [["Forever", 0], ["This year", -1], ["Last 6 months", 182], ["Last 30 days", 30]].map(([label, days]) => {
    const rs = rounds.filter(r => days === 0 || (days === -1 ? r.year === new Date().getFullYear() : r.date >= new Date(now - days * 86400000).toISOString().slice(0, 10)));
    const hs = holesOf(rs), fr = fullCards(rs), a = accuracy(hs);
    return `<tr><td>${label}</td><td class="n">${rs.length}</td><td class="n">${fmt(avg(fr.map(r => r.score)))}</td><td class="n">${fr.length ? Math.min(...fr.map(r => r.score)) : "–"}</td><td class="n">${fmt(avg(hs.map(h => h.diff)), 2)}</td><td class="n">${pct(a.fir, a.firN)}</td><td class="n">${pct(a.gir, a.girN)}</td></tr>`;
  }).join("");
  const pts = full.map(r => ({ y: r.score, date: r.date, color: "var(--birdie)", tip: scorecard(r) }));
  const fl = flow(holes);
  const birdied = mostBirdied(holes);
  return `<div class="kpis">
      ${kpi(rounds.length.toLocaleString(), "rounds")}${kpi(holes.length.toLocaleString(), "holes played")}${kpi(fmt(avg(full.map(r => r.score))), "average 18-hole score")}
      ${kpi(best ? best.score : "–", best ? `best 18 · ${esc(best.player)} ${fmtDate(best.date)}` : "best 18")}${kpi(fmt(avg(holes.map(h => h.diff)), 2), "strokes over par per hole")}
      ${kpi(pct(acc.fir, acc.firN), "fairways hit")}${kpi(pct(acc.gir, acc.girN), "greens in regulation")}${kpi(Math.round(holes.reduce((s, h) => s + (h.yards || 0), 0) / 1760).toLocaleString(), "miles played")}
    </div>
    ${card("Scoring trend", "Every full 18-hole round, with a 10-round average line. Tap a dot (or point at it) for the scorecard and who played.", lineChart(pts, { rolling: 10, yLabel: "18-hole scores", height: 300 }))}
    <div class="two">
      ${card("How the holes finish", "Share of all holes by result.", hbars(RESULTS.map(k => ({ label: LABEL[k], v: counts[k], color: COLORS[k], note: `${counts[k].toLocaleString()} · ${pct(counts[k], holes.length)}` }))))}
      ${card("Average by par", "Average strokes on par 3s, 4s and 5s (and strokes over par).", hbars(byPar.map(b => ({ label: b.label, v: b.v || 0, note: `${fmt(b.v, 2)} · +${fmt(b.over, 2)}` }))))}
    </div>
    ${card("Are you improving?", "The same numbers over different stretches. Average and best only count full 18-hole rounds.", `<div class="scroll"><table class="data"><thead><tr><th>Stretch</th><th class="n">Rounds</th><th class="n">Avg 18</th><th class="n">Best 18</th><th class="n">Over par / hole</th><th class="n">FIR</th><th class="n">GIR</th></tr></thead><tbody>${windows}</tbody></table></div>`)}
    <div class="two">
      ${card("After the tee shot and approach", "How the hole ended after each tee shot and approach. The number on the right is how many holes. Holes with fairways and greens tracked only.", `<h3 class="subhead">Par 4s and 5s</h3>${fl}<h3 class="subhead">Par 3s</h3>${flow(holes, true)}`)}
      ${state.player ? card(`${esc(state.player)}'s best holes`, "The 100 holes with the most good scores: most birdies and eagles first, then most pars, then most bogeys. Click a picture for a closer look.", bestHolesFor(holes)) : card("Most birdied holes", "Holes with the most birdies or better. Tap one to see it.", birdied)}
    </div>
    ${card("From tee to finish", "Follow every tracked hole from the tee shot to the result. Band width = number of holes. Click a bar or band for its totals.", `<h3 class="subhead">Par 4s and 5s: tee shot → approach → result</h3>${flowSankey(holes)}<h3 class="subhead">Par 3s: tee shot → result</h3>${flowSankey(holes, true)}`)}`;
}
const kpi = (v, l) => `<div class="kpi"><div class="v">${v}</div><div class="l">${l}</div></div>`;
// After the fairway and green: tracked par 4s and 5s, grouped by tee shot and approach.
const FLOW_OUT = [["eagle", "Eagle", "var(--eagle)"], ["good", "Birdie", "var(--birdie)"], ["par", "Par", "#3d6b50"], ["bogey", "Bogey", "#b9772f"], ["worse", "Double+", "#8a3b1e"]];
// On a par 3 an eagle is an ace, and it only shows once somebody makes one.
const flowOuts = (hs, par3) => !par3 ? FLOW_OUT : hs.some(h => h.diff <= -2) ? FLOW_OUT.map(x => x[0] === "eagle" ? ["eagle", "Ace", x[2]] : x) : FLOW_OUT.slice(1);
const flowOut = h => h.diff <= -2 ? "eagle" : h.diff < 0 ? "good" : h.diff === 0 ? "par" : h.diff === 1 ? "bogey" : "worse";
const FLOW_TEE = [["fw", "Fairway hit"], ["nofw", "Fairway missed"]], FLOW_APP = [["sg", "Super green"], ["g", "Green in reg"], ["miss", "Missed green"]];
const flowTee = h => h.fir ? "fw" : "nofw", flowApp = h => h.green === "sgir" ? "sg" : h.green === "gir" ? "g" : "miss";
const flowTracked = holes => holes.filter(h => h.fir != null && h.green != null && h.par > 3 && !h.condition);
const flowTracked3 = holes => holes.filter(h => h.green != null && h.par === 3 && !h.condition);
const FLOW_APP3 = [["g", "Green hit"], ["miss", "Missed green"]];
const flowKey = outs => `<div class="keyrow">${outs.map(([, l, c]) => `<span><i style="background:${c}"></i>${l}</span>`).join("")}</div>`;
const pctR = (a, b) => !b ? "–" : a && a / b < .005 ? "under 1%" : `${Math.round(100 * a / b)}%`;
function flow(holes, par3 = false) {
  const hs = par3 ? flowTracked3(holes) : flowTracked(holes), outs = flowOuts(hs, par3);
  if (!hs.length) return `<p class="muted">No tracked ${par3 ? "par-3 greens" : "fairways and greens"} for these filters (tracking started Oct 2020).</p>`;
  const rows = par3 ? FLOW_APP3.map(([a, al]) => [al, hs.filter(h => flowApp(h) === a)]) : FLOW_TEE.flatMap(([t]) => FLOW_APP.map(([a, al]) => [`${t === "fw" ? "Fairway" : "Missed fairway"} → ${al}`, hs.filter(h => flowTee(h) === t && flowApp(h) === a)]));
  return rows.map(([l, g]) => {
    const c = Object.fromEntries(outs.map(([k]) => [k, g.filter(h => flowOut(h) === k).length]));
    // An eagle or birdie slice too thin for a number gets its count beside the total. Tapping (or pointing at) the bar lists everything.
    const thin = outs.filter(([k]) => (k === "eagle" || k === "good") && c[k] && c[k] / g.length < .06).map(([k, kl]) => `<b>${c[k]} ${kl.toLowerCase()}${c[k] === 1 ? "" : "s"}</b> · `).join("");
    const all = `<p><b>${l}</b><br>${g.length.toLocaleString()} hole${g.length === 1 ? "" : "s"}</p><div class="sb-tip">${outs.map(([k, kl, col]) => `<i style="background:${col}"></i><span>${kl}</span><b>${c[k].toLocaleString()}</b><span>${c[k] && c[k] / g.length < .01 ? `${fmt(100 * c[k] / g.length, 1)}%` : pctR(c[k], g.length)}</span>`).join("")}</div>`;
    return `<div class="sb-row"><span>${l}</span><div class="sb" ${g.length ? tipAttr(all) : ""}>${outs.map(([k, kl, col]) => c[k] ? `<span style="flex:${c[k]};${k === "eagle" || k === "good" ? "min-width:4px;" : ""}background:${col}">${c[k] / g.length >= .06 ? pctR(c[k], g.length) : ""}</span>` : "").join("")}</div><span class="n">${thin}${g.length.toLocaleString()}</span></div>`;
  }).join("") + flowKey(outs);
}
// Sankey: tee shot → approach → result (par 4s/5s), or tee shot → result (par 3s). Band width = number of holes.
// Click a bar or band for its totals.
const skInfo = new Map(); let skN = 0;
function flowSankey(holes, par3 = false) {
  const hs = par3 ? flowTracked3(holes) : flowTracked(holes);
  if (!hs.length) return `<p class="muted">No tracked ${par3 ? "par-3 greens" : "fairways and greens"} for these filters.</p>`;
  const small0 = phone(), W = small0 ? (par3 ? 380 : 440) : par3 ? 560 : 900, H = small0 ? 380 : 340, // phones: a narrower drawing, so its words aren't shrunk
     nodeW = 14, gap = 14, outs = flowOuts(hs, par3);
  const teeCol = { fw: "#3d8f5f", nofw: "#9a8a5a" }, appCol = { sg: "#c9a227", g: "#4f9dff", miss: "#7a7f86" };
  const stages = par3
    ? [{ key: flowApp, items: FLOW_APP3, col: k => appCol[k], name: "Tee shot" }, { key: flowOut, items: outs, col: (k, c) => c, name: "Result" }]
    : [{ key: flowTee, items: FLOW_TEE, col: k => teeCol[k], name: "Tee shot" }, { key: flowApp, items: FLOW_APP, col: k => appCol[k], name: "Approach" }, { key: flowOut, items: outs, col: (k, c) => c, name: "Result" }];
  const xs = stages.map((_, i) => 20 + i * (W - 20 - 34) / (stages.length - 1));
  const tot = hs.length, scale = (H - gap * (outs.length - 1)) / tot;
  const levels = stages.map((st, i) => { let y = 0; return st.items.filter(([k]) => hs.some(h => st.key(h) === k)).map(([k, l, c]) => { const g = hs.filter(h => st.key(h) === k), n = { k, l, c: st.col(k, c), hs: g, n: g.length, x: xs[i], y }; n.h = Math.max(2, n.n * scale); n.inY = n.outY = y; y += n.h + gap; return n; }); });
  const links = [];
  for (let i = 0; i + 1 < levels.length; i++) for (const a of levels[i]) for (const b of levels[i + 1]) { const g = a.hs.filter(h => stages[i + 1].key(h) === b.k); if (g.length) links.push({ a, b, hs: g, n: g.length, c: a.c }); }
  const split = (g, st) => st.items.map(([k, l]) => [l, g.filter(h => st.key(h) === k).length]).filter(([, n]) => n).map(([l, n]) => `${l} <b>${n.toLocaleString()}</b> <span class="muted">(${pctR(n, g.length)})</span>`).join(" · ");
  const vsPar = g => { const v = avg(g.map(h => h.diff)); return `${v >= 0 ? "+" : ""}${fmt(v, 2)} avg vs par`; };
  const id = html => { const k = `sk${skN++}`; skInfo.set(k, html); return `data-ski="${k}"`; };
  const nodeInfo = (n, i) => `<b>${n.l}</b>: ${n.n.toLocaleString()} holes (${pctR(n.n, tot)} of all) · ${vsPar(n.hs)}${i > 0 ? `<br>Came from: ${split(n.hs, stages[i - 1])}` : ""}${i < stages.length - 1 ? `<br>${i === stages.length - 2 ? "Ended as" : "Then"}: ${split(n.hs, stages[i + 1])}` : ""}`;
  const paths = links.map(L => { const w = L.n * scale, y0 = L.a.outY + w / 2, y1 = L.b.inY + w / 2; L.a.outY += w; L.b.inY += w; const x0 = L.a.x + nodeW, x1 = L.b.x, mx = (x0 + x1) / 2;
    return `<path ${id(`<b>${L.a.l} → ${L.b.l}</b>: ${L.n.toLocaleString()} holes · ${pctR(L.n, L.a.n)} of ${L.a.l.toLowerCase()} · ${pctR(L.n, L.b.n)} of ${L.b.l.toLowerCase()} · ${vsPar(L.hs)}`)} d="M${x0},${y0} C${mx},${y0} ${mx},${y1} ${x1},${y1}" stroke="${L.c}" stroke-width="${Math.max(1, w)}" fill="none" opacity=".45"><title>${L.a.l} → ${L.b.l}: ${L.n}</title></path>`; }).join("");
  const last = stages.length - 1;
  const nodes = levels.flatMap((lv, i) => lv.map(n => { const x = i === last ? n.x - 6 : n.x + nodeW + 6, anc = i === last ? "end" : "start", mid = n.y + n.h / 2, small = n.h < 26, attr = id(nodeInfo(n, i));
    return `<rect ${attr} x="${n.x}" y="${n.y}" width="${nodeW}" height="${n.h}" rx="3" fill="${n.c}"/><text ${attr} x="${x}" y="${mid}" dy="${small ? 4 : -2}" text-anchor="${anc}">${n.l}${small && !small0 ? ` <tspan class="sub">${n.n} · ${pctR(n.n, tot)}</tspan>` : ""}</text>${small ? "" : `<text ${attr} class="sub" x="${x}" y="${mid}" dy="13" text-anchor="${anc}">${n.n} · ${pctR(n.n, tot)}</text>`}`; })).join("");
  return `<div class="sk-wrap"><svg class="sk" viewBox="0 -18 ${W} ${H + 26}" width="100%" style="max-height:480px" role="img" aria-label="Tee shot to result">${paths}${nodes}</svg><div class="sk-detail muted">Click a bar or band for its totals.</div></div>`;
}
document.addEventListener("click", e => { const t = e.target.closest("[data-ski]"); if (!t) return; const w = t.closest(".sk-wrap"); w.querySelectorAll(".sk-on").forEach(x => x.classList.remove("sk-on"));
  w.querySelectorAll(`[data-ski="${t.dataset.ski}"]`).forEach(x => x.classList.add("sk-on")); const d = w.querySelector(".sk-detail"); d.classList.remove("muted"); d.innerHTML = skInfo.get(t.dataset.ski) || ""; });
function bestHolesFor(holes, limit = 100) {
  const m = new Map();
  for (const h of holes) { if (h.condition) continue; const k = `${h.round.course}|${h.hole}`; if (!m.has(k)) m.set(k, []); m.get(k).push(h); }
  const rows = [...m].map(([k, hs]) => { const [course, n] = k.split("|"), c = resultCounts(hs), last = hs.reduce((a, b) => (b.round.date > a.round.date ? b : a));
    return { course, hole: Number(n), hs, c, pts: c.birdie + 3 * c.eagle, par: last.par, yards: last.yards || 0, hcp: last.handicap || 99 }; });
  rows.sort((a, b) => (b.c.eagle + b.c.birdie) - (a.c.eagle + a.c.birdie) || b.c.eagle - a.c.eagle || b.c.par - a.c.par || b.c.bogey - a.c.bogey || b.c.double - a.c.double || a.hcp - b.hcp || b.yards - a.yards);
  if (!rows.length) return `<p class="muted">No holes for these filters.</p>`;
  return `<div class="scroll"><table class="data fit bestholes"><thead><tr><th></th><th>Hole</th><th class="n">Birdie+</th><th class="n">Par</th><th class="n">Bogey</th><th class="n">Double+</th><th class="n">Played</th></tr></thead><tbody>${rows.slice(0, limit).map(r => `<tr>
    <td class="ph"><a href="${tourLink(r.course, r.hole)}">${holePh(r.course, r.hole, "mini")}</a></td>
    <td><b>${esc(r.course)} #${r.hole}</b><br><span class="muted">par ${r.par}${r.yards ? ` · ${r.yards}` : ""}${r.hcp < 99 ? ` · hcp ${r.hcp}` : ""}</span></td>
    <td class="n">${(r.c.eagle + r.c.birdie) || ""}</td><td class="n">${r.c.par || ""}</td><td class="n">${r.c.bogey || ""}</td><td class="n">${(r.c.double + r.c.triple) || ""}</td><td class="n">${r.hs.length}</td></tr>`).join("")}</tbody></table></div>`;
}
function mostBirdied(holes) {
  const m = new Map(); for (const h of holes.filter(h => h.diff < 0)) { const k = `${h.round.course}|${h.hole}`; m.set(k, (m.get(k) || 0) + 1); }
  const rows = [...m].sort((a, b) => b[1] - a[1]).slice(0, 12).map(([k, v]) => { const [c, hole] = k.split("|"); return { label: `${c} #${hole}`, v, href: tourLink(c, Number(hole)) }; });
  return rows.length ? hbars(rows, { color: COLORS.birdie }) : `<p class="muted">No birdies yet for these filters.</p>`;
}

let roundSort = "date";
function roundsView() {
  const rounds = filteredRounds().slice().sort((a, b) => roundSort === "score" ? (b.full - a.full) || byBest(a, b) : b.date.localeCompare(a.date) || a.score - b.score);
  const recent = fullCards(rounds).sort((a, b) => b.date.localeCompare(a.date)).slice(0, 16).reverse();
  return `${card("Results by round", "The latest 16 full rounds for these filters, split by result. Tap a bar, or point at it, for details.", legend(RESULTS) + stackedBars(recent.map(r => ({ label: `${r.player} ${fmtDate(r.date)}`, short: r.date.slice(5), values: resultCounts(r.holes), tip: `${esc(r.course)} · ${r.score}` })), RESULTS, COLORS, { labels: LABEL }))}
    ${card("Scores by date", `${rounds.length} rounds. Click a row for the scorecard, fairways/greens and who played that day.`, `<div class="row seg" style="margin-bottom:8px"><button type="button" data-sort="date" aria-pressed="${roundSort === "date"}">Newest first</button><button type="button" data-sort="score" aria-pressed="${roundSort === "score"}">Lowest score</button></div>
      <div class="scroll"><table class="data"><thead><tr><th>Date</th><th>Golfer</th><th>Course</th><th>Tees</th><th class="n">Holes</th><th class="n">Score</th><th class="n">Par</th><th class="n">+/-</th>${RESULTS.map(k => `<th class="n">${LABEL[k]}</th>`).join("")}</tr></thead><tbody>
      ${rounds.slice(0, 600).map(r => { const c = resultCounts(r.holes); return `<tr class="clickable" data-round="${rid(r)}"><td class="d">${fmtDate(r.date)}</td><td>${esc(r.player)}</td><td>${esc(r.course)}</td><td>${esc(r.tees)}</td><td class="n">${r.count}</td><td class="n"><b>${r.score}</b></td><td class="n">${r.par}</td><td class="n">${toPar(r.score - r.par)}</td>${RESULTS.map(k => `<td class="n">${c[k] || ""}</td>`).join("")}</tr>`; }).join("")}
      </tbody></table></div>${rounds.length > 600 ? `<p class="muted">Showing 600 of ${rounds.length}. Narrow the filters to see more.</p>` : ""}`)}`;
}
// The same, for a line on The best.
function openLine(li) {
  const was = li.nextElementSibling?.classList.contains("bd-x"); li.setAttribute("aria-expanded", String(!was));
  if (was) { li.nextElementSibling.remove(); return; }
  const r = cardById.get(li.dataset.round) || D.rounds.find(x => x.id === li.dataset.round);
  li.insertAdjacentHTML("afterend", `<li class="bd-x"><div class="xp">${scorecard(r, 0, "score")}${roundStrip(r)}</div></li>`);
}
document.addEventListener("keydown", e => { if ((e.key === "Enter" || e.key === " ") && e.target.matches?.("li[data-round]")) { e.preventDefault(); openLine(e.target); } });
document.addEventListener("click", e => {
  const s = e.target.closest("[data-sort]"); if (s) { roundSort = s.dataset.sort; render(); return; }
  if (e.target.closest("[data-gobest]")) { const best = document.querySelector("table.recs tr[data-round]"); if (best) { best.closest("details").open = true; if (!best.nextElementSibling?.classList.contains("expand")) best.click(); best.closest("details").scrollIntoView({ behavior: "smooth", block: "start" }); } return; }
  const li = e.target.closest("li[data-round]"); if (li) { openLine(li); return; }
  const row = e.target.closest("tr[data-round]"); if (!row) return;
  if (row.nextElementSibling?.classList.contains("expand")) { row.nextElementSibling.remove(); return; }
  const card = id => cardById.get(id) || D.rounds.find(x => x.id === id), wide = `style="max-width:${(row.closest(".scroll")?.clientWidth || row.offsetWidth) - 16}px"`;
  // A record made of several rounds in a row opens all of them, newest first.
  if (row.dataset.run) { row.insertAdjacentHTML("afterend", `<tr class="expand"><td colspan="20"><div class="xp runs" ${wide}>${row.dataset.run.split(" ").reverse().map(id => scorecard(card(id))).join("")}</div></td></tr>`); return; }
  const r = card(row.dataset.round);
  const at = Number(row.dataset.hole) || 0;
  row.insertAdjacentHTML("afterend", `<tr class="expand"><td colspan="20"><div class="xp" ${wide}>${scorecard(r, at, at || row.closest(".recs") ? "score" : "tees")}${roundStrip(r, at)}</div></td></tr>`);
});

function courseView() {
  const rounds = filteredRounds({ ignoreCourse: true });
  const courseCounts = new Map(); for (const r of rounds) courseCounts.set(r.course, (courseCounts.get(r.course) || 0) + 1);
  const pick = state.course && D.layouts.has(state.course) ? state.course : [...courseCounts].sort((a, b) => b[1] - a[1])[0]?.[0];
  const compare = [...new Set(rounds.map(r => r.course))].map(c => { const hs = holesOf(rounds.filter(r => r.course === c)); return { c, n: hs.length, rounds: rounds.filter(r => r.course === c).length, over: avg(hs.map(h => h.diff)), acc: accuracy(hs) }; }).filter(x => x.n >= 18).sort((a, b) => a.over - b.over);
  if (!pick) return card("Course", "", `<p class="muted">No rounds for these filters.</p>`);
  const cr = rounds.filter(r => r.course === pick), holes = holesOf(cr);
  const holeRows = [...new Set(holes.map(h => h.hole))].sort((a, b) => a - b).map(n => { const hs = holes.filter(h => h.hole === n && !h.condition); return { label: n, hole: n, par: Math.round(avg(hs.map(h => h.par))), hs, c: resultCounts(hs), over: avg(hs.map(h => h.diff)), yards: hs[0]?.yards, hcp: hs[0]?.handicap }; });
  const ranked = holeRows.slice().sort((a, b) => b.over - a.over);
  const who = [...new Set(cr.map(r => r.player))].map(p => { const rs = cr.filter(r => r.player === p); const hs = holesOf(rs); return { p, n: rs.length, over: avg(hs.map(h => h.diff)), best: Math.min(...rs.filter(r => r.full).map(r => r.score)) }; }).filter(x => x.n >= 2).sort((a, b) => a.over - b.over).slice(0, 15);
  const acc = accuracy(holes);
  const dates = cr.slice().sort((a, b) => b.date.localeCompare(a.date));
  return `${card(`${pick}`, `${cr.length} rounds · ${holes.length} holes · ${fmt(avg(holes.map(h => h.diff)), 2)} over par per hole · FIR ${pct(acc.fir, acc.firN)} · GIR ${pct(acc.gir, acc.girN)}${acc.sgir ? ` · ${acc.sgir} super greens` : ""}. Pick a course in the Course filter above.`,
      `<div class="noclip">${heatTable(holeRows, RESULTS, (r, k) => r.c[k], { first: "Hole · par · yds", firstCells: r => `<b>${r.hole}</b> <span class="muted">par ${r.par}${r.yards ? ` · ${r.yards}` : ""}${r.hcp ? ` · hcp ${r.hcp}` : ""}</span>`, rowAttr: r => tipAttr(`<div class="tip-hole">${holePh(pick, r.hole, "tip")}<div><b>Hole ${r.hole}</b> · par ${r.par}${r.yards ? ` · ${r.yards} yds` : ""}<br>${r.over >= 0 ? "+" : ""}${fmt(r.over, 2)} avg over par · ${r.hs.length} played</div></div>`) })}</div>`)}
    ${card("The holes from above", "Each hole's satellite view with how these rounds played it: average over par and the spread of results. Click a hole to open it in Hole preview.", `<div class="hgallery">${holeRows.map(r => holeTile(pick, r)).join("")}</div>`)}
    <div class="two">
      ${card("Hole difficulty", "Average strokes over par on each hole, hardest first.", hbars(ranked.map(r => ({ label: `#${r.hole} (par ${r.par})`, v: Math.max(0, r.over), note: `+${fmt(r.over, 2)}`, color: r.over > 1.2 ? COLORS.double : r.over > .8 ? COLORS.bogey : "#7f9c8a" }))))}
      ${card("Who plays it best", "Lowest strokes over par per hole here (2+ rounds).", `<table class="data"><thead><tr><th>Golfer</th><th class="n">Rounds</th><th class="n">Over/hole</th><th class="n">Best 18</th></tr></thead><tbody>${who.map(w => `<tr><td>${esc(w.p)}</td><td class="n">${w.n}</td><td class="n">${fmt(w.over, 2)}</td><td class="n">${Number.isFinite(w.best) ? w.best : "–"}</td></tr>`).join("")}</tbody></table>`)}
    </div>
    ${card("Every visit", "Dates and tees played here. Click for the card.", `<div class="scroll" style="max-height:320px"><table class="data"><tbody>${dates.map(r => `<tr class="clickable" data-round="${rid(r)}"><td class="d">${fmtDate(r.date)}</td><td>${esc(r.player)}</td><td>${esc(r.tees)}</td><td class="n">${r.score}${r.count < 18 ? ` (${r.count})` : ""}</td></tr>`).join("")}</tbody></table></div>`)}
    ${card("Course comparison", "Strokes over par per hole at every course (18+ holes). Easiest first.", `<div class="scroll"><table class="data"><thead><tr><th>Course</th><th class="n">Rounds</th><th class="n">Holes</th><th class="n">Over/hole</th><th class="n">FIR</th><th class="n">GIR</th></tr></thead><tbody>${compare.map(x => `<tr><td>${esc(x.c)}</td><td class="n">${x.rounds}</td><td class="n">${x.n}</td><td class="n">${fmt(x.over, 2)}</td><td class="n">${pct(x.acc.fir, x.acc.firN)}</td><td class="n">${pct(x.acc.gir, x.acc.girN)}</td></tr>`).join("")}</tbody></table></div>`)}`;
}
function holesView() {
  const holes = holesOf(filteredRounds());
  const byNumber = Array.from({ length: 18 }, (_, i) => ({ label: i + 1, c: resultCounts(holes.filter(h => h.hole === i + 1 && !h.condition)) }));
  const byHcp = Array.from({ length: 18 }, (_, i) => { const hs = holes.filter(h => h.handicap === i + 1 && !h.condition); return { label: `${i + 1}`, hs, over: avg(hs.map(h => h.diff)), c: resultCounts(hs) }; }).filter(x => x.hs.length);
  // best result, then hardest hole (handicap 1 first, unknown last), then longest, then newest
  const great = holes.filter(h => h.diff < 0).sort((a, b) => a.diff - b.diff || (a.handicap || 99) - (b.handicap || 99) || (b.yards || 0) - (a.yards || 0) || b.round.date.localeCompare(a.round.date));
  const spots = new Map(); for (const h of holes) { if (h.condition) continue; const k = `${h.round.course}|${h.hole}`; if (!spots.has(k)) spots.set(k, []); spots.get(k).push(h); }
  const spotRows = [...spots].filter(([, hs]) => hs.length >= 8).map(([k, hs]) => { const [course, n] = k.split("|"); return { course, hole: Number(n), par: Math.round(avg(hs.map(h => h.par))), yards: hs[0].yards, hs, over: avg(hs.map(h => h.diff)), c: resultCounts(hs) }; });
  const hardest = spotRows.slice().sort((a, b) => b.over - a.over).slice(0, 8), easiest = spotRows.slice().sort((a, b) => a.over - b.over).slice(0, 8);
  const gal = rows => `<div class="hgallery">${rows.map(r => holeTile(r.course, r, `<div class="ht-course">${esc(r.course)}</div>`)).join("")}</div>`;
  return `${card("Toughest holes we play", "The specific holes with the highest average over par for these filters (8+ times played).", gal(hardest))}
    ${card("Easiest holes we play", "Where these rounds score best against par (8+ times played).", gal(easiest))}
    <div class="two">${card("By hole number", "Results on holes 1–18 across every course.", heatTable(byNumber, RESULTS, (r, k) => r.c[k], { first: "Hole" }))}
      ${card("By hole handicap", "Average over par by the hole's handicap (1 = hardest on the card). Is the card right?", hbars(byHcp.map(r => ({ label: `Hcp ${r.label}`, v: Math.max(0, r.over), note: `+${fmt(r.over, 2)} · ${r.hs.length}` }))))}</div>
    ${card("Best holes", `Every eagle and birdie for these filters (${great.length}). Best result first, then the hardest holes (handicap 1), the longest and the newest.`, `<div class="scroll"><table class="data"><thead><tr><th></th><th>Result</th><th class="n">Score</th><th>Golfer</th><th>Date</th><th>Course</th><th class="n">Hole</th><th class="n">Par</th><th class="n">Yds</th><th class="n">Hcp</th><th>Tees</th><th>F/G</th></tr></thead><tbody>${great.slice(0, 800).map(h => `<tr class="clickable" data-round="${h.round.id}" data-hole="${h.hole}"><td class="ph">${holePh(h.round.course, h.hole, "mini")}</td><td><span class="pill r-${resultName(h.diff)}">${resultName(h.diff)}</span></td><td class="n">${h.score}</td><td>${esc(h.round.player)}</td><td class="d">${fmtDate(h.round.date)}</td><td>${esc(h.round.course)}</td><td class="n">${h.hole}</td><td class="n">${h.par}</td><td class="n">${h.yards || ""}</td><td class="n">${h.handicap || ""}</td><td>${esc(h.tees)}</td><td>${h.fir ? "F" : ""}${h.green === "gir" ? "G" : h.green === "sgir" ? "GG" : ""}</td></tr>`).join("")}</tbody></table></div>`)}`;
}

function yearsView() {
  const rounds = filteredRounds(), years = [...new Set(rounds.map(r => r.year))].sort();
  const series = years.map(y => ({ label: String(y), values: resultCounts(holesOf(rounds.filter(r => r.year === y))) }));
  const table = [...new Set(rounds.map(r => r.player))].flatMap(p => years.map(y => { const rs = rounds.filter(r => r.player === p && r.year === y); if (!rs.length) return null; const hs = holesOf(rs), c = resultCounts(hs), full = fullCards(rs); return { p, y, hs: hs.length, days: new Set(rs.map(r => r.date)).size, rounds: rs.length, per18: hs.length / 18, miles: hs.reduce((s, h) => s + (h.yards || 0), 0) / 1760, avg: avg(full.map(r => r.score)), c, sum: hs.reduce((s, h) => s + h.score, 0) }; }).filter(Boolean)).sort((a, b) => String(b.y).localeCompare(String(a.y)) || b.hs - a.hs);
  const months = new Map();
  for (const r of rounds) { const m = r.date.slice(0, 7); if (!months.has(m)) months.set(m, {}); const v = months.get(m); v[r.player] = (v[r.player] || 0) + r.count; }
  const topPlayers = [...new Set(rounds.map(r => r.player))].map(p => [p, rounds.filter(r => r.player === p).length]).sort((a, b) => b[1] - a[1]).slice(0, 8).map(([p]) => p);
  const palette = ["#2f62c9", "#e7893b", "#1f6b45", "#8e5bd0", "#d14f6e", "#0f8b8d", "#c9a227", "#6b7a72"];
  const pc = Object.fromEntries([...topPlayers, "Others"].map((p, i) => [p, palette[i] || "#9aa79f"]));
  const monthGroups = [...months].sort().map(([m, v]) => { const values = {}; for (const [p, n] of Object.entries(v)) { const k = topPlayers.includes(p) ? p : "Others"; values[k] = (values[k] || 0) + n; } return { label: m, short: m.slice(5) === "01" ? m.slice(0, 4) : "", values }; });
  return `${card("Results by year", "Count of each result per year.", legend(RESULTS) + stackedBars(series.map(s => ({ ...s, tip: `${RESULTS.map(k => `${LABEL[k]} ${pct(s.values[k], RESULTS.reduce((t, x) => t + s.values[x], 0))}`).join("<br>")}` })), RESULTS, COLORS, { labels: LABEL }))}
    ${card("Season by season", "Each golfer's year: holes, days, rounds, miles and results. Avg counts full rounds only.", `<div class="scroll"><table class="data"><thead><tr><th>Golfer</th><th>Year</th><th class="n">Holes</th><th class="n">Days</th><th class="n">Rounds</th><th class="n">Holes/18</th><th class="n">Miles</th><th class="n">Avg 18</th><th class="n">Strokes</th>${RESULTS.map(k => `<th class="n">${LABEL[k]}</th>`).join("")}</tr></thead><tbody>${table.map(t => `<tr><td>${esc(t.p)}</td><td>${t.y}</td><td class="n">${t.hs}</td><td class="n">${t.days}</td><td class="n">${t.rounds}</td><td class="n">${fmt(t.per18, 2)}</td><td class="n">${fmt(t.miles, 1)}</td><td class="n">${fmt(t.avg)}</td><td class="n">${t.sum.toLocaleString()}</td>${RESULTS.map(k => `<td class="n">${t.c[k] || ""}</td>`).join("")}</tr>`).join("")}</tbody></table></div>`)}
    ${card("Holes by month", "Holes played each month, by golfer (top 8, the rest grouped).", `<div class="legend">${Object.entries(pc).map(([p, c]) => `<span><i style="background:${c}"></i>${esc(p)}</span>`).join("")}</div>` + stackedBars(monthGroups, Object.keys(pc), pc, { height: 300 }))}`;
}

let partnerWindow = "all";
const PARTNER_FILTERS = [["all", "Forever"], ["year", "This year"], ["last", "Last year"], ["12m", "Last 12 months"], ["fri", "On Fridays"], ["wkend", "Weekends"], ["wkday", "Weekdays"], ["major", "Majors"], ["trip", "Trips (100+ mi)"]];
const majorDates = () => new Set((D.references?.majors || []).map(m => m.date).filter(Boolean));
const milesFromRichmond = course => { const i = D.courseInfo?.get(course); const lat = Number(i?.Latitude), lon = Number(i?.Longitude); if (!lat || !lon) return 0;
  const R = 3959, rad = Math.PI / 180, dLat = (lat - 37.541) * rad, dLon = (lon + 77.436) * rad;
  const a = Math.sin(dLat / 2) ** 2 + Math.cos(37.541 * rad) * Math.cos(lat * rad) * Math.sin(dLon / 2) ** 2; return 2 * R * Math.asin(Math.sqrt(a)); };
function partnerTest(r) {
  const y = new Date().getFullYear(), dow = new Date(`${r.date}T12:00`).getDay();
  switch (partnerWindow) {
    case "year": return r.date >= `${y}-01-01`;
    case "last": return r.date >= `${y - 1}-01-01` && r.date < `${y}-01-01`;
    case "12m": return r.date >= new Date(Date.now() - 365 * 86400000).toISOString().slice(0, 10);
    case "fri": return dow === 5;
    case "wkend": return dow === 0 || dow === 6;
    case "wkday": return dow >= 1 && dow <= 5;
    case "major": return majorDates().has(r.date);
    case "trip": return milesFromRichmond(r.course) >= 100;
    default: return true;
  }
}
function golfersView() {
  const rounds = filteredRounds({ ignorePlayer: true });
  const players = [...new Set(rounds.map(r => r.player))].map(p => { const rs = rounds.filter(r => r.player === p); const hs = holesOf(rs); return { p, hs: hs.length, rounds: rs.length, miles: hs.reduce((s, h) => s + (h.yards || 0), 0) / 1760, first: rs.reduce((m, r) => r.date < m ? r.date : m, "9999"), last: rs.reduce((m, r) => r.date > m ? r.date : m, ""), acc: accuracy(hs), birdies: hs.filter(h => h.diff < 0).length }; }).sort((a, b) => b.hs - a.hs);
  const me = state.player || "Jim";
  const mine = D.rounds.filter(r => r.player === me && partnerTest(r));
  // Count each day out together once (a day of three nines, or two rounds, is still one day).
  const together = new Map(); for (const r of mine) for (const x of partnersOf(r)) { if (!together.has(x.player)) together.set(x.player, new Set()); together.get(x.player).add(outingKey(r)); }
  const partners = new Map([...together].map(([p, days]) => [p, days.size]));
  return `${card("Miles played", "Every golfer: holes, rounds and miles walked (or ridden), and first and last round.", `<div class="scroll"><table class="data"><thead><tr><th>Golfer</th><th class="n">Holes</th><th class="n">Rounds</th><th class="n">Miles</th><th>First golfed</th><th>Last golfed</th><th class="n">Birdies+</th><th class="n">FIR</th><th class="n">GIR</th></tr></thead><tbody>${players.map(x => `<tr><td>${esc(x.p)}</td><td class="n">${x.hs.toLocaleString()}</td><td class="n">${x.rounds}</td><td class="n">${fmt(x.miles, 1)}</td><td class="d">${fmtDate(x.first)}</td><td class="d">${fmtDate(x.last)}</td><td class="n">${x.birdies}</td><td class="n">${pct(x.acc.fir, x.acc.firN)}</td><td class="n">${pct(x.acc.gir, x.acc.girN)}</td></tr>`).join("")}</tbody></table></div>`)}
    ${card(`Who ${esc(me)} plays with most`, "Days out together (same day, same course; a day of extra nines counts once). Pick a golfer in the filter above to see theirs.", `<div class="seg" style="margin-bottom:10px">${PARTNER_FILTERS.filter(([k]) => k !== "major" || majorDates().size).map(([k, l]) => `<button type="button" data-pw="${k}" aria-pressed="${partnerWindow === k}">${l}</button>`).join("")}</div>${hbars([...partners].sort((a, b) => b[1] - a[1]).slice(0, 20).map(([p, n]) => ({ label: p, v: n })))}`)}`;
}
document.addEventListener("click", e => { const b = e.target.closest("[data-pw]"); if (b) { partnerWindow = b.dataset.pw; render(); } });

let map;
function mapView() {
  setTimeout(drawMap, 0);
  return card("Courses played", "Bigger pins mean more rounds. Tap a pin to see who played and how it went. Scroll or pinch to zoom, drag to move.", `<div id="map-key" class="keyrow"></div><div id="map"></div>`);
}
const PLACES = { MX: "Mexico", DR: "Dominican Republic", AW: "Aruba", LC: "St. Lucia", "Puntarenas Province": "Costa Rica" };
const PIN_ME = "#ffe01a", PIN_REST = "#ff3d9a"; // both stand out on water, trees and the street map
// What a pin says: when we were there, who played and how it went. One visit lists everyone's score; more visits get a summary.
function pinHTML(course, rs, info, me) {
  const days = [...new Set(rs.map(r => r.date))].sort(), one = days.length === 1, some = (n, w) => `${n.toLocaleString()} ${w}${n === 1 ? "" : "s"}`;
  // Best and average use full 18s. Nine-hole loops (Hollows, Stoney Creek) have none, so those use the nines.
  const size = rs.some(r => r.full) ? 18 : Math.max(...rs.map(r => r.count)), whole = rs.filter(r => size === 18 ? r.full : r.count === size), low = size === 18 ? "" : ` ${size}`;
  const mean = list => fmt(avg(list.map(r => r.score))), birdies = hs => { const n = hs.filter(h => h.diff === -1).length; return [n, hs.length ? 100 * n / hs.length : 0]; };
  const share = v => `${v ? fmt(v) : 0}% of holes`, holes = rs.flatMap(r => r.holes.map(h => ({ ...h, r }))), line = html => `<div>${html}</div>`, out = [];
  const [y0, y1] = [days[0].slice(0, 4), days.at(-1).slice(0, 4)], place = [info.City, PLACES[info.State] || info.State].filter(Boolean).map(esc).join(", ");
  const short = rs[0].count !== 18 && rs.every(r => r.count === rs[0].count) ? rs[0].count : 0;
  out.push(line(one ? `${place ? `${place} · ` : ""}${fmtDate(days[0])}${short ? ` · ${short} holes` : ""}` : place));
  if (one) out.push(line(rs.toSorted((a, b) => b.count - a.count || a.score - b.score).map(r => `<span class="nb">${esc(r.player)} <b>${r.score}</b>${r.count === 18 || short ? "" : ` (${some(r.count, "hole")})`}</span>`).join(" · ")));
  else {
    out.push(line(`${days.length} days (${y0 === y1 ? y0 : `${y0}–${y1}`}) · last on ${fmtDate(days.at(-1))}`));
    if (whole.length && !state.player) { const best = Math.min(...whole.map(r => r.score)), top = whole.filter(r => r.score === best).sort((a, b) => b.date.localeCompare(a.date)); out.push(line(`<b>Best${low}:</b> ${best}, ${top.slice(0, 3).map(r => `${esc(r.player)} (${fmtDate(r.date)})`).join(" and ")}${top.length > 3 ? ` and ${top.length - 3} more` : ""}`)); }
    const who = state.player || me, mine = rs.filter(r => r.player === who), full = mine.filter(r => whole.includes(r)), [n, v] = birdies(mine.flatMap(r => r.holes));
    if (mine.length) out.push(line(`<b>${esc(who)}:</b> ${full.length ? `best${low} ${Math.min(...full.map(r => r.score))}, average ${mean(full)}, ` : ""}${some(mine.length, "round")}, ${n === 1 ? "1 birdie" : `${n} birdies`} (${share(v)})`));
    if (whole.length && !state.player) out.push(line(`<b>Group average${low}:</b> ${mean(whole)}`));
  }
  const names = list => list.map(h => `${esc(h.r.player)} #${h.hole}${one ? "" : ` (${fmtDate(h.r.date)})`}`).join(", "), birds = holes.filter(h => h.diff === -1), eagles = holes.filter(h => h.diff <= -2).sort((a, b) => b.r.date.localeCompare(a.r.date)), [n, v] = birdies(holes);
  if (eagles.length) out.push(line(`<b>${eagles.length === 1 ? "Eagle" : `Eagles (${eagles.length})`}:</b> ${names(eagles.slice(0, 3))}`));
  if (one || !state.player) out.push(line(`<b>Birdies:</b> ${n} (${share(v)})${one && n && n <= 4 ? ` · ${names(birds)}` : ""}`));
  const q = new URLSearchParams(); for (const [k, x] of Object.entries({ ...state, view: "course", course })) if (x && k !== "me" && k !== "span") q.set(k, x);
  return `<div class="pin"><b class="pin-t">${esc(course)}</b>${out.join("")}<a href="#${esc(q.toString())}">See the course →</a></div>`;
}
function drawMap() {
  const el = $("#map"); if (!el || !window.L) return;
  if (map) { map.remove(); map = null; }
  map = L.map(el, { scrollWheelZoom: true, touchZoom: true, doubleClickZoom: true, dragging: true });
  const street = L.tileLayer("https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png", { maxZoom: 18, attribution: "© OpenStreetMap" });
  const sat = L.layerGroup([
    L.tileLayer("https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}", { maxNativeZoom: 19, maxZoom: 19 }),
    L.tileLayer("https://server.arcgisonline.com/ArcGIS/rest/services/Reference/World_Boundaries_and_Places/MapServer/tile/{z}/{y}/{x}", { maxNativeZoom: 19, maxZoom: 19 })]);
  let base = "map"; try { base = localStorage.getItem("statsMapBase") || "map"; } catch {}
  (base === "sat" ? sat : street).addTo(map);
  L.control.layers({ "Map": street, "Satellite": sat }, null, { position: "topright", collapsed: false }).addTo(map);
  map.on("baselayerchange", e => { try { localStorage.setItem("statsMapBase", e.layer === sat ? "sat" : "map"); } catch {} });
  // Right-click: no browser menu; a double right-click zooms out one level.
  let lastRight = 0;
  el.addEventListener("contextmenu", e => { e.preventDefault(); const now = Date.now(); if (now - lastRight < 450) { map.zoomOut(); lastRight = 0; } else lastRight = now; });
  const rounds = filteredRounds({ ignoreCourse: true });
  const byCourse = new Map(); for (const r of rounds) { if (!byCourse.has(r.course)) byCourse.set(r.course, []); byCourse.get(r.course).push(r); }
  // Yellow where the My stats golfer has played, pink where only the others have. Filtered to one golfer, they're all that golfer's.
  const me = !state.player && rounds.some(r => r.player === state.me) ? state.me : "", tally = [0, 0], pts = [];
  for (const [course, rs] of [...byCourse].sort((a, b) => b[1].length - a[1].length)) {
    const info = D.courseInfo.get(course); const lat = Number(info?.Latitude), lon = Number(info?.Longitude);
    if (!lat || !lon) continue;
    pts.push([lat, lon]);
    const mine = !me || rs.some(r => r.player === me); tally[mine ? 0 : 1]++;
    L.circleMarker([lat, lon], { radius: Math.min(18, 5 + Math.sqrt(rs.length) * 1.4), color: "#10201a", weight: 2, fillColor: mine ? PIN_ME : PIN_REST, fillOpacity: .92 }).bindPopup(() => pinHTML(course, rs, info, me), { maxWidth: Math.min(300, el.clientWidth - 56) }).addTo(map);
  }
  $("#map-key").innerHTML = me ? `<span><i style="background:${PIN_ME}"></i>${esc(me)} has played (${tally[0]})</span>${tally[1] ? `<span><i style="background:${PIN_REST}"></i>Only the others have (${tally[1]})</span>` : ""}` : "";
  if (pts.length) map.fitBounds(pts, { padding: [24, 24], maxZoom: 11 }); else map.setView([37.55, -77.45], 9);
}

// Winning poker hand, e.g. "QQQKK" or "AKQJ10 diamonds": show the cards and name the hand.
function pokerHand(m) {
  const raw = String(m.hand || "").trim(); if (!raw) return "";
  const ranks = raw.replace(/hearts|diamonds|clubs|spades/ig, "").toUpperCase().match(/10|[2-9AKQJ]/g) || [];
  const suitWord = (raw.match(/hearts|diamonds|clubs|spades/i) || [""])[0].toLowerCase();
  const suit = { hearts: "♥", diamonds: "♦", clubs: "♣", spades: "♠" }[suitWord] || "";
  const order = "2 3 4 5 6 7 8 9 10 J Q K A".split(" ");
  const counts = Object.values(ranks.reduce((c, r) => (c[r] = (c[r] || 0) + 1, c), {})).sort((a, b) => b - a).join("");
  const idx = [...new Set(ranks)].map(r => order.indexOf(r)).sort((a, b) => a - b);
  const straight = idx.length === 5 && (idx[4] - idx[0] === 4 || idx.join() === "0,1,2,3,12");
  const name = ranks.length !== 5 ? "" : straight && suit && idx[0] === 8 ? "Royal flush" : straight && suit ? "Straight flush" : counts === "41" ? "Four of a kind" : counts === "32" ? "Full house" : suit ? "Flush" : straight ? "Straight" : counts === "311" ? "Three of a kind" : counts === "221" ? "Two pair" : counts === "2111" ? "Pair" : "High card";
  const red = suit === "♥" || suit === "♦";
  const cards = ranks.map(r => `<span class="pc ${red ? "red" : ""}">${r}${suit ? `<small>${suit}</small>` : ""}</span>`).join("");
  const n = Number(m.cards);
  return `<div class="hand"><span class="cards">${cards || esc(raw)}</span><span class="hname">${esc(name)}${n ? ` · best 5 of ${n} cards` : ""}</span></div>`;
}
function trophiesView() {
  const today = new Date().toISOString().slice(0, 10);
  const all = (D.references?.majors || []).filter(m => /^\d{4}-\d{2}-\d{2}$/.test(m.date || ""));   // events with a real date only
  const majors = all.filter(m => m.date <= today || m.champion).sort((a, b) => b.date.localeCompare(a.date));
  const next = all.filter(m => m.date > today && !m.champion).sort((a, b) => a.date.localeCompare(b.date)).slice(0, 3);
  const wins = new Map(); for (const m of majors) if (m.champion) wins.set(m.champion, (wins.get(m.champion) || 0) + 1);
  const keys = ["white tees", "big dog", "closest to the pin", "longest drive", "chip challenge", "putt challenge"];
  const days = d => Math.round((new Date(`${d}T12:00`) - new Date(`${today}T12:00`)) / 86400000);
  const upcoming = next.length ? card("Coming up", "The next majors on the calendar.", `<div class="upnext">${next.map(m => `<div class="up"><b>${esc(m.major)}</b><span>${fmtDate(m.date)}${m.complex ? ` · ${esc(m.complex)}` : ""}</span><small class="muted">in ${days(m.date)} days</small></div>`).join("")}</div>`) : "";
  setTimeout(fillWeather, 0);
  return `${upcoming}${card("Champions", "Majors won.", hbars([...wins].sort((a, b) => b[1] - a[1]).map(([p, n]) => ({ label: p, v: n }))))}
    <div class="trophies">${majors.map(m => { const loc = majorLoc(m.complex); return `<article class="trophy"><div class="muted">${fmtDate(m.date)} · ${esc(m.complex || "Course TBD")}</div><h3>${esc(m.major)}</h3>
      <div class="champ">🏆 <b>${esc(m.champion || "Winner not entered yet")}</b></div>${pokerHand(m)}${shotOfDay(m)}
      ${m.wx ? `<div class="wx">${wxHtml(m.wx)}</div>` : loc ? `<div class="wx" data-wx="${m.date}|${loc.lat}|${loc.lon}"><span class="muted">Weather…</span></div>` : ""}
      <dl>${keys.filter(k => m[k]).map(k => `<dt>${esc(k)}</dt><dd>${esc(m[k])}</dd>`).join("")}</dl></article>`; }).join("")}</div>`;
}
// The best hole anyone in the group made at a major, with its picture.
function shotOfDay(m) {
  const cx = String(m.complex || "").toLowerCase(); if (!cx) return "";
  // "Mattaponi" is Mattaponi Springs in the scores, and a major can be listed a day away from its rounds.
  const there = D.rounds.filter(r => complexOf(r.course).toLowerCase().startsWith(cx)), off = r => Math.abs(Date.parse(r.date) - Date.parse(m.date)) / 86400000;
  const day = there.some(r => r.date === m.date) ? 0 : 1, hs = there.filter(r => off(r) === day).flatMap(r => r.holes.map(h => ({ ...h, r }))).filter(h => h.diff < 0);
  if (!hs.length) return "";
  const best = Math.min(...hs.map(h => h.diff)), top = hs.filter(h => h.diff === best);
  const each = [...new Map(top.map(h => [`${h.r.player}|${h.r.course}|${h.hole}`, h])).values()].sort((a, b) => a.r.player.localeCompare(b.r.player) || a.hole - b.hole);
  return `<div class="shots"><small class="muted">${each.length === 1 ? "Shot" : "Shots"} of the day</small><b>${LABEL[resultName(best)]}${each.length > 1 ? `s (${each.length})` : ""}</b>
    <div class="shotgrid">${each.map(h => `<a class="shot" href="${tourLink(h.r.course, h.hole)}" title="See hole ${h.hole}">${holePh(h.r.course, h.hole, "mini")}<span>${esc(h.r.player)}<small class="muted">#${h.hole} · par ${h.par}</small></span></a>`).join("")}</div></div>`;
}
// Coordinates for a major's course: a course in that complex, else one whose name starts with it, else Richmond.
function majorLoc(complex) {
  const c = String(complex || "").toLowerCase(); if (!c) return null;
  for (const [name, info] of D.courseInfo) { if ((info.complex || "").toLowerCase() === c || name.toLowerCase().startsWith(c)) { const lat = Number(info.Latitude), lon = Number(info.Longitude); if (lat && lon) return { lat: lat.toFixed(3), lon: lon.toFixed(3) }; } }
  return { lat: "37.541", lon: "-77.436" };
}
// Weather during each major (10am–3pm) from Open-Meteo's history archive (free, no key), kept on this device after the first look.
const WX = { 0: ["☀️", "Clear"], 1: ["🌤️", "Mostly sunny"], 2: ["⛅", "Partly cloudy"], 3: ["☁️", "Overcast"], 45: ["🌫️", "Fog"], 48: ["🌫️", "Fog"], 51: ["🌦️", "Light drizzle"], 53: ["🌦️", "Drizzle"], 55: ["🌧️", "Heavy drizzle"], 61: ["🌦️", "Light rain"], 63: ["🌧️", "Rain"], 65: ["🌧️", "Heavy rain"], 71: ["🌨️", "Light snow"], 73: ["🌨️", "Snow"], 75: ["❄️", "Heavy snow"], 80: ["🌦️", "Showers"], 81: ["🌧️", "Showers"], 82: ["⛈️", "Heavy showers"], 95: ["⛈️", "Thunderstorms"], 96: ["⛈️", "Thunderstorms"], 99: ["⛈️", "Thunderstorms"] };
async function fillWeather() {
  for (const el of document.querySelectorAll("[data-wx]")) {
    const [date, lat, lon] = el.dataset.wx.split("|"), key = `golfWx2:${el.dataset.wx}`;
    let w = null; try { w = JSON.parse(localStorage.getItem(key) || "null"); } catch {}
    if (!w) {
      try {
        // Hourly weather for the round itself: 10am through 3pm local time.
        const url = `https://archive-api.open-meteo.com/v1/archive?latitude=${lat}&longitude=${lon}&start_date=${date}&end_date=${date}&hourly=temperature_2m,precipitation,weather_code,wind_speed_10m&temperature_unit=fahrenheit&precipitation_unit=inch&wind_speed_unit=mph&timezone=America%2FNew_York`;
        const d = await (await fetch(url)).json(), h = d.hourly; if (!h?.time?.length) throw 0;
        const win = h.time.map((t, i) => i).filter(i => { const hr = Number(h.time[i].slice(11, 13)); return hr >= 10 && hr <= 15; });
        const pick = k => win.map(i => h[k][i]).filter(v => v != null);
        const temps = pick("temperature_2m"); if (!temps.length) throw 0;
        const codes = pick("weather_code");
        w = { lo: Math.min(...temps), hi: Math.max(...temps), rain: pick("precipitation").reduce((x, y) => x + y, 0), wet: pick("precipitation").filter(v => v >= 0.01).length, code: codes.length ? Math.max(...codes) : null, wind: Math.max(...pick("wind_speed_10m")) };
        try { localStorage.setItem(key, JSON.stringify(w)); } catch {}
      } catch { el.innerHTML = `<span class="muted">Weather unavailable</span>`; continue; }
    }
    if (w.rain < 0.01 && w.code > 48) w.code = 3; // no measurable rain: don't call it drizzle
    el.innerHTML = wxHtml(w);
  }
}
function wxHtml(w) {
  const [icon, label] = WX[w.code] || ["🌡️", ""];
  const rain = w.rain >= 0.01 ? `${w.rain.toFixed(2)} in of rain (${w.wet || 1} of 6 hours wet)` : "No rain";
  return `<span class="wxi">${icon}</span><span><b>${Math.round(w.lo)}°–${Math.round(w.hi)}°</b> ${esc(label)} <span class="muted">10am–3pm${w.approx ? ", near Richmond" : ""}</span><br><span class="muted">${rain} · wind up to ${Math.round(w.wind)} mph</span></span>`;
}

// WHS-style estimate where a published rating exists for the course + tees; otherwise a strokes-over-par benchmark.
let hcpCache = null; // worked out once per download; My stats, The best and Handicaps all use it
function handicapRows() {
  if (hcpCache) return hcpCache;
  const ratings = new Map((D.ratings || []).map(r => [`${r.course}|${r.tees}|${r.gender}`, r]));
  const players = [...new Set(D.rounds.map(r => r.player))];
  return hcpCache = players.map(p => {
    const full = D.rounds.filter(r => r.player === p && r.full && !r.tees.includes(" / ")).sort((a, b) => b.date.localeCompare(a.date));
    const cat = D.ratingCategories?.[p] || "M";
    // A 9-hole round on an 18-hole course uses that nine's own rating ("White F9" / "White B9"); never the 18-hole one.
    const rate = r => {
      const t = r.holes[0].tees, rt = ratings.get(`${r.course}|${t}|${cat}`);
      if (r.count !== 9 || !rt || rt.par < 50) return rt;
      const side = r.holes.every(h => h.hole <= 9) ? "F9" : r.holes.every(h => h.hole >= 10) ? "B9" : null;
      return side ? ratings.get(`${r.course}|${t} ${side}|${cat}`) : undefined;
    };
    // Two rated 9-hole rounds, in date order, combine into one 18-hole score: ratings add, slopes average.
    const nines = D.rounds.filter(r => r.player === p && r.count === 9 && !r.tees.includes(" / ") && rate(r)).sort((a, b) => a.date.localeCompare(b.date) || a.roundNumber - b.roundNumber);
    const combined = [];
    for (let i = 0; i + 1 < nines.length; i += 2) {
      const [a, b] = [nines[i], nines[i + 1]], ra = rate(a), rb = rate(b);
      combined.push({ date: b.date, order: b.roundNumber + 0.5, parts: [a, b], score: a.score + b.score, adj: adjusted(a) + adjusted(b), par: a.par + b.par, rating: ra.rating + rb.rating, slope: Math.round((ra.slope + rb.slope) / 2) });
    }
    // Every score with a published rating, newest first. Differential = strokes over par + what the rating did + what the slope did.
    const scored = [...full.filter(rate).map(r => { const rt = rate(r); return { date: r.date, order: r.roundNumber, parts: [r], score: r.score, adj: adjusted(r), par: r.par, rating: rt.rating, slope: rt.slope }; }), ...combined]
      .map(x => ({ ...x, diff: (113 / x.slope) * (x.adj - x.rating) })).sort((a, b) => b.date.localeCompare(a.date) || b.order - a.order);
    if (scored.length < 3) return null;
    // WHS: best N of the most recent 20 rated scores (fewer scores, fewer counted).
    const indexOf = list => {
      const last = list.slice(0, 20), n = last.length;
      const use = n >= 20 ? 8 : n >= 19 ? 7 : n >= 17 ? 6 : n >= 15 ? 5 : n >= 12 ? 4 : n >= 9 ? 3 : n >= 7 ? 2 : n >= 3 ? 1 : 0;
      const best = last.toSorted((x, y) => x.diff - y.diff).slice(0, use);
      return { of: n, use, best: new Set(best), index: use ? avg(best.map(x => x.diff)) : null };
    };
    const now = indexOf(scored);
    // Current form: the last 5 scores against everything in the last 20 (needs more than 5 to compare).
    const form = scored.length >= 5 ? avg(scored.slice(0, 5).map(x => x.diff)) : null;
    const usual = scored.length > 5 ? avg(scored.slice(0, 20).map(x => x.diff)) : null;
    const bench = full.length ? avg(full.slice(0, 20).map(r => r.score - r.par)) : null;
    const nineCount = D.rounds.filter(r => r.player === p && r.count === 9).length;
    const dates = [...new Set(scored.map(x => x.date))].sort();
    const history = dates.map(d => ({ date: d, index: indexOf(scored.filter(x => x.date <= d)).index })).filter(h => h.index != null);
    // The latest 20 one by one: did it count, the index after it, and any counting score it pushed out of the last 20.
    const log = scored.slice(0, 20).map((x, i) => {
      const after = indexOf(scored.slice(i)), prior = indexOf(scored.slice(i + 1)), gone = scored[i + 20];
      const one = v => v == null ? null : Math.round(v * 10) / 10;
      return { ...x, counts: now.best.has(x), after: one(after.index), change: prior.index == null ? null : one(one(after.index) - one(prior.index)), gone: gone && prior.best.has(gone) ? gone : null };
    });
    return { p, history, log, ...now, form, usual, bench, n: full.length, nineCount, last: scored[0].date };
  }).filter(Boolean).sort((a, b) => (a.index ?? 99) - (b.index ?? 99) || (a.bench ?? 99) - (b.bench ?? 99));
}
function handicapsView() {
  const rows = handicapRows();
  const cutoff = new Date(Date.now() - 365 * 86400000).toISOString().slice(0, 10);
  const active = rows.filter(r => r.last >= cutoff), shown = hcpWho === "all" ? rows : active;
  const formCell = r => { if (r.form == null) return `<span class="muted">needs 5</span>`; if (r.usual == null) return fmt(r.form); const d = Math.round(r.form * 10) / 10 - Math.round(r.usual * 10) / 10; return `${fmt(r.form)} ${Math.abs(d) < 0.05 ? `<span class="muted">even</span>` : `<span class="${d < 0 ? "hc-better" : "hc-worse"}">${d < 0 ? "▼" : "▲"} ${fmt(Math.abs(d))}</span>`}`; };
  const seg = `<div class="seg" style="margin-bottom:12px">${[["active", `Played in the last year (${active.length})`], ["all", `Everyone (${rows.length})`]].map(([k, l]) => `<button type="button" data-hcw="${k}" aria-pressed="${hcpWho === k}">${l}</button>`).join("")}</div>`;
  const how = `<details class="hc-how"><summary>How it's calculated</summary><p>Each 18-hole score is turned into a differential using the course rating and slope for the tees played: (113 ÷ slope) × (adjusted score − rating). Scores are capped at double bogey per hole. Two 9-hole rounds are paired, in date order, into one 18-hole score. The index is the average of the best differentials from the most recent 20 scores: best 8 of 20, fewer when there are fewer scores, down to best 1 of 3. "Last 5 avg" is the average differential of the last 5 scores, however long ago they were. The arrow compares it with the average of the last 20: ▼ means playing better than usual, ▲ worse. It runs higher than the index because the index only uses the best scores. "Avg vs par" is plain strokes over par across the last 20 full rounds. This is an estimate, not an official GHIN handicap.</p></details>`;
  return card("Handicaps", "Estimated handicap index from course rating and slope, the way the World Handicap System does it. Tap a golfer to see the rounds behind it.",
    `${seg}<div class="scroll"><table class="data hc"><thead><tr><th>Golfer</th><th class="n">Index</th><th class="n">Last 5 avg</th><th class="n">Counts</th><th class="n">Avg vs par</th><th class="n">Rounds</th><th>Last played</th></tr></thead><tbody>${shown.map(r => `<tr class="clickable" data-hcd="${esc(r.p)}"><td><b class="hc-name">${esc(r.p)}</b></td><td class="n hc-idx">${r.index == null ? "–" : fmt(r.index)}</td><td class="n">${formCell(r)}</td><td class="n">${r.use ? `best ${r.use} of ${r.of}` : `<span class="muted">needs 3</span>`}</td><td class="n">${r.bench == null ? "–" : "+" + fmt(r.bench)}</td><td class="n">${r.n}${r.nineCount ? ` <span class="muted">· ${r.nineCount} nine${r.nineCount === 1 ? "" : "s"}</span>` : ""}</td><td>${fmtDate(r.last)}</td></tr>`).join("")}</tbody></table></div>${how}`) + hcpRounds(rows, shown) + card("Handicap over time", "Each golfer's estimated index after every round. Lower is better. Tap a name to add or remove it.", hcpChart(rows, active, shown));
}
// The last 20 scores behind one golfer's index.
let hcpWhose = null;
function hcpRounds(rows, shown) {
  const list = shown.filter(r => r.log.length); if (!list.length) return "";
  const r = rows.find(x => x.p === (hcpWhose || state.player || state.me)) || list.toSorted((a, b) => b.n - a.n)[0];
  const names = [...new Set([...list, r])].sort((a, b) => a.p.localeCompare(b.p));
  const sgn = v => { const t = fmt(Math.abs(v)); return t === "0.0" ? "0.0" : `${v < 0 ? "−" : "+"}${t}`; };
  const move = c => c == null ? `<span class="muted">first index</span>` : !c ? `<span class="muted">no change</span>` : `<span class="${c < 0 ? "hc-better" : "hc-worse"}">${c < 0 ? "▼" : "▲"} ${fmt(Math.abs(c))}</span>`;
  const what = x => x.parts.map(q => `${esc(q.course)} <span class="muted">${esc(q.tees)}${x.parts.length > 1 ? ` · ${q.score} for 9${q.date !== x.date ? ` on ${fmtDate(q.date)}` : ""}` : ""}</span>`).join("<br>");
  const line = x => `<tr class="${x.counts ? "on" : ""}">
      <td class="d">${fmtDate(x.date)}${x.counts ? `<span class="hr-tag">Counts</span>` : ""}</td>
      <td class="w">${what(x)}</td>
      <td class="n" data-l="Score">${x.score}${x.adj !== x.score ? `<small class="muted">used ${x.adj}</small>` : ""}</td>
      <td class="n" data-l="Over par">${toPar(x.adj - x.par)}<small class="muted">par ${x.par}</small></td>
      <td class="n" data-l="Rating">${sgn(x.par - x.rating)}<small class="muted">${fmt(x.rating)}</small></td>
      <td class="n" data-l="Slope">${sgn(x.diff - (x.adj - x.rating))}<small class="muted">${x.slope}</small></td>
      <td class="n df" data-l="Differential">${fmt(x.diff)}</td>
      <td class="n ix" data-l="Index after">${x.after == null ? "–" : fmt(x.after)}<small>${move(x.change)}</small>${x.gone ? `<small class="muted">${fmt(x.gone.diff)} from ${fmtDate(x.gone.date)} dropped off</small>` : ""}</td></tr>`;
  const best = r.log.filter(x => x.counts);
  return `<div id="hc-rounds">${card(`${r.p}'s last ${r.log.length} scores`, "",
    `<label class="field hr-who">Golfer<select id="hc-who">${names.map(x => `<option ${x === r ? "selected" : ""}>${esc(x.p)}</option>`).join("")}</select></label>
    <p class="hr-sum"><b class="hr-big">${fmt(r.index)}</b> is the average of the ${best.length === 1 ? "best differential" : `${best.length} best differentials`}, marked <span class="hr-tag">Counts</span></p>
    <p class="muted hr-help">Over par + rating + slope = differential. <b>Rating</b> takes strokes off when the course plays harder than its par and adds them when it plays easier. <b>Slope</b> takes strokes off above 113 and adds them below. The last column is the index after that round, and how much it moved.</p>
    <div class="hr-wrap"><table class="hr"><thead><tr><th>Date</th><th>Course</th><th class="n">Score</th><th class="n">Over par</th><th class="n">Rating</th><th class="n">Slope</th><th class="n">Differential</th><th class="n">Index after</th></tr></thead><tbody>${r.log.map(line).join("")}</tbody></table></div>
    ${r.log.some(x => x.adj !== x.score) ? `<p class="muted hr-help">"Used" is the score with each hole capped at double bogey.</p>` : ""}`)}</div>`;
}
document.addEventListener("change", e => { if (e.target.id === "hc-who") { hcpWhose = e.target.value; render(); } });
document.addEventListener("click", e => { const t = e.target.closest("[data-hcd]"); if (!t) return; hcpWhose = t.dataset.hcd; render(); $("#hc-rounds")?.scrollIntoView({ behavior: "smooth", block: "start" }); });
const HC_COLORS = ["#4f9dff", "#f0a830", "#3fb26b", "#e0607e", "#a07cf0", "#38c6c6", "#d98c4a", "#9aa63a"];
let hcpPick = null;
function hcpChart(rows, active, shown) {
  const withHist = rows.filter(r => r.history.length > 1);
  const chipRows = withHist.filter(r => shown.includes(r) || (hcpPick || []).includes(r.p));
  if (!hcpPick) {
    const base = state.player && withHist.some(r => r.p === state.player) ? [state.player] : [];
    hcpPick = [...new Set([...base, ...active.filter(r => r.history.length > 1).sort((a, b) => b.n - a.n).map(r => r.p)])].slice(0, 5);
  }
  const picked = hcpPick.map(p => withHist.find(r => r.p === p)).filter(Boolean);
  const chips = `<div class="seg hc-chips" style="margin-bottom:10px">${chipRows.slice().sort((a, b) => a.p.localeCompare(b.p)).map(r => { const i = hcpPick.indexOf(r.p); return `<button type="button" data-hcp="${esc(r.p)}" aria-pressed="${i >= 0}" ${i >= 0 ? `style="background:${HC_COLORS[i % HC_COLORS.length]};border-color:${HC_COLORS[i % HC_COLORS.length]};color:#111"` : ""}>${esc(r.p)}</button>`; }).join("")}</div>`;
  if (!picked.length) return chips + `<p class="muted">Pick a golfer above.</p>`;
  const pts = picked.flatMap(r => r.history), t = d => Date.parse(d);
  const t0 = Math.min(...pts.map(h => t(h.date))), t1 = Math.max(...pts.map(h => t(h.date)));
  const lo = Math.floor(Math.min(...pts.map(h => h.index)) / 5) * 5, hi = Math.ceil(Math.max(...pts.map(h => h.index)) / 5) * 5 || 5;
  const W = chartW(), H = phone() ? 240 : 300, L = 36, B = 22, T = 10;
  const x = d => L + (W - L - 10) * (t1 === t0 ? .5 : (t(d) - t0) / (t1 - t0));
  const y = v => T + (H - T - B) * (1 - (v - lo) / Math.max(1, hi - lo));
  const ticks = []; for (let v = lo; v <= hi; v += (hi - lo) > 20 ? 10 : 5) ticks.push(v);
  const years = []; for (let yr = new Date(t0).getUTCFullYear() + 1; yr <= new Date(t1).getUTCFullYear(); yr++) years.push(yr);
  const lines = picked.map(r => { const c = HC_COLORS[hcpPick.indexOf(r.p) % HC_COLORS.length];
    return `<polyline fill="none" stroke="${c}" stroke-width="2.5" stroke-linejoin="round" points="${r.history.map(h => `${x(h.date).toFixed(1)},${y(h.index).toFixed(1)}`).join(" ")}"/>` +
      r.history.map(h => `<circle cx="${x(h.date).toFixed(1)}" cy="${y(h.index).toFixed(1)}" r="5" fill="${c}" opacity="0" ${tipAttr(`${esc(r.p)} · ${fmtDate(h.date)} · ${fmt(h.index)}`)}/>`).join("") +
      `<circle cx="${x(r.history.at(-1).date)}" cy="${y(r.history.at(-1).index)}" r="4" fill="${c}"/>`; }).join("");
  return chips + `<svg class="chart" viewBox="0 0 ${W} ${H}" role="img" aria-label="Handicap index over time">
    ${ticks.map(v => `<line class="grid" x1="${L}" x2="${W - 10}" y1="${y(v)}" y2="${y(v)}"/><text x="${L - 6}" y="${y(v) + 4}" text-anchor="end">${v}</text>`).join("")}
    ${years.map(yr => { const d = `${yr}-01-01`; return `<line class="grid" x1="${x(d)}" x2="${x(d)}" y1="${T}" y2="${H - B}" opacity=".4"/><text x="${x(d) + 4}" y="${H - 6}">${yr}</text>`; }).join("")}
    ${lines}</svg>`;
}
document.addEventListener("click", e => { const b = e.target.closest("[data-hcp]"); if (!b) return; const p = b.dataset.hcp, i = hcpPick.indexOf(p); if (i >= 0) hcpPick.splice(i, 1); else hcpPick.push(p); render(); });
let hcpWho = "active";
document.addEventListener("click", e => { const b = e.target.closest("[data-hcw]"); if (b) { hcpWho = b.dataset.hcw; render(); } });
// Lower score wins; on a tie, the round on the higher-par course ranks better.
const byBest = (a, b) => a.score - b.score || b.par - a.par;
const adjusted = r => r.holes.reduce((s, h) => s + Math.min(h.score, h.par + 2), 0);

// ---------- shell ----------
// ---------- satellite hole pictures (the same maps as the Hole preview page) ----------
// Holes render as <div class="hphoto" data-c="course" data-h="n"> placeholders; fillPhotos() draws them once the course's map file loads.
let holeIndexP = null;
const holeIndex = () => holeIndexP ||= fetch("holes/index.json", { cache: "no-cache" }).then(r => r.json()).then(a => new Set(a)).catch(() => new Set());
const geoP = new Map();
const holeGeo = course => { if (!geoP.has(course)) geoP.set(course, holeIndex().then(ix => ix.has(course) ? fetch(`holes/${course.replace(/[^a-z0-9]+/gi, "_")}.json`, { cache: "no-cache" }).then(r => r.json()) : null).catch(() => null).then(g => withPublished(g, course))); return geoP.get(course); };
const tourLink = (course, n) => `tour.html#${new URLSearchParams({ c: course, h: n })}`;
const holePh = (course, n, cls = "") => `<div class="hphoto ${cls}" data-c="${esc(course)}" data-h="${n}"></div>`;
function photoHTML(line, w, h, summer = null) {
  const R = Math.PI / 180, merc = (p, z) => { const s = 256 * 2 ** z; return [(p[1] + 180) / 360 * s, (1 - Math.log(Math.tan(p[0] * R) + 1 / Math.cos(p[0] * R)) / Math.PI) / 2 * s]; };
  const tee = line[0], green = line.at(-1), lat = (tee[0] + green[0]) / 2;
  let len = 0; for (let i = 1; i < line.length; i++) { const a = line[i - 1], b = line[i]; len += Math.hypot((b[1] - a[1]) * 111320 * Math.cos(a[0] * R), (b[0] - a[0]) * 110540); }
  const [dx, dy] = [(green[1] - tee[1]) * Math.cos(lat * R), green[0] - tee[0]];
  const brg = Math.atan2(dx, dy) / R;
  const zf = Math.min(18.5, Math.log2(156543.03 * Math.cos(lat * R) * h * 0.8 / Math.max(len, 60)));
  const z = Math.min(17, Math.floor(zf)), s = 2 ** (zf - z);
  const px = line.map(p => merc(p, z)), cx = (Math.min(...px.map(p => p[0])) + Math.max(...px.map(p => p[0]))) / 2, cy = (Math.min(...px.map(p => p[1])) + Math.max(...px.map(p => p[1]))) / 2;
  const r = Math.hypot(w, h) / 2 / s + 8;
  let tiles = "";
  const lay = (level, url) => { const t = 256 * 2 ** (z - level);
    for (let tx = Math.floor((cx - r) / t); tx <= Math.floor((cx + r) / t); tx++) for (let ty = Math.floor((cy - r) / t); ty <= Math.floor((cy + r) / t); ty++) {
      const src = url(level, tx, ty); if (src) tiles += `<img loading="lazy" alt="" src="${src}" style="left:${tx * t - cx}px;top:${ty * t - cy}px;width:${t}px;height:${t}px">`; } };
  if (summer) { const top = Math.max(16, Math.min(18, z - 1)); lay(top - 1, summer.url); lay(top, summer.url); } else lay(z, esriTile);
  const pts = px.map(p => `${(p[0] - cx).toFixed(1)},${(p[1] - cy).toFixed(1)}`).join(" "), [gx, gy] = [px.at(-1)[0] - cx, px.at(-1)[1] - cy], [tx0, ty0] = [px[0][0] - cx, px[0][1] - cy];
  return `<div class="hp-rot" style="transform:translate(${w / 2}px,${h / 2}px) rotate(${-brg}deg) scale(${s})">${tiles}<svg width="1" height="1" style="overflow:visible"><polyline points="${pts}" fill="none" stroke="#fff" stroke-width="${2.2 / s}" stroke-dasharray="${5 / s} ${4 / s}" opacity=".9"/><circle cx="${tx0}" cy="${ty0}" r="${3.5 / s}" fill="#4f9dff" stroke="#fff" stroke-width="${1 / s}"/><circle cx="${gx}" cy="${gy}" r="${4 / s}" fill="#f2d33c" stroke="#111" stroke-width="${1 / s}"/></svg></div>`;
}
async function fillPhotos(root = document) {
  for (const el of root.querySelectorAll(".hphoto:not([data-done])")) {
    el.dataset.done = "1";
    Promise.all([holeGeo(el.dataset.c), wantsSummer() ? summerSet(el.dataset.c) : null]).then(([g, summer]) => {
      const n = Number(el.dataset.h), gh = g?.holes?.find(x => x.n === n) || (n > 9 ? g?.holes?.find(x => x.n === n - 9) : null);
      if (!gh?.line?.length) { el.classList.add("hp-none"); return; }
      if (el.classList.contains("big")) { bigPhoto(el, gh.line, summer); return; }
      el.innerHTML = photoHTML(gh.line, el.clientWidth || 120, el.clientHeight || 180, summer);
    });
  }
}
// The pop-up's picture, with everything Hole preview shows.
async function bigPhoto(el, line, summer) {
  const course = el.dataset.c, n = Number(el.dataset.h), tees = [...(D.layouts.get(course) || [])], find = card => card.find(h => h.hole === n);
  const base = find(D.layouts.get(course)?.get("White") || tees[0]?.[1] || []), dates = await photoDates(course), native = summer ? 19 : await nativeZoom(course, ...line.at(-1));
  if (!el.isConnected) return;
  const rows = tees.map(([t, card]) => [t, find(card)?.yards]).filter(r => r[1]).sort((a, b) => b[1] - a[1]).map(([t, y]) => [t, `${y} yds`]);
  drawHolePicture(el, { line, par: base?.par, yards: base?.yards, rows, dates, summer: dates.summer ? summer : null, native });
}
const redrawPhotos = () => { for (const el of document.querySelectorAll(".hphoto[data-done]")) delete el.dataset.done; fillPhotos(); };
document.addEventListener("click", e => { const b = e.target.closest(".hphoto .mapphoto button"); if (!b || b.getAttribute("aria-pressed") === "true") return; choosePhotos(b.dataset.s === "1"); redrawPhotos(); });
let popWidth = 0; addEventListener("resize", () => { const el = document.querySelector("#holepop .hphoto.big"); if (!el || el.clientWidth === popWidth) return; popWidth = el.clientWidth; delete el.dataset.done; fillPhotos(el.parentElement); });
new MutationObserver(() => fillPhotos()).observe(document.body, { childList: true, subtree: true });

// Click a hole picture: a large view with how the golfer (or the group) plays it, without leaving the page.
let popHole = null;
function holePopup(course, n) {
  popHole = { course, n };
  const rounds = D.rounds.filter(r => r.course === course && (!state.player || r.player === state.player));
  const hs = rounds.flatMap(r => r.holes.filter(h => h.hole === n && !h.condition).map(h => ({ ...h, r }))).sort((a, b) => b.r.date.localeCompare(a.r.date));
  const c = resultCounts(hs), last = hs[0] || D.rounds.filter(r => r.course === course).flatMap(r => r.holes.filter(h => h.hole === n))[0];
  const fir = hs.filter(h => h.fir != null && h.par > 3), gir = hs.filter(h => h.green != null);
  const holesHere = [...new Set(D.rounds.filter(r => r.course === course).flatMap(r => r.holes.map(h => h.hole)))].sort((a, b) => a - b);
  const i = holesHere.indexOf(n), prev = holesHere[i - 1], next = holesHere[i + 1];
  const top = [...hs].sort((a, b) => a.diff - b.diff || b.r.date.localeCompare(a.r.date) || a.r.player.localeCompare(b.r.player)); // best result first, then the newest
  const seg = k => c[k] ? `<i class="r-${k}" style="flex:${c[k]}" title="${LABEL[k]} ${c[k]}"></i>` : "";
  let el = document.querySelector("#holepop");
  if (!el) { el = document.createElement("div"); el.id = "holepop"; document.body.append(el); }
  el.innerHTML = `<div class="hp-back" data-hpclose></div><div class="hp-box" role="dialog" aria-label="${esc(course)} hole ${n}">
    <div class="hp-pic">${holePh(course, n, "big")}</div>
    <div class="hp-side">
      <div class="hp-top"><div><div class="muted">${esc(course)}</div><h2>Hole ${n}</h2>${last ? `<div>Par ${last.par}${last.yards ? ` · ${last.yards} yds` : ""}${last.handicap ? ` · hcp ${last.handicap}` : ""}</div>` : ""}</div>
        <button type="button" class="hp-x" data-hpclose aria-label="Close">×</button></div>
      ${state.player ? `<h3>How ${esc(state.player)} plays it</h3>` : ""}
      ${hs.length ? `<div class="kp3"><div><b>${fmt(avg(hs.map(h => h.score)), 2)}</b><span>avg score</span></div><div><b>${avg(hs.map(h => h.diff)) >= 0 ? "+" : ""}${fmt(avg(hs.map(h => h.diff)), 2)}</b><span>vs par</span></div><div><b>${hs.length}</b><span>times played</span></div></div>
      <div class="ht-bar big">${RESULTS.map(seg).join("")}</div>
      <div class="hp-counts">${RESULTS.filter(k => c[k]).map(k => `<span><i class="r-${k}"></i>${LABEL[k]} ${c[k]}</span>`).join("")}</div>
      <div class="kp3">${fir.length ? `<div><b>${pct(fir.filter(h => h.fir).length, fir.length)}</b><span>fairways</span></div>` : ""}${gir.length ? `<div><b>${pct(gir.filter(h => h.green !== "miss").length, gir.length)}</b><span>greens in reg</span></div><div><b>${gir.filter(h => h.green === "sgir").length}</b><span>super greens</span></div>` : ""}</div>
      <h4>Top scores</h4><div class="reslist" tabindex="0" role="region" aria-label="Top scores"><table class="data"><thead><tr><th>Name</th><th>Result</th><th>Date</th><th></th></tr></thead><tbody>${top.map(x => `<tr><td>${esc(x.r.player)}</td><td><span class="res r-${resultName(x.diff)}">${x.score === 1 ? "Ace" : LABEL[resultName(x.diff)]} · ${x.score}</span></td><td>${fmtDate(x.r.date)}</td><td>${fgMarks(x)}</td></tr>`).join("")}</tbody></table></div>`
      : `<p class="muted">No scores on this hole${state.player ? ` for ${esc(state.player)}` : ""} yet.</p>`}
      <div class="hp-nav"><button type="button" class="btn" data-dir="prev" ${prev ? `data-hpgo="${prev}"` : "disabled"}>← Hole ${prev || ""}</button><button type="button" class="btn" data-dir="next" ${next ? `data-hpgo="${next}"` : "disabled"}>Hole ${next || ""} →</button><a class="btn" href="${tourLink(course, n)}">Open in Hole preview</a></div>
    </div></div>`;
  el.hidden = false; document.body.classList.add("hp-open");
}
// Fairway / green marks for one hole, shown only when hit: F on the left, G (or GG for a super green) on the right.
const fgMarks = h => {
  const f = h.par > 3 && h.fir ? `<i class="fg-f">F</i>` : "<span></span>", g = h.green === "sgir" ? `<i class="fg-g sg">GG</i>` : h.green === "gir" ? `<i class="fg-g">G</i>` : "<span></span>";
  return `<span class="fg">${f}${g}</span>`;
};
const closeHolePop = () => { const el = document.querySelector("#holepop"); if (el) { el.hidden = true; el.innerHTML = ""; } document.body.classList.remove("hp-open"); popHole = null; };
document.addEventListener("click", e => {
  if (e.target.closest("[data-hpclose]")) { closeHolePop(); return; }
  const go = e.target.closest("[data-hpgo]"); if (go && popHole) { holePopup(popHole.course, Number(go.dataset.hpgo)); return; }
  const a = e.target.closest('#view a[href^="tour.html#"]'); if (!a || e.ctrlKey || e.metaKey || e.shiftKey || e.button) return;
  const q = new URLSearchParams(a.getAttribute("href").split("#")[1]); e.preventDefault(); e.stopPropagation(); holePopup(q.get("c"), Number(q.get("h")));
}, true);
document.addEventListener("keydown", e => { if (!popHole) return; if (e.key === "Escape") closeHolePop(); else if (e.key === "ArrowLeft" || e.key === "ArrowRight") document.querySelector(`#holepop [data-dir="${e.key === "ArrowLeft" ? "prev" : "next"}"][data-hpgo]`)?.click(); });

// One card per hole: picture, par and yards, then how the group plays it.
function holeTile(course, row, extra = "") {
  const c = row.c, n = row.hs.length || 1, seg = k => c[k] ? `<i class="r-${k}" style="flex:${c[k]}" title="${LABEL[k]} ${c[k]}"></i>` : "";
  return `<a class="htile" href="${tourLink(course, row.hole)}" title="Open hole ${row.hole} in Hole preview">
    ${holePh(course, row.hole)}
    <div class="ht-cap"><b>${row.hole}</b> <span>par ${row.par}${row.yards ? ` · ${row.yards}` : ""}</span></div>
    <div class="ht-stat"><b>${row.over >= 0 ? "+" : ""}${fmt(row.over, 2)}</b> <span class="muted">avg · ${n} played</span></div>
    <div class="ht-bar">${RESULTS.map(seg).join("")}</div>${extra}</a>`;
}
// The round as 18 pictures with the score on each.
function roundStrip(r, at = 0) {
  if (r.pieces) return r.pieces.map(p => roundStrip(p, at)).join("");
  return `<div class="rstrip">${r.holes.map(h => `<a class="rs-hole${h.hole === at ? " at" : ""}" href="${tourLink(r.course, h.hole)}" title="Hole ${h.hole} · par ${h.par}${h.yards ? ` · ${h.yards} yds` : ""}">${holePh(r.course, h.hole, "small")}<span class="rs-n">${h.hole}</span><span class="rs-s r-${resultName(h.diff)}">${h.score}</span></a>`).join("")}</div>`;
}

// ---------- My stats and The best ----------
const openSections = new Map(); let golferPages = null, golferData = null;
function golferViews() {
  if (golferData !== D) { golferData = D; golferPages = makeGolferViews({ D, state, esc, fmt, pct, avg, fmtDate, toPar, RESULTS, LABEL, COLORS, resultCounts, resultName, accuracy, cardsOf, fullCards, byBest, rid, scorecard, partnersOf, outingKey, complexOf, lineChart, hbars, flow, bestHolesFor, holeTile, holePh, handicapRows, summaryText, tipAttr, openSections }); }
  return golferPages;
}
function showGolfer(p, remember) { state.me = p; if (remember) { try { localStorage.setItem(ME_KEY, p); } catch {} } state.view = "me"; writeHash(); render(); scrollTo({ top: 0 }); }
document.addEventListener("change", e => {
  if (e.target.matches("[data-mesel]") && e.target.value) showGolfer(e.target.value, !remembered());
  if (e.target.matches("[data-span]")) { state.span = e.target.value; writeHash(); render(); }
});
document.addEventListener("click", e => {
  const m = e.target.closest("[data-me]"); if (m) { showGolfer(m.dataset.me, !remembered()); return; }
  const k = e.target.closest("[data-why]"); if (k) { const w = $("#why"), on = k.getAttribute("aria-expanded") === "true"; document.querySelectorAll("[data-why]").forEach(x => x.setAttribute("aria-expanded", "false")); if (!on) { k.setAttribute("aria-expanded", "true"); w.innerHTML = JSON.parse(w.dataset.list)[k.dataset.why]; } else w.textContent = "Tap a number to see what it means and where you rank."; return; }
  const h = e.target.closest("[data-gohcp]"); if (h) { hcpWhose = h.dataset.gohcp; state.view = "handicaps"; writeHash(); render(); $("#hc-rounds")?.scrollIntoView({ block: "start" }); return; }
  const c = e.target.closest("[data-mycourse]"); if (c) { state.player = state.me; state.course = c.dataset.mycourse; rememberCourse(state.course); state.year = /^\d+$/.test(state.span) ? state.span : ""; state.window = state.span === "12m" ? "365" : ""; state.view = "course"; writeHash(); fillFilters(); render(); scrollTo({ top: 0 }); return; }
  const a = e.target.closest("[data-secall]"); if (a) document.querySelectorAll("#view details.sec").forEach(d => { d.open = a.dataset.secall === "1"; });
});
document.addEventListener("toggle", e => { if (e.target.matches?.("details.sec")) { openSections.set(e.target.dataset.sec, e.target.open); if (e.target.open) applySorts(); } }, true);

function render() {
  tipStore.clear(); tipN = 0; skInfo.clear(); skN = 0;
  document.querySelectorAll(".view-tabs button").forEach(b => b.setAttribute("aria-selected", String(b.dataset.view === state.view)));
  const more = $("#more-tab"); if (more) { more.value = MORE.some(([k]) => k === state.view) ? state.view : ""; more.classList.toggle("on", Boolean(more.value)); }
  document.body.dataset.view = state.view; closeTip();
  const fn = { overview, rounds: roundsView, me: () => golferViews().meView(), best: () => golferViews().leadersView(), course: courseView, holes: holesView, years: yearsView, golfers: golfersView, map: mapView, trophies: trophiesView, handicaps: handicapsView }[state.view] || overview;
  $("#view").innerHTML = fn();
  applySorts(); addHelp();
}
// ---------- click a column name to sort any table ----------
const sorts = new Map(); // "view|card title|table #" -> { col, dir }
const tableKey = t => { const c = t.closest(".card"); const all = [...(c || document).querySelectorAll("table.data")]; return `${state.view}|${c?.querySelector("h2")?.textContent || ""}|${all.indexOf(t)}`; };
const cellVal = td => {
  if (td?.dataset.v) return td.dataset.v;
  const t = (td?.textContent || "").trim();
  if (!t || t === "–" || t === "-" || /^needs/.test(t)) return null;
  const best = t.match(/^best (\d+) of (\d+)/); if (best) return +best[2] * 100 + +best[1];
  if (/^E$/.test(t)) return 0;
  const num = t.replace(/,/g, "").match(/^[+−-]?\d+(\.\d+)?/);
  if (num && !/^\d{4}-\d{2}-\d{2}/.test(t) && !/^\d{1,2}\/\d{1,2}\/\d{2,4}/.test(t)) return parseFloat(num[0].replace("−", "-"));
  const d = Date.parse(t); if (!isNaN(d) && /\d{4}/.test(t)) return d;
  return t.toLowerCase();
};
function sortTable(t, col, dir) {
  const tb = t.tBodies[0]; if (!tb) return;
  const rows = [...tb.rows], vals = new Map(rows.map(r => [r, cellVal(r.cells[col])]));
  rows.sort((a, b) => { const x = vals.get(a), y = vals.get(b); if (x == null) return y == null ? 0 : 1; if (y == null) return -1;
    const c = typeof x === "number" && typeof y === "number" ? x - y : String(x).localeCompare(String(y), undefined, { numeric: true }); return dir * c; });
  tb.append(...rows);
  [...t.tHead.rows[0].cells].forEach((th, i) => th.setAttribute("aria-sort", i === col ? (dir > 0 ? "ascending" : "descending") : "none"));
}
function applySorts() { document.querySelectorAll("#view table.data").forEach(t => { if (!t.tHead || t.classList.contains("nosort")) return; t.classList.add("sortable"); const s = sorts.get(tableKey(t)); if (s) sortTable(t, s.col, s.dir); }); }
document.addEventListener("click", e => {
  const th = e.target.closest("table.data thead th"); if (!th || th.closest("table.nosort")) return;
  const t = th.closest("table"), col = th.cellIndex, k = tableKey(t), cur = sorts.get(k);
  const first = [...t.tBodies[0].rows].map(r => cellVal(r.cells[col])).find(v => v != null);
  const dir = cur?.col === col ? -cur.dir : (typeof first === "number" ? -1 : 1);
  sorts.set(k, { col, dir }); sortTable(t, col, dir);
});
function shell() {
  $(".view-tabs").innerHTML = VIEWS.map(([k, l]) => `<button role="tab" type="button" data-view="${k}">${l}</button>`).join("") + `<select id="more-tab" aria-label="More stats"><option value="">More…</option>${MORE.map(([k, l]) => `<option value="${k}">${l}</option>`).join("")}</select>`;
  const go = v => { state.view = v; if (v === "me") state.me = state.me || remembered(); writeHash(); render(); };
  $(".view-tabs").addEventListener("click", e => { const b = e.target.closest("[data-view]"); if (b) go(b.dataset.view); });
  $("#more-tab").addEventListener("change", e => { if (e.target.value) go(e.target.value); });
}
addEventListener("hashchange", () => { const was = state.course; readHash(); if (state.course !== was) rememberCourse(state.course); if (D) { fillFilters(); render(); } });
(async function start() {
  readHash(); shell();
  const cached = cachedData();
  if (cached) { D = expand(cached); fillFilters(); render(); }
  try {
    D = await loadData(); outings = null; hcpCache = null; fillFilters(); render();
    const last = D.rounds.reduce((m, r) => r.date > m ? r.date : m, "");
    $("#data-note").textContent = `${D.rounds.length.toLocaleString()} rounds · ${D.holes.length.toLocaleString()} holes · ${D.players.length} golfers · latest round ${last ? fmtDate(last) : "–"}${D.offline ? " · offline copy" : ""}`;
  } catch { if (!D) $("#view").innerHTML = `<p class="notice warn">Couldn't load the golf database. Check your connection and refresh.</p>`; }
})();

