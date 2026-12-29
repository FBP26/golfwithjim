// Hole preview: walk a course hole by hole on satellite imagery (tee at the bottom, green at the top),
// with distances to the green and how the group has played each hole.
// Hole outlines come from OpenStreetMap (saved as holes/<course>.json); imagery from Esri World Imagery.
import { loadData, cachedData, expand, esc, toPar, fmtDate, resultName, RESULTS } from "./golf-data.js?v=20261229q";
import { slugOf as slug, esriTile, wantsSummer, choosePhotos, photoDates, summerSet, summerLayers } from "./photos.js?v=20261229e";
import { driveMark } from "./drive.js?v=20261229q";
import { publishedLines, withLines, withPublished, isPublished, publishLine } from "./hole-lines.js?v=20261229p";

const $ = s => document.querySelector(s);
const LABEL = { eagle: "Eagle", birdie: "Birdie", par: "Par", bogey: "Bogey", double: "Double", triple: "Triple" };
let D = null, index = new Set(), geo = null;
const state = { course: "", hole: 0, tees: "", player: "" };
const cache = new Map();

// ---------- geometry helpers (meters on a local flat plane; fine at hole scale) ----------
const rad = d => d * Math.PI / 180;
const toXY = (p, o) => [(p[1] - o[1]) * 111320 * Math.cos(rad(o[0])), (p[0] - o[0]) * 110540];
const toLL = (xy, o) => [o[0] + xy[1] / 110540, o[1] + xy[0] / (111320 * Math.cos(rad(o[0])))];
const meters = (a, b) => { const o = a; const [x, y] = toXY(b, o); return Math.hypot(x, y); };
const bearing = (a, b) => { const [x, y] = toXY(b, a); return (Math.atan2(x, y) * 180 / Math.PI + 360) % 360; };
const YD = 1.09361;
function pathLen(line) { let s = 0; for (let i = 1; i < line.length; i++) s += meters(line[i - 1], line[i]); return s; }
// point on the path that is `m` meters back from the green end
function pointFromGreen(line, m) {
  let left = m;
  for (let i = line.length - 1; i > 0; i--) {
    const seg = meters(line[i], line[i - 1]);
    if (left <= seg) { const t = left / seg; return [line[i][0] + (line[i - 1][0] - line[i][0]) * t, line[i][1] + (line[i - 1][1] - line[i][1]) * t]; }
    left -= seg;
  }
  return null;
}

// ---------- map: a big square map inside a portrait window, rotated so the hole runs bottom to top ----------
let map, layer, tiles;
function setupMap() {
  setTimeout(() => map.on("click", e => { if (!trace) return; trace.pts.push([e.latlng.lat, e.latlng.lng]); renderTrace(); }), 0);
  // Fixed zoom limits: without them, swapping photo layers makes Leaflet drop to whatever the remaining layer allows.
  map = L.map("t-map", { minZoom: 0, maxZoom: 22, zoomControl: false, attributionControl: false, dragging: false, scrollWheelZoom: false, doubleClickZoom: false, boxZoom: false, keyboard: false, touchZoom: false, zoomSnap: 0, fadeAnimation: false, zoomAnimation: false });
  tiles = L.tileLayer("https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}", { maxNativeZoom: 19, maxZoom: 22 }).addTo(map);
  layer = L.layerGroup().addTo(map);
  map.on("moveend", () => {
    if (!placing && !trace && !state.hole && base) setZoomed(Math.abs(map.getZoom() - base.zoom) > 0.02 || map.project(map.getCenter()).distanceTo(map.project(base.center)) > 4); // the overview's own zoom and drag
    recheckBox();
  });
}
let mapAngle = 0; // how far the map is turned; finger moves have to be turned the same way
function sizeMap(angle) {
  mapAngle = angle;
  const view = $("#t-view"), W = view.clientWidth, H = view.clientHeight, Dg = Math.ceil(Math.hypot(W, H)) + 4;
  const el = $("#t-map");
  Object.assign(el.style, { width: `${Dg}px`, height: `${Dg}px`, left: `${(W - Dg) / 2}px`, top: `${(H - Dg) / 2}px`, transform: `rotate(${-angle}deg)` });
  map.invalidateSize({ animate: false });
  return { W, H };
}
// Fit a set of points so that, after rotating by `angle`, they fill the visible window.
function fitRotated(points, angle, { pad = 0.86, maxZoom = 20.3 } = {}) {
  const { W, H } = sizeMap(angle);
  const o = points[0], a = rad(angle);
  const uv = points.map(p => { const [x, y] = toXY(p, o); return [x * Math.cos(a) - y * Math.sin(a), x * Math.sin(a) + y * Math.cos(a)]; });
  const us = uv.map(p => p[0]), vs = uv.map(p => p[1]);
  const [u0, u1, v0, v1] = [Math.min(...us), Math.max(...us), Math.min(...vs), Math.max(...vs)];
  const mpp = Math.max((u1 - u0 + 30) / (W * pad), (v1 - v0 + 30) / (H * pad), 0.08);
  const cu = (u0 + u1) / 2, cv = (v0 + v1) / 2;
  const cx = cu * Math.cos(a) + cv * Math.sin(a), cy = -cu * Math.sin(a) + cv * Math.cos(a);
  const center = toLL([cx, cy], o);
  const zoom = Math.min(maxZoom, Math.log2(156543.03392 * Math.cos(rad(center[0])) / mpp));
  map.setView(center, zoom, { animate: false });
}
// ---------- zoom and move a single hole ----------
// The hole map is turned on the page, so Leaflet's own drag and pinch would go the wrong way. These do the same job on the turned map.
let base = null, zoomed = false, viewKey = "", viewSize = "";
const turned = (x, y) => { const a = rad(mapAngle); return L.point(x * Math.cos(a) - y * Math.sin(a), x * Math.sin(a) + y * Math.cos(a)); };
const freeView = () => state.hole && !trace && base; // single holes; the overview uses Leaflet's own controls
function fromMiddle(cx, cy) { const b = $("#t-view").getBoundingClientRect(); return turned(cx - b.left - b.width / 2, cy - b.top - b.height / 2); }
// Zoom to `zoom`, keeping the spot that was at `from` (from the middle of the map) under `to`.
function zoomHole(zoom, from = L.point(0, 0), to = from, moving = false) {
  zoom = Math.max(base.zoom - (moving ? 0.6 : 0), Math.min(22, zoom)); // pinching past the normal size springs back
  const spot = map.project(map.getCenter(), map.getZoom()).add(from).multiplyBy(map.options.crs.scale(zoom) / map.options.crs.scale(map.getZoom()));
  const center = map.unproject(spot.subtract(to), zoom);
  map._move(center, zoom, moving ? { pinch: true, round: false } : undefined);
  if (!moving) { map._moveEnd(true); if (zoom < base.zoom + 0.15) { resetHole(); return; } }
  setZoomed(Math.abs(zoom - base.zoom) > 0.02 || map.project(center, zoom).distanceTo(map.project(base.center, zoom)) > 4);
}
function setZoomed(on) { zoomed = Boolean(on); $("#t-view").classList.toggle("zoomed", zoomed); }
function resetHole() { if (!base) return; map.setView(base.center, base.zoom, { animate: false }); setZoomed(false); }
// After a hole is drawn: remember its normal view, and keep the zoom if it's the same hole being redrawn.
function holeDrawn(prev) {
  const v = $("#t-view"), key = `${state.course}|${state.hole}`;
  base = { center: map.getCenter(), zoom: map.getZoom() };
  viewSize = `${v.clientWidth}x${v.clientHeight}`;
  const keep = prev && state.hole && key === viewKey;
  viewKey = key; setZoomed(false);
  if (keep) { map.setView(prev.center, prev.zoom, { animate: false }); setZoomed(true); }
}
const label = (text, cls, angle, shift = 0) => L.divIcon({ className: "tlab", html: `<span class="${cls}" style="transform:rotate(${angle}deg) translate(${shift}px,0) translate(-50%,-50%)">${text}</span>`, iconSize: [0, 0] });
const FEAT = {
  fairway: { color: "#9be38f", weight: 0, fillOpacity: 0.12 },
  green: { color: "#c8ffb8", weight: 2, fillOpacity: 0.18 },
  tee: { color: "#ffffff", weight: 1.5, fillOpacity: 0.12 },
  bunker: { color: "#f6e7b8", weight: 1, fillOpacity: 0.22 },
  water: { color: "#5cb8ff", weight: 1, fillOpacity: 0.22 },
};

// ---------- yardage box on the map ----------
// It goes wherever no hole, label or button is. If the normal view leaves no room, the map is shifted, then shrunk, just enough.
let placing = false, avoid = null; // avoid: what the box must stay off, for the map that's showing
const onScreen = ll => { const p = map.latLngToContainerPoint(ll).subtract(map.getSize().divideBy(2)), a = rad(mapAngle); return [p.x * Math.cos(a) + p.y * Math.sin(a), -p.x * Math.sin(a) + p.y * Math.cos(a)]; }; // from the middle of the view
// Points every few pixels along the lines, plus the labels as boxes hung on a point.
function mapThings(lines) {
  const dots = [];
  for (const line of lines) { const q = line.map(onScreen);
    for (let i = 0; i < q.length; i++) { const a = q[i], b = q[i + 1] || a, n = Math.max(1, Math.min(200, Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / 6))); for (let k = 0; k < n; k++) dots.push([a[0] + (b[0] - a[0]) * k / n, a[1] + (b[1] - a[1]) * k / n]); } }
  const v = $("#t-view").getBoundingClientRect(), mx = v.left + v.width / 2, my = v.top + v.height / 2;
  const tags = []; layer.eachLayer(m => { const el = m.getIcon && m.getElement()?.firstElementChild; if (!el) return; const b = el.getBoundingClientRect(), [x, y] = onScreen(m.getLatLng()); tags.push([x, y, b.left - mx - x, b.top - my - y, b.right - mx - x, b.bottom - my - y]); });
  return { dots, tags };
}
function boxSpots(w, h, W, H, stay) {
  const L0 = 8, R0 = W - w - 8, ys = [H - h - 8, H - h - 20, 8, ...stay.map(b => b[3] + 8)]; for (let y = H - h - 32; y > 8; y -= 16) ys.push(y);
  const out = []; for (const y of ys) for (const x of [L0, R0]) out.push([x, y]); for (const y of [H - h - 8, 8]) out.push([(W - w) / 2, y]);
  return out.filter(([x, y]) => y >= 8 && y + h <= H - 6 && x >= 4 && x + w <= W - 4 && !stay.some(b => x < b[2] + 6 && x + w > b[0] - 6 && y < b[3] + 6 && y + h > b[1] - 6));
}
// Is a box at (x, y) clear of everything, with the map scaled by k and moved by (dx, dy)?
function clearAt([x, y], w, h, W, H, t, gap, k = 1, dx = 0, dy = 0) {
  const l = x - W / 2, u = y - H / 2, g = gap * k;
  for (const [a, b] of t.dots) { const X = a * k + dx, Y = b * k + dy; if (X > l - g && X < l + w + g && Y > u - g && Y < u + h + g) return false; }
  for (const [a, b, x0, y0, x1, y1] of t.tags) { const X = a * k + dx, Y = b * k + dy; if (X + x1 > l - 3 && X + x0 < l + w + 3 && Y + y1 > u - 3 && Y + y0 < u + h + 3) return false; }
  return true;
}
function boxParts() {
  const v = $("#t-view"), box = $("#t-yards"), b = v.getBoundingClientRect(), W = v.clientWidth, H = v.clientHeight;
  const stay = ["#t-photo", ".tour-attr"].map(q => v.querySelector(q)).filter(e => e && e.offsetWidth).map(e => { const c = e.getBoundingClientRect(); return [c.left - b.left, c.top - b.top, c.right - b.left, c.bottom - b.top]; });
  return { box, w: box.offsetWidth, h: box.offsetHeight, W, H, stay };
}
const putBox = (box, spot) => { box.style.visibility = spot ? "visible" : "hidden"; if (spot) { box.style.left = `${Math.round(spot[0])}px`; box.style.top = `${Math.round(spot[1])}px`; } };
const TEE_COLORS = { blue: "#8ec5ff", red: "#ff9d94", green: "#8fe58f", gold: "#ffd75e", burgundy: "#f59ac0", silver: "#c3d0da", white: "#ffffff" };
const teeStyle = t => { const c = (t.toLowerCase().match(/black|onyx|blue|red|green|gold|burgundy|silver|white/) || [])[0]; return c === "black" || c === "onyx" ? ' class="dark"' : c ? ` style="color:${TEE_COLORS[c]}"` : ""; };
function yardBox(rows, lines, extra = []) {
  let box = $("#t-yards");
  if (!box) { box = document.createElement("div"); box.id = "t-yards"; $("#t-view").append(box); }
  avoid = null; box.hidden = !rows.length; if (!rows.length) return;
  box.innerHTML = `<table>${rows.map(r => `<tr${teeStyle(r[0])}>${r.map((c, i) => i ? `<td>${esc(c)}</td>` : `<th scope="row">${esc(c)}</th>`).join("")}</tr>`).join("")}</table>`;
  const { w, h, W, H, stay } = boxParts(), spots = boxSpots(w, h, W, H, stay);
  if (!lines.length) { putBox(box, spots[0]); return; }
  avoid = lines;
  // Stay about 18 yards off the line, which clears the green and most of the fairway.
  const [a, b] = lines[0], [p, q] = [onScreen(a), onScreen(b)], perYd = Math.hypot(p[0] - q[0], p[1] - q[1]) / (meters(a, b) * YD) || 0.5;
  const gap = Math.max(8, Math.min(24, perYd * 18));
  const buttons = stay.slice(0, 1).filter(b => b[1] < H / 2); // the photo switch covers the map too
  const search = (t, least, offButtons = true) => {
    const xs = [...t.dots.map(d => d[0])], ys = [...t.dots.map(d => d[1])], x0 = Math.min(...xs), x1 = Math.max(...xs), y0 = Math.min(...ys), y1 = Math.max(...ys);
    for (let k = 1; k >= least; k -= 0.03) {
      // how far the holes can move and still be fully in view
      const lo = [12 - W / 2 - x0 * k, 14 - H / 2 - y0 * k], hi = [W / 2 - 12 - x1 * k, H / 2 - 14 - y1 * k];
      const slide = i => lo[i] > hi[i] ? [0] : [Math.max(lo[i], Math.min(hi[i], 0)), lo[i], hi[i], (lo[i] * 3 + hi[i]) / 4, (lo[i] + hi[i] * 3) / 4];
      const moves = slide(0).flatMap(dx => slide(1).map(dy => [dx, dy])).sort((a, b) => Math.hypot(...a) - Math.hypot(...b));
      if (k === 1) moves.unshift([0, 0]);
      for (const [dx, dy] of moves) if (!offButtons || buttons.every(b => clearAt([b[0], b[1]], b[2] - b[0], b[3] - b[1], W, H, t, 5, k, dx, dy))) for (const s of spots) if (clearAt(s, w, h, W, H, t, gap, k, dx, dy)) return { s, k, dx, dy };
    }
    return null;
  };
  const all = mapThings([...lines, ...extra]);
  const hit = (extra.length && search(all, 0.88)) || search(mapThings(lines), 0.6) || search(mapThings(lines), 0.4, false);
  if (!hit) { putBox(box, null); return; }
  if (hit.k !== 1 || hit.dx || hit.dy) {
    const mid = map.containerPointToLatLng(map.getSize().divideBy(2).add(turned(-hit.dx / hit.k, -hit.dy / hit.k)));
    map.setView(mid, map.getZoom() + Math.log2(hit.k), { animate: false });
  }
  putBox(box, hit.s);
}
// After someone zooms or drags: stay put if that's still clear, else move to an open spot, else step aside.
function recheckBox() {
  const box = $("#t-yards"); if (placing || trace || !avoid || !box || box.hidden) return;
  const { w, h, W, H, stay } = boxParts(), t = mapThings(avoid), now = [parseFloat(box.style.left), parseFloat(box.style.top)], ok = boxSpots(w, h, W, H, stay);
  const fine = s => clearAt(s, w, h, W, H, t, 10);
  putBox(box, ok.some(s => Math.abs(s[0] - now[0]) < 1 && Math.abs(s[1] - now[1]) < 1) && fine(now) ? now : ok.find(fine) || null);
}

function drawHole(h, par) {
  layer.clearLayers();
  // Par 5s: the line drawn bends at the drive instead of at the traced corner (see drive.js).
  const mark = driveMark(h.line, par), line = mark.line, tee = line[0], green = line.at(-1);
  const angle = bearing(tee, green);
  const pts = [...line, ...h.f.filter(f => f.t === "green" || f.t === "tee").flatMap(f => f.g)];
  fitRotated(pts, angle);
  for (const f of h.f) { const st = FEAT[f.t]; if (st && f.g.length > 2) L.polygon(f.g, { ...st, fillColor: st.color, interactive: false }).addTo(layer); }
  L.polyline(line, { color: "#ffffff", weight: 3, opacity: 0.9, dashArray: "8 8", interactive: false }).addTo(layer);
  L.circleMarker(tee, { radius: 6, color: "#fff", weight: 2, fillColor: "#15392a", fillOpacity: 1 }).addTo(layer);
  L.marker(green, { icon: label("⛳", "tflag", angle), interactive: false }).addTo(layer);
  const total = pathLen(line);
  for (const yd of [100, 150, 200, 250, 300]) {
    const m = yd / YD; if (m > total - 40) continue;
    const p = pointFromGreen(line, m); if (!p) continue;
    L.circleMarker(p, { radius: 3, color: "#ffcf3a", weight: 2, fillOpacity: 1, fillColor: "#ffcf3a", interactive: false }).addTo(layer);
    L.marker(p, { icon: label(`${yd}`, "tyd", angle, 22), interactive: false }).addTo(layer);
  }
  // Off the tee: 230 yards where the hole lets you hit it that far, otherwise the longest drive that fits (see drive.js).
  const spot = (at, text, shift) => {
    L.circleMarker(at, { radius: 5, color: "#15392a", weight: 2, fillOpacity: 1, fillColor: "#fff", interactive: false }).addTo(layer);
    L.marker(at, { icon: label(text, "tturn", angle, shift), interactive: false }).addTo(layer);
  };
  for (const t of mark.turns) spot(t.at, mark.drive ? `${t.yards} from drive` : `${t.yards} to the turn`, -70);
  if (mark.drive) spot(mark.drive.at, `${mark.drive.yards} drive`, -54);
  return line;
}
function drawOverview(g, info) {
  layer.clearLayers();
  const all = g ? g.holes.flatMap(h => h.line) : [];
  if (!all.length) {
    const lat = Number(info?.Latitude), lon = Number(info?.Longitude);
    sizeMap(0);
    if (lat && lon) map.setView([lat, lon], 16, { animate: false }); else map.setView([37.54, -77.44], 10, { animate: false });
    return;
  }
  fitRotated(all, 0, { pad: 0.92, maxZoom: 18 });
  for (const h of g.holes) {
    L.polyline(h.line, { color: "#ffffff", weight: 2.5, opacity: 0.85, interactive: false }).addTo(layer);
    L.marker(h.line[0], { icon: label(String(h.n), "tnum", 0), interactive: false }).addTo(layer);
  }
}

// ---------- our stats for a hole ----------
function holeStats(course, n) {
  const rounds = D.rounds.filter(r => r.course === course && (!state.player || r.player === state.player));
  const hs = rounds.flatMap(r => r.holes.filter(h => holeNo(course, h.hole) === n && !h.condition));
  const c = Object.fromEntries(RESULTS.map(k => [k, 0])); for (const h of hs) c[resultName(h.diff)]++;
  const fir = hs.filter(h => h.fir != null && h.par > 3), gir = hs.filter(h => h.green != null);
  return { hs, c, avg: hs.length ? hs.reduce((s, h) => s + h.score, 0) / hs.length : null, over: hs.length ? hs.reduce((s, h) => s + h.diff, 0) / hs.length : null,
    fir: fir.length ? fir.filter(h => h.fir).length / fir.length : null, firN: fir.length, gir: gir.length ? gir.filter(h => h.green !== "miss").length / gir.length : null, girN: gir.length, gg: gir.filter(h => h.green === "sgir").length };
}
function difficulty(course) {
  const rounds = D.rounds.filter(r => r.course === course && (!state.player || r.player === state.player));
  const by = new Map(); for (const r of rounds) for (const h of r.holes) if (!h.condition) { const k = holeNo(course, h.hole), x = by.get(k) || [0, 0]; x[0] += h.diff; x[1]++; by.set(k, x); }
  return [...by].filter(([, x]) => x[1]).map(([n, x]) => [n, x[0] / x[1]]).sort((a, b) => b[1] - a[1]).map(([n], i) => [n, i + 1]);
}
const pct = v => v == null ? "–" : `${Math.round(100 * v)}%`;
function resultBar(c, n) {
  if (!n) return "";
  return `<div class="rbar">${RESULTS.filter(k => c[k]).map(k => `<span class="r-${k}" style="flex:${c[k]}" title="${LABEL[k]}: ${c[k]}">${c[k] / n >= 0.08 ? `${Math.round(100 * c[k] / n)}%` : ""}</span>`).join("")}</div>
    <div class="rlegend">${RESULTS.filter(k => c[k]).map(k => `<span><i class="r-${k}"></i>${LABEL[k]} ${c[k]}</span>`).join("")}</div>`;
}

// ---------- page ----------
function baseTee(course) { const t = [...(D.layouts.get(course)?.keys() || [])]; return t.includes("White") ? "White" : t[0] || ""; }
function layoutFor(course, tees) {
  const card = D.layouts.get(course)?.get(tees) || [];
  return isNine(card) ? card.slice(0, 9) : card;
}
// A nine-hole course kept as 18 holes (10-18 repeat 1-9, for playing it twice): walk it as 9 holes.
const isNine = card => card.length === 18 && card.slice(9).every((h, i) => h.par === card[i].par && h.yards === card[i].yards);
const nineCourse = course => [...(D.layouts.get(course)?.values() || [])].some(isNine);
const holeNo = (course, n) => nineCourse(course) && n > 9 ? n - 9 : n;
function render() {
  if (trace) { renderTrace(); return; }
  const course = state.course, info = D.courseInfo.get(course), teesAll = [...(D.layouts.get(course)?.keys() || [])];
  if (state.tees && !teesAll.includes(state.tees)) state.tees = "";
  $("#t-tees").innerHTML = `<option value="" ${state.tees ? "" : "selected"}>All tees</option>` + teesAll.map(t => `<option ${t === state.tees ? "selected" : ""}>${esc(t)}</option>`).join("");
  const all = !state.tees, showTees = all ? teesAll : [state.tees];
  const card = layoutFor(course, state.tees || baseTee(course));
  const nums = card.map(h => h.hole);
  if (state.hole && !nums.includes(state.hole)) state.hole = 0;
  $("#t-holes").innerHTML = `<button type="button" data-h="0" aria-selected="${state.hole === 0}">Overview</button>` + nums.map(n => `<button type="button" data-h="${n}" aria-selected="${state.hole === n}">${n}</button>`).join("");
  { const strip = $("#t-holes"), on = strip.querySelector('[aria-selected="true"]'); if (on && strip.scrollWidth > strip.clientWidth) strip.scrollLeft = on.offsetLeft - strip.clientWidth / 2 + on.offsetWidth / 2; }
  const gh = geo?.holes.find(h => h.n === state.hole);
  const rank = new Map(difficulty(course));
  placing = true;
  const before = zoomed ? { center: map.getCenter(), zoom: map.getZoom() } : null;
  let drawn = null;
  if (state.hole && gh) drawn = drawHole(gh, card.find(h => h.hole === state.hole)?.par); else drawOverview(geo, info);
  setMovable(!state.hole); // the overview uses Leaflet's own drag and zoom; single holes use the turned-map version
  {
    const far = (a, b) => (b[2] || 0) - (a[2] || 0); // longest tees first
    const rows = state.hole
      ? showTees.map(t => { const y = layoutFor(course, t).find(x => x.hole === state.hole)?.yards; return [t, y ? `${y} yds` : "", y]; })
      : showTees.map(t => { const y = layoutFor(course, t).reduce((s, h) => s + (h.yards || 0), 0), rt = (D.ratings || []).find(r => r.course === course && r.tees === t && r.gender === "M"); return [t, y ? `${y.toLocaleString()} yds` : "", y, rt ? `${rt.rating} / ${rt.slope}` : ""]; });
    const lines = drawn ? [drawn] : (geo?.holes || []).map(h => h.line);
    yardBox(rows.filter(r => r[2]).sort(far).map(([t, y, , rt]) => rt == null ? [t, y] : [t, y, rt]), lines, state.hole && gh ? gh.f.filter(f => ["fairway", "green", "tee"].includes(f.t)).map(f => f.g) : []);
  }
  holeDrawn(before);
  placing = false; if (zoomed) recheckBox();
  $("#t-view").classList.toggle("nomap", !geo);
  const i = nums.indexOf(state.hole);
  $("#t-prev").disabled = state.hole === 0; $("#t-next").disabled = i === nums.length - 1;
  writeHash();
  if (!state.hole) {
    const par = card.reduce((s, h) => s + h.par, 0);
    const played = D.rounds.filter(r => r.course === course);
    const days = new Set(played.map(r => r.date)), last = played.reduce((m, r) => r.date > m ? r.date : m, "");
    const old = Object.keys(myTraces(course)).filter(n => !pending().includes(`${course}|${n}`));
    const hard = [...rank].slice(0, 3).map(([n]) => n), easy = [...rank].slice(-3).reverse().map(([n]) => n);
    $("#t-title").textContent = `${course} · overview`;
    $("#t-side").innerHTML = `<section class="card"><h2>${esc(course)}</h2>
      <p class="big">Par ${par}</p>
      <p class="muted">${all ? "All tees" : esc(state.tees) + " tees"} · ${days.size} days played${last ? ` · last ${fmtDate(last)}` : ""}</p>
      ${geo ? `<p>Tap a hole number to walk the course. Each hole is turned so you're looking from the tee toward the green, with yellow dots every 50 yards from 100 to 300 to the green. The white dot is the drive: 230 yards, or shorter where the hole bends or runs out. A second white dot is the next turn, with the yards from the drive.</p>` : `<p class="notice warn">No hole outlines for this course yet, so there's no walkthrough map. The hole stats below still work.</p>`}
      ${old.length ? `<p class="notice owner-only">This device has ${old.length === 1 ? `an older drawing of hole ${old[0]}` : `older drawings of holes ${old.join(", ")}`} that nobody else sees. <button type="button" class="btn" data-act="toldsend">Publish</button> <button type="button" class="btn" data-act="tolddrop">Throw away</button></p>` : ""}
      ${rank.size ? `<p><b>Hardest for ${esc(state.player || "the group")}:</b> ${hard.map(n => `<a href="#" data-go="${n}">#${n}</a>`).join(", ")}<br><b>Easiest:</b> ${easy.map(n => `<a href="#" data-go="${n}">#${n}</a>`).join(", ")}</p>` : ""}
      <table class="data mini"><thead><tr><th>Hole</th><th class="n">Par</th>${showTees.map(t => `<th class="n">${all ? esc(t) : "Yds"}</th>`).join("")}<th class="n">Hcp</th><th class="n">Avg</th><th class="n">Rank</th></tr></thead><tbody>${card.map(h => { const s = holeStats(course, h.hole); return `<tr class="clickable" data-go="${h.hole}"><td>${h.hole}</td><td class="n">${h.par}</td>${showTees.map(t => `<td class="n">${layoutFor(course, t).find(x => x.hole === h.hole)?.yards ?? ""}</td>`).join("")}<td class="n">${h.handicap ?? ""}</td><td class="n">${s.avg == null ? "–" : s.avg.toFixed(2)}</td><td class="n">${rank.get(h.hole) ?? ""}</td></tr>`; }).join("")}</tbody></table></section>`;
    return;
  }
  const h = card.find(x => x.hole === state.hole) || {}, s = holeStats(course, state.hole);
  // every score on the hole: best result first, then the newest
  const results = [...s.hs].sort((a, b) => a.diff - b.diff || b.round.date.localeCompare(a.round.date) || a.round.player.localeCompare(b.round.player));
  const said = x => x.score === 1 ? "Ace" : { eagle: "Eagle", birdie: "Birdie", par: "Par", bogey: "Bogey", double: "Double", triple: "Triple" }[resultName(x.diff)];
  $("#t-title").textContent = `Hole\u00a0${state.hole} · Par\u00a0${h.par}${h.handicap ? ` · Hcp\u00a0${h.handicap}` : ""}`;
  $("#t-side").innerHTML = `${gh ? "" : `<p class="notice warn">No map of this hole yet.</p>`}
    <section class="card">${state.player ? `<h3>How ${esc(state.player)} plays it</h3>` : ""}
      ${s.hs.length ? `<div class="kp3"><div><b>${s.avg.toFixed(2)}</b><span>avg score</span></div><div><b>${s.over >= 0 ? "+" : ""}${s.over.toFixed(2)}</b><span>vs par</span></div><div><b>${s.hs.length}</b><span>times played</span></div></div>
      ${resultBar(s.c, s.hs.length)}
      <div class="kp3">${h.par > 3 ? `<div><b>${pct(s.fir)}</b><span>fairways${s.firN ? ` (${s.firN})` : ""}</span></div>` : ""}<div><b>${pct(s.gir)}</b><span>greens in reg</span></div><div><b>${s.gg}</b><span>super greens</span></div></div>
      <h4>All results (${results.length})</h4><div class="reslist" tabindex="0" role="region" aria-label="All results"><table class="data"><thead><tr><th>Name</th><th>Result</th><th>Date</th></tr></thead><tbody>${results.map(x => `<tr><td>${esc(x.round.player)}</td><td><span class="res r-${resultName(x.diff)}">${said(x)} · ${x.score}</span></td><td>${fmtDate(x.round.date)}</td></tr>`).join("")}</tbody></table></div>` : `<p class="muted">No scores on this hole yet${state.player ? ` for ${esc(state.player)}` : ""}.</p>`}
    </section>`;
}
async function loadGeo(course) {
  if (!index.has(course)) return null;
  if (cache.has(course)) return cache.get(course);
  try { const g = await (await fetch(`holes/${slug(course)}.json`, { cache: "no-cache" })).json(); cache.set(course, g); return g; } catch { return null; }
}
async function courseGeo(course) {
  const g = withTraces(await withPublished(await loadGeo(course), course), course);
  return g && nineCourse(course) ? { ...g, holes: g.holes.filter(h => h.n <= 9) } : g;
}
// Esri has sharp imagery to zoom 19 in most of the US but only to 17-18 in some places (Costa Rica, Mexico...).
// Past that it sends a small grey "Map data not yet available" tile, so find the deepest real zoom for each course.
const nativeCache = new Map();
async function nativeZoom(lat, lon) {
  const tile = z => { const n = 2 ** z, r = lat * Math.PI / 180; return `https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/${z}/${Math.floor((1 - Math.log(Math.tan(r) + 1 / Math.cos(r)) / Math.PI) / 2 * n)}/${Math.floor((lon + 180) / 360 * n)}`; };
  for (const z of [19, 18, 17]) { try { const b = await (await fetch(tile(z))).blob(); if (b.size > 4000) return z; } catch { return 19; } }
  return 16;
}
async function setNativeZoom(course, g) {
  const p = g?.holes?.[0]?.line?.at(-1) || [Number(D.courseInfo.get(course)?.Latitude), Number(D.courseInfo.get(course)?.Longitude)];
  if (!p[0]) return;
  if (!nativeCache.has(course)) nativeCache.set(course, await nativeZoom(p[0], p[1]));
  const z = nativeCache.get(course);
  if (tiles.options.maxNativeZoom !== z) { tiles.options.maxNativeZoom = z; tiles.redraw(); }
}
async function pickCourse(course) { state.course = course; trace = null; geo = await courseGeo(course); await showPhotos(course); render(); }
// Summer or the live (mostly winter) photo, with a button to switch where a course has both.
let summer = null, far = null;
async function showPhotos(course) {
  const d = await photoDates(course), set = wantsSummer() && d.summer ? await summerSet(course) : null;
  if (!set) await setNativeZoom(course, geo);
  if (state.course !== course) return;
  if (summer) { summer.remove(); summer = null; }
  if (set) { tiles.remove(); far ||= L.tileLayer(tiles._url, { maxZoom: 14 }); far.addTo(map); summer = L.layerGroup(summerLayers(L, set)).addTo(map); }
  else { far?.remove(); tiles.addTo(map); }
  $(".tour-attr").textContent = `${set ? "USDA" : "© Esri"} · © OpenStreetMap`;
  let el = $("#t-photo");
  if (!el) { el = document.createElement("div"); el.id = "t-photo"; el.setAttribute("role", "group"); el.setAttribute("aria-label", "Photo"); $("#t-view").append(el);
    el.addEventListener("click", async e => { const b = e.target.closest("button"); if (!b || b.getAttribute("aria-pressed") === "true") return; choosePhotos(b.dataset.s === "1"); await showPhotos(state.course); }); }
  const one = (x, s) => `<button type="button" data-s="${s}" aria-pressed="${Boolean(set) === Boolean(s)}">${x.season}<small>${x.when}</small></button>`;
  el.innerHTML = d.summer && d.other ? one(d.summer, 1) + one(d.other, 0) : d.other ? `<span>Photo: ${d.other.when}</span>` : "";
}

// ---------- drawing a hole yourself (for holes nobody has mapped yet) ----------
// Saving a line puts it on the site for everyone (it needs the score passcode, which is saved on Jim's devices).
let trace = null;
const TKEY = c => `golfTrace:${c}`;
// One-time clean-ups of old drawings that were replaced by better maps for everyone.
try { if (!localStorage.getItem("golfTraceCleared1")) { localStorage.removeItem("golfTrace:Richmond Country Club"); localStorage.setItem("golfTraceCleared1", "1"); } } catch {}
// Keep drawings made under a course's old name.
try { for (const [o, n] of [["The Homestead (Cascades)", "Homestead (Cascades)"]]) { const v = localStorage.getItem(`golfTrace:${o}`); if (v && !localStorage.getItem(`golfTrace:${n}`)) localStorage.setItem(`golfTrace:${n}`, v); localStorage.removeItem(`golfTrace:${o}`); } } catch {}
function myTraces(c) { try { return JSON.parse(localStorage.getItem(TKEY(c)) || "{}"); } catch { return {}; } }
function saveTraces(c, t) { try { if (Object.keys(t).length) localStorage.setItem(TKEY(c), JSON.stringify(t)); else localStorage.removeItem(TKEY(c)); } catch {} }
// A drawing that already matches what everyone sees doesn't need to stay on this device.
const sameLine = (a, b) => a?.length === b?.length && a.every((p, i) => meters(p, b[i]) < 2);
function withTraces(g, course) {
  const t = myTraces(course), had = Object.keys(t).length;
  for (const n of Object.keys(t)) if (sameLine(g?.holes.find(h => h.n === Number(n))?.line, t[n])) { delete t[n]; setPending(course, n, false); }
  if (Object.keys(t).length !== had) saveTraces(course, t);
  return withLines(g, course, t, { mine: true });
}
// Lines saved here that haven't reached the site yet (no signal, say). Older drawings aren't in this list: they could be out of date, so they're only sent when asked.
const PKEY = "golfLinesToSend.v1";
const pending = () => { try { return JSON.parse(localStorage.getItem(PKEY) || "[]"); } catch { return []; } };
function setPending(course, hole, on) { const k = `${course}|${hole}`, list = pending().filter(x => x !== k); if (on) list.push(k); try { list.length ? localStorage.setItem(PKEY, JSON.stringify(list)) : localStorage.removeItem(PKEY); } catch {} }
function toast(message) {
  let el = $(".toast"); if (!el) { el = document.createElement("div"); el.className = "toast"; el.setAttribute("role", "status"); document.body.append(el); }
  el.textContent = message; clearTimeout(toast.t); toast.t = setTimeout(() => el.remove(), 3500);
}
// Send drawings to the site for everyone. One that can't be sent stays here and is tried again next time the page opens.
let sending = Promise.resolve();
const STOP = /passcode|connection/i; // no point trying the rest
const sendTraces = (course, holes) => sending = sending.catch(() => {}).then(async () => {
  let sent = 0, why = "";
  for (const n of holes) {
    const line = myTraces(course)[n]; if (!line) { setPending(course, n, false); continue; }
    const bad = await publishLine(course, Number(n), line); if (bad) { why = bad; if (STOP.test(bad)) break; continue; }
    const t = myTraces(course); if (JSON.stringify(t[n]) === JSON.stringify(line)) { delete t[n]; saveTraces(course, t); } setPending(course, n, false); sent++;
  }
  return { sent, why };
});
async function sendPending() {
  const by = new Map(); for (const k of pending()) { const i = k.lastIndexOf("|"), c = k.slice(0, i); by.set(c, [...(by.get(c) || []), k.slice(i + 1)]); }
  let sent = 0; for (const [c, holes] of by) { const r = await sendTraces(c, holes); sent += r.sent; if (STOP.test(r.why)) break; }
  if (sent) { toast(`${sent} hole line${sent > 1 ? "s" : ""} from this device now live for everyone.`); if (state.course && !trace) { geo = await courseGeo(state.course); if (!trace) render(); } }
}
// The map is larger than its window (so it can turn), so the zoom buttons sit on the window instead.
function setMovable(on) {
  for (const k of ["dragging", "touchZoom", "scrollWheelZoom", "doubleClickZoom"]) on ? map[k].enable() : map[k].disable();
}
function traceStart() {
  const info = D.courseInfo.get(state.course), prev = geo?.holes.find(h => h.n === state.hole - 1), any = geo?.holes[0];
  const at = prev ? prev.line.at(-1) : any ? any.line[0] : [Number(info?.Latitude) || 37.54, Number(info?.Longitude) || -77.44];
  const cur = geo?.holes.find(h => h.n === state.hole);
  trace = { pts: cur ? cur.line.map(p => [...p]) : [], edit: !!cur };
  sizeMap(0); setMovable(true);
  if (cur) map.fitBounds(L.latLngBounds(cur.line).pad(0.35), { animate: false, maxZoom: 19 });
  else map.setView(at, prev || any ? 17.3 : 16.3, { animate: false });
  renderTrace();
}
function renderTrace() {
  avoid = null; if ($("#t-yards")) $("#t-yards").hidden = true;
  layer.clearLayers();
  for (const h of geo?.holes || []) if (h.n !== state.hole) { L.polyline(h.line, { color: "#ffffff", weight: 2, opacity: 0.5, interactive: false }).addTo(layer); L.marker(h.line[0], { icon: label(String(h.n), "tnum", 0), interactive: false }).addTo(layer); }
  const pts = trace.pts;
  if (pts.length > 1) L.polyline(pts, { color: "#ffcf3a", weight: 4, interactive: false }).addTo(layer);
  const line = pts.length > 1 ? layer.getLayers().at(-1) : null;
  pts.forEach((p, i) => {
    const first = i === 0, last = i === pts.length - 1 && pts.length > 1;
    const m = L.marker(p, { draggable: true, autoPan: true, icon: L.divIcon({ className: "tdot", html: `<span class="${first ? "tee" : last ? "grn" : "bend"}"></span>`, iconSize: [0, 0] }) }).addTo(layer);
    m.on("drag", e => { const ll = e.target.getLatLng(); pts[i] = [ll.lat, ll.lng]; line?.setLatLngs(pts); });
    m.on("dragend", () => renderTrace());
  });
  if (pts.length > 1) L.marker(pts.at(-1), { icon: label("⛳", "tflag", 0), interactive: false }).addTo(layer);
  const card = layoutFor(state.course, state.tees || baseTee(state.course)).find(x => x.hole === state.hole) || {};
  const yd = pts.length > 1 ? Math.round(pathLen(pts) * YD) : 0;
  const step = trace.edit ? "Drag the <b>tee</b> (dark dot), any <b>bend</b> or the <b>green</b> (red dot) to where they really are. Tapping the map adds a new green point at the end." : !pts.length ? "Tap the <b>tee</b>." : pts.length === 1 ? "Tap any <b>bend</b> in the fairway (doglegs), then the <b>middle of the green</b>." : "Tap more bends if needed, or press <b>Save</b> if the last tap is the green.";
  $("#t-title").textContent = `Drawing hole ${state.hole}`;
  $("#t-prev").disabled = $("#t-next").disabled = true;
  $("#t-side").innerHTML = `<section class="card"><h3>Draw hole ${state.hole} · Par ${card.par ?? "?"}${card.yards ? ` · ${card.yards} yds` : ""}</h3>
    <p>${step}</p><p class="muted">Drag and pinch the map to find the hole. Other holes are shown in white.</p>
    ${yd ? `<p><b>${yd} yds</b> on the map${card.yards ? ` (card says ${card.yards}${Math.abs(yd - card.yards) / card.yards > 0.15 ? ", check the tee and green" : ""})` : ""}</p>` : ""}
    <div class="row"><button type="button" class="btn" data-act="tundo" ${pts.length ? "" : "disabled"}>Undo tap</button><button type="button" class="btn primary" data-act="tsave" ${pts.length > 1 ? "" : "disabled"}>Save</button><button type="button" class="btn" data-act="tclear" ${pts.length ? "" : "disabled"}>Start over</button><button type="button" class="btn" data-act="tcancel">Cancel</button></div>
    ${myTraces(state.course)[state.hole] || isPublished(state.course, state.hole) ? `<div class="row"><button type="button" class="btn" data-act="tdel">Go back to the original line</button></div>` : ""}</section>`;
}
function traceEnd() { trace = null; setMovable(false); }
function writeHash() { const p = new URLSearchParams({ c: state.course, h: state.hole }); if (state.player) p.set("p", state.player); if (state.tees) p.set("t", state.tees); history.replaceState(null, "", `#${p}`); }
function readHash() { const p = new URLSearchParams(location.hash.slice(1)); return { c: p.get("c"), h: Number(p.get("h")) || 0, p: p.get("p") || "", t: p.get("t") || "" }; }
function go(step) {
  if (trace) return; const nums = layoutFor(state.course, state.tees || baseTee(state.course)).map(h => h.hole); const i = state.hole ? nums.indexOf(state.hole) : -1; const n = nums[i + step]; if (step < 0 && i === 0) { state.hole = 0; render(); } else if (n) { state.hole = n; render(); } }

$("#t-course").addEventListener("change", e => { state.hole = 0; pickCourse(e.target.value); });
$("#t-tees").addEventListener("change", e => { state.tees = e.target.value; render(); });
$("#t-player").addEventListener("change", e => { state.player = e.target.value; render(); });
$("#t-holes").addEventListener("click", e => { const b = e.target.closest("[data-h]"); if (b) { state.hole = Number(b.dataset.h); setZoomed(false); render(); } }); // tapping the hole you're on goes back to its normal view
$("#t-side").addEventListener("click", async e => {
  const a = e.target.closest("[data-act]")?.dataset.act;
  if (a === "tdraw") { traceStart(); return; }
  if (a === "tundo") { trace.pts.pop(); renderTrace(); return; }
  if (a === "tclear") { trace.pts = []; trace.edit = false; renderTrace(); return; }
  if (a === "tcancel") { traceEnd(); render(); return; }
  if (a === "tsave") { const t = myTraces(state.course); t[state.hole] = trace.pts.map(([la, lo]) => [+la.toFixed(6), +lo.toFixed(6)]); const course = state.course, hole = state.hole; saveTraces(course, t); setPending(course, hole, true); traceEnd(); geo = await courseGeo(course); render(); const { why } = await sendTraces(course, [hole]); toast(why ? `Hole ${hole} is saved on this device only (${why}).` : `Hole ${hole} is live for everyone.`); return; }
  if (a === "toldsend" || a === "tolddrop") {
    const course = state.course, holes = Object.keys(myTraces(course)); e.target.disabled = true;
    if (a === "tolddrop") { saveTraces(course, {}); toast("Older drawings thrown away."); } else { const { sent, why } = await sendTraces(course, holes); toast(why ? `${sent} published. The rest couldn't be sent (${why}).` : `${sent} published for everyone.`); }
    geo = await courseGeo(course); render(); return;
  }
  if (a === "tdel") { traceEnd(); const t = myTraces(state.course); const course = state.course, hole = state.hole; delete t[hole]; saveTraces(course, t); setPending(course, hole, false); if (isPublished(course, hole)) { const why = await publishLine(course, hole, null); toast(why ? `Couldn't put the original back (${why}).` : `Hole ${hole} is back to the original for everyone.`); } geo = await courseGeo(course); render(); return; }
});
$("#t-side").addEventListener("click", e => { const b = e.target.closest("[data-go]"); if (b) { e.preventDefault(); state.hole = Number(b.dataset.go); render(); scrollTo({ top: 0, behavior: "smooth" }); } });
// Editing a hole's line is kept out of sight: press and hold the hole's title for a second to open it.
{ const title = $("#t-title"); let timer = 0, from = null; const stop = () => { clearTimeout(timer); timer = 0; title.classList.remove("holding"); };
  title.addEventListener("pointerdown", e => { if (e.button || trace || !state.hole) return; from = [e.clientX, e.clientY]; title.classList.add("holding"); timer = setTimeout(() => { stop(); traceStart(); }, 1000); });
  title.addEventListener("pointermove", e => { if (timer && Math.hypot(e.clientX - from[0], e.clientY - from[1]) > 12) stop(); });
  for (const k of ["pointerup", "pointerleave", "pointercancel"]) title.addEventListener(k, stop);
  title.addEventListener("contextmenu", e => { if (state.hole) e.preventDefault(); }); }
$("#t-prev").addEventListener("click", () => go(-1));
$("#t-next").addEventListener("click", () => go(1));
document.addEventListener("keydown", e => { if (e.target.closest("input, select, textarea")) return; if (e.key === "ArrowRight") go(1); if (e.key === "ArrowLeft") go(-1); });
// Touch on a single hole: pinch zooms, one finger moves the map once it's zoomed, and a sideways swipe changes holes
// only when the map is at its normal size and just one finger was ever down.
{
  const view = $("#t-view"); let g = null;
  const mid = t => [(t[0].clientX + t[1].clientX) / 2, (t[0].clientY + t[1].clientY) / 2];
  const gap = t => Math.hypot(t[0].clientX - t[1].clientX, t[0].clientY - t[1].clientY);
  const begin = t => { if (t.length > 1) { g.many = true; g.gap = gap(t); g.at = mid(t); } else { g.gap = 0; g.at = [t[0].clientX, t[0].clientY]; } };
  view.addEventListener("touchstart", e => {
    if (!freeView() || e.target.closest("#t-photo")) return;
    if (!g) g = { x: e.touches[0].clientX, y: e.touches[0].clientY, many: false, wasZoomed: zoomed };
    begin(e.touches);
  }, { passive: true });
  view.addEventListener("touchmove", e => {
    if (!g || !freeView()) return;
    const t = e.touches;
    if (t.length > 1) {
      if (e.cancelable) e.preventDefault();
      const d = gap(t), m = mid(t);
      zoomHole(map.getZoom() + Math.log2(d / g.gap), fromMiddle(...g.at), fromMiddle(...m), true);
      g.gap = d; g.at = m; g.moved = true;
    } else if (zoomed) {
      if (e.cancelable) e.preventDefault();
      const m = [t[0].clientX, t[0].clientY];
      zoomHole(map.getZoom(), fromMiddle(...g.at), fromMiddle(...m), true);
      g.at = m; g.moved = true;
    }
  }, { passive: false });
  const finish = e => {
    if (!g) return;
    if (e.touches.length) { begin(e.touches); return; } // a finger is still down: carry on from where it is
    const done = g; g = null;
    if (!freeView()) return;
    if (done.moved) { zoomHole(map.getZoom()); return; }
    if (done.many || done.wasZoomed || e.type === "touchcancel") return;
    const dx = e.changedTouches[0].clientX - done.x, dy = e.changedTouches[0].clientY - done.y;
    if (Math.abs(dx) > 50 && Math.abs(dx) > 1.5 * Math.abs(dy)) go(dx < 0 ? 1 : -1);
  };
  view.addEventListener("touchend", finish); view.addEventListener("touchcancel", finish);
  view.addEventListener("gesturestart", e => { if (freeView()) e.preventDefault(); }); // iPhone: pinch the map, not the page
  // Mouse: wheel or double-click to zoom, drag to move.
  view.addEventListener("wheel", e => { if (!freeView()) return; e.preventDefault(); const p = fromMiddle(e.clientX, e.clientY); zoomHole(map.getZoom() - Math.sign(e.deltaY) * Math.min(0.5, Math.abs(e.deltaY) / 200), p); }, { passive: false });
  view.addEventListener("dblclick", e => { if (!freeView() || e.target.closest("#t-photo")) return; zoomHole(map.getZoom() + 1, fromMiddle(e.clientX, e.clientY)); });
  let drag = null;
  view.addEventListener("mousedown", e => { if (!freeView() || e.button || e.target.closest("#t-photo")) return; e.preventDefault(); drag = [e.clientX, e.clientY]; });
  addEventListener("mousemove", e => { if (!drag || !freeView()) return; zoomHole(map.getZoom(), fromMiddle(...drag), fromMiddle(e.clientX, e.clientY), true); drag = [e.clientX, e.clientY]; });
  addEventListener("mouseup", () => { if (drag && freeView()) zoomHole(map.getZoom()); drag = null; });
}
// Phones fire "resize" when the address bar slides away; only redraw if the map itself changed size.
// Wait until a course is open: redrawing while the page loads would wipe the course and hole from the link.
addEventListener("resize", () => { clearTimeout(window.__rt); window.__rt = setTimeout(() => { if (!state.course) return; const v = $("#t-view"); if (`${v.clientWidth}x${v.clientHeight}` !== viewSize) render(); }, 150); });

(async function start() {
  setupMap();
  publishedLines();
  try { index = new Set(await (await fetch("holes/index.json", { cache: "no-cache" })).json()); } catch {}
  const c = cachedData(); if (c) D = expand(c);
  try { D = await loadData(); } catch { if (!D) { $("#t-side").innerHTML = `<p class="notice warn">Couldn't load the golf data.</p>`; return; } }
  const plays = new Map(); for (const r of D.rounds) plays.set(r.course, (plays.get(r.course) || 0) + 1);
  const courses = [...D.layouts.keys()].sort((a, b) => a.localeCompare(b));
  const withMap = courses.filter(c => index.has(c)), without = courses.filter(c => !index.has(c));
  $("#t-course").innerHTML = [...withMap, ...without].toSorted((a, b) => a.localeCompare(b)).map(c => `<option>${esc(c)}</option>`).join("");
  const counts = new Map(); for (const r of D.rounds) counts.set(r.player, (counts.get(r.player) || 0) + 1);
  const people = [...counts].sort((a, b) => b[1] - a[1]).slice(0, 25).map(([p]) => p);
  const h = readHash();
  state.player = h.p; state.tees = h.t; state.hole = h.h;
  $("#t-player").innerHTML = `<option value="">Everyone</option>${people.map(p => `<option ${p === state.player ? "selected" : ""}>${esc(p)}</option>`).join("")}`;
  const lastJim = D.rounds.filter(r => r.player === "Jim").reduce((m, r) => (!m || r.date > m.date ? r : m), null);
  const start = courses.includes(h.c) ? h.c : lastJim && index.has(lastJim.course) ? lastJim.course : withMap[0] || courses[0];
  $("#t-course").value = start;
  await pickCourse(start);
  sendPending();
})();
