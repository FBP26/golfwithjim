import { loadData, cachedData, expand, esc } from "./golf-data.js?v=20261215b";

const $ = s => document.querySelector(s);
const OUT = [["good", "Birdie+", "var(--birdie)"], ["par", "Par", "#3d6b50"], ["bogey", "Bogey", "#b9772f"], ["worse", "Double+", "#8a3b1e"]];
const outOf = h => h.diff < 0 ? "good" : h.diff === 0 ? "par" : h.diff === 1 ? "bogey" : "worse";
const TEE = [["fw", "Fairway hit"], ["nofw", "Fairway missed"]];
const APP = [["sg", "Super green"], ["g", "Green in reg"], ["miss", "Missed green"]];
const appOf = h => h.green === "sgir" ? "sg" : h.green === "gir" ? "g" : "miss";
const pct = (a, b) => b ? `${Math.round(100 * a / b)}%` : "–";
const signed = v => v == null || isNaN(v) ? "–" : `${v >= 0 ? "+" : ""}${v.toFixed(2)}`;
const avg = a => a.length ? a.reduce((s, x) => s + x, 0) / a.length : NaN;
// Average strokes over par → cell color: green when good, brown/red when costly.
const heat = v => { const t = Math.max(0, Math.min(1, (v + 0.5) / 2.5)); const c = [[47, 98, 201], [61, 107, 80], [185, 119, 47], [138, 59, 30]]; const i = Math.min(2, Math.floor(t * 3)), f = t * 3 - i;
  const m = (a, b) => Math.round(a + (b - a) * f); return `rgb(${m(c[i][0], c[i + 1][0])},${m(c[i][1], c[i + 1][1])},${m(c[i][2], c[i + 1][2])})`; };
const counts = hs => Object.fromEntries(OUT.map(([k]) => [k, hs.filter(h => outOf(h) === k).length]));
const bar = (hs, cls = "mbar") => { const c = counts(hs); return `<div class="${cls}">${OUT.map(([k, l, col]) => c[k] ? `<i style="flex:${c[k]};background:${col}" title="${l} ${c[k]}"></i>` : "").join("")}</div>`; };
const key = `<div class="keyrow">${OUT.map(([, l, c]) => `<span><i style="background:${c}"></i>${l}</span>`).join("")}</div>`;
const card = (tag, title, explain, body) => `<section class="card"><span class="pv-tag">${tag}</span><h2>${title}</h2><p class="explain">${explain}</p>${body}</section>`;

let D = null;
function render() {
  const who = $("#pv-player").value;
  const hs = D.rounds.filter(r => !who || r.player === who).flatMap(r => r.holes).filter(h => h.fir != null && h.green != null && h.par > 3 && !h.condition);
  if (!hs.length) { $("#pv").innerHTML = `<p class="muted">No tracked fairways and greens for ${esc(who || "anyone")}.</p>`; return; }
  const teeOf = h => h.fir ? "fw" : "nofw";
  const sel = (t, a) => hs.filter(h => (!t || teeOf(h) === t) && (!a || appOf(h) === a));
  $("#pv").innerHTML = [current(hs, sel), matrix(hs, sel), sankey(hs, teeOf), stacked(hs, sel), cost(hs, sel), funnel(hs, sel)].join("");
}

// 0. Today's table, for comparison.
function current(hs, sel) {
  const groups = [["Fairway + green", h => h.fir && h.green !== "miss"], ["Fairway, missed green", h => h.fir && h.green === "miss"], ["Missed fairway, hit green", h => !h.fir && h.green !== "miss"], ["Missed both", h => !h.fir && h.green === "miss"], ["Super green hit", h => h.green === "sgir"], ["Super green missed", h => h.green !== "sgir"]];
  return card("Now", "Today's table", "For comparison: share of results after each combination.", `<div class="scroll"><table class="data"><thead><tr><th>Tee shot → approach</th><th class="n">Holes</th>${OUT.map(([, l]) => `<th class="n">${l}</th>`).join("")}</tr></thead><tbody>${groups.map(([l, f]) => { const g = hs.filter(f), c = counts(g);
    return `<tr><td>${l}</td><td class="n">${g.length}</td>${OUT.map(([k]) => `<td class="n">${pct(c[k], g.length)}</td>`).join("")}</tr>`; }).join("")}</tbody></table></div>`);
}

// 1. 2 × 3 matrix: tee shot down the side, approach across the top; each cell colored by strokes over par.
function matrix(hs, sel) {
  const cell = (t, a) => { const g = sel(t, a), v = avg(g.map(h => h.diff));
    return `<div class="cell" style="background:${g.length ? heat(v) : "var(--bg)"}"><b>${g.length ? signed(v) : "–"}</b><small>${g.length} holes · ${pct(g.length, hs.length)} of all</small>${g.length ? bar(g) : ""}<small>${g.length ? `${pct(counts(g).good + counts(g).par, g.length)} par or better` : ""}</small></div>`; };
  return card("Option A", "Matrix", "Tee shot down the side, approach across the top. Big number = average strokes over par; color runs blue (good) to dark red (costly). The bar is the spread of results.",
    `<div class="mx"><div></div>${APP.map(([, l]) => `<div class="hd">${l}</div>`).join("")}${TEE.map(([t, tl]) => `<div class="rh">${tl}</div>${APP.map(([a]) => cell(t, a)).join("")}`).join("")}</div>${key}`);
}

// 2. Sankey: tee shot → approach → result, band widths = number of holes.
function sankey(hs, teeOf) {
  const W = 640, H = 360, nodeW = 14, gap = 12, cols = [20, 290, 560];
  const levels = [TEE.map(([k, l]) => ({ k, l })), APP.map(([k, l]) => ({ k, l })), OUT.map(([k, l, c]) => ({ k, l, c }))];
  const key0 = h => teeOf(h), key1 = h => appOf(h), key2 = h => outOf(h);
  const tot = hs.length, scale = (H - gap * 3) / tot;
  levels.forEach((lv, i) => { let y = 0; for (const n of lv) { n.n = hs.filter(h => [key0, key1, key2][i](h) === n.k).length; n.h = Math.max(2, n.n * scale); n.y = y; n.x = cols[i]; n.inY = n.y; n.outY = n.y; y += n.h + gap; } });
  const teeCol = { fw: "#3d8f5f", nofw: "#9a8a5a" }, appCol = { sg: "#c9a227", g: "#4f9dff", miss: "#7a7f86" };
  const links = [];
  for (const a of levels[0]) for (const b of levels[1]) { const n = hs.filter(h => key0(h) === a.k && key1(h) === b.k).length; if (n) links.push({ a, b, n, c: teeCol[a.k] }); }
  for (const a of levels[1]) for (const b of levels[2]) { const n = hs.filter(h => key1(h) === a.k && key2(h) === b.k).length; if (n) links.push({ a, b, n, c: appCol[a.k] }); }
  const paths = links.map(L => { const w = L.n * scale, y0 = L.a.outY + w / 2, y1 = L.b.inY + w / 2; L.a.outY += w; L.b.inY += w; const x0 = L.a.x + nodeW, x1 = L.b.x, mx = (x0 + x1) / 2;
    return `<path d="M${x0},${y0} C${mx},${y0} ${mx},${y1} ${x1},${y1}" stroke="${L.c}" stroke-width="${Math.max(1, w)}" fill="none" opacity=".45"><title>${L.a.l} → ${L.b.l}: ${L.n} (${pct(L.n, L.a.n)} of ${L.a.l.toLowerCase()})</title></path>`; }).join("");
  const nodes = levels.flatMap((lv, i) => lv.map(n => `<rect x="${n.x}" y="${n.y}" width="${nodeW}" height="${n.h}" rx="3" fill="${i === 0 ? teeCol[n.k] : i === 1 ? appCol[n.k] : n.c}"/>
    <text x="${i === 2 ? n.x - 6 : n.x + nodeW + 6}" y="${n.y + n.h / 2}" dy="-2" text-anchor="${i === 2 ? "end" : "start"}">${n.l}</text><text class="sub" x="${i === 2 ? n.x - 6 : n.x + nodeW + 6}" y="${n.y + n.h / 2}" dy="12" text-anchor="${i === 2 ? "end" : "start"}">${n.n} · ${pct(n.n, tot)}</text>`)).join("");
  return card("Option B", "Sankey", "Follow the holes from the tee shot to the approach to the result. Band width = number of holes. Hover a band for the count.",
    `<svg class="sk" viewBox="0 0 ${W} ${H}" width="100%" role="img" aria-label="Tee shot to approach to result">${paths}${nodes}</svg>`);
}

// 3. 100% stacked bars, one per combination (a visual version of today's table).
function stacked(hs, sel) {
  const rows = TEE.flatMap(([t, tl]) => APP.map(([a, al]) => [`${tl.replace(" hit", "").replace("Fairway missed", "Missed fairway")} → ${al}`, sel(t, a)]));
  return card("Option C", "Stacked bars", "Each combination as one bar, split by result. Easiest to compare at a glance; the number on the right is how many holes.",
    rows.map(([l, g]) => { const c = counts(g); return `<div class="sb-row"><span>${l}</span><div class="sb">${OUT.map(([k, , col]) => c[k] ? `<span style="flex:${c[k]};background:${col}" title="${c[k]}">${c[k] / g.length >= .09 ? pct(c[k], g.length) : ""}</span>` : "").join("")}</div><span class="n">${g.length}</span></div>`; }).join("") + key);
}

// 4. What each miss costs: strokes over par per combination, plus the headline differences.
function cost(hs, sel) {
  const rows = TEE.flatMap(([t, tl]) => APP.map(([a, al]) => ({ l: `${tl.replace(" hit", "").replace("Fairway missed", "Missed fairway")} → ${al}`, v: avg(sel(t, a).map(h => h.diff)), n: sel(t, a).length }))).filter(r => r.n);
  const max = Math.max(...rows.map(r => r.v), 1), min = Math.min(0, ...rows.map(r => r.v));
  const d = (x, y) => avg(x.map(h => h.diff)) - avg(y.map(h => h.diff));
  const fwCost = d(sel("nofw"), sel("fw")), grCost = d(sel(null, "miss"), hs.filter(h => h.green !== "miss")), sgGain = d(sel(null, "g"), sel(null, "sg"));
  return card("Option D", "What each miss costs", "Average strokes over par for each combination, shortest bar = best. The boxes put a number on each mistake.",
    rows.sort((a, b) => a.v - b.v).map(r => `<div class="cost-row"><span>${r.l}</span><div class="cost-track"><div class="cost-fill" style="width:${Math.max(3, 100 * (r.v - min) / (max - min))}%;background:${heat(r.v)}"></div></div><b>${signed(r.v)}</b></div>`).join("") +
    `<div class="callouts"><div><b>${signed(fwCost)}</b><span>strokes when the fairway is missed</span></div><div><b>${signed(grCost)}</b><span>strokes when the green is missed</span></div><div><b>${signed(-sgGain)}</b><span>strokes on a super green vs. a regular green</span></div></div>`);
}

// 5. Funnel: how holes narrow from tee shot to approach to par-or-better.
function funnel(hs, sel) {
  const good = g => g.filter(h => h.diff <= 0).length;
  const col = (title, items) => `<div class="fn-col"><h4>${title}</h4>${items.map(([l, n, of, c]) => `<div class="fn-box" style="background:${c}"><b>${pct(n, of)}</b>${l}<br><small>${n} of ${of}</small></div>`).join("")}</div>`;
  const fw = sel("fw"), nofw = sel("nofw");
  return card("Option E", "Funnel", "Read left to right: how often each step goes right, and how often that turns into par or better.",
    `<div class="fn">${col("Tee shot", [["Fairway hit", fw.length, hs.length, "#3d8f5f"], ["Fairway missed", nofw.length, hs.length, "#9a8a5a"]])}
     ${col("Approach", [["Green from fairway", fw.filter(h => h.green !== "miss").length, fw.length, "#4f9dff"], ["Green from a miss", nofw.filter(h => h.green !== "miss").length, nofw.length, "#4f9dff"], ["Super green (all)", hs.filter(h => h.green === "sgir").length, hs.length, "#c9a227"]])}
     ${col("Par or better", [["After green in reg", good(hs.filter(h => h.green !== "miss")), hs.filter(h => h.green !== "miss").length, "#3d6b50"], ["After missing the green", good(sel(null, "miss")), sel(null, "miss").length, "#8a3b1e"]])}</div>`);
}

(async function start() {
  const fill = () => { const players = [...new Set(D.rounds.map(r => r.player))].map(p => [p, D.rounds.filter(r => r.player === p).length]).sort((a, b) => b[1] - a[1]);
    const cur = $("#pv-player").value || new URLSearchParams(location.hash.slice(1)).get("player") || "Jim";
    $("#pv-player").innerHTML = `<option value="">Everyone</option>${players.map(([p, n]) => `<option value="${esc(p)}">${esc(p)} (${n})</option>`).join("")}`; $("#pv-player").value = cur; };
  const cached = cachedData(); if (cached) { D = expand(cached); fill(); render(); }
  try { D = await loadData(); fill(); render(); } catch { if (!D) $("#pv").innerHTML = `<p class="notice warn">Couldn't load the golf data.</p>`; }
  $("#pv-player").addEventListener("change", () => { history.replaceState(null, "", `#player=${encodeURIComponent($("#pv-player").value)}`); render(); });
})();
