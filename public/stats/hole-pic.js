// The big hole picture in the Stats pop-up. It shows the same things as Hole preview: the line from the tee, the drive, yards to the green,
// the tee distances and the Summer / Winter switch. It's a still picture (no zooming), so it doesn't need the map library.
import { driveMark } from "./drive.js?v=20261229q";
import { esriTile } from "./photos.js?v=20261229f";
import { esc } from "./golf-data.js?v=20261229p";

const TEE_COLORS = { blue: "#8ec5ff", red: "#ff9d94", green: "#8fe58f", gold: "#ffd75e", burgundy: "#f59ac0", silver: "#c3d0da", white: "#ffffff" };
export const teeStyle = t => { const c = (t.toLowerCase().match(/black|onyx|blue|red|green|gold|burgundy|silver|white/) || [])[0]; return c === "black" || c === "onyx" ? ' class="dark"' : c ? ` style="color:${TEE_COLORS[c]}"` : ""; };

const R = Math.PI / 180, YD = 1.09361, EQ = 156543.03;
const hits = (a, b, gap = 0) => a[0] < b[2] + gap && a[2] > b[0] - gap && a[1] < b[3] + gap && a[3] > b[1] - gap;

// el: the empty picture. rows: [tee, "297 yds"], longest first. dates: { summer, other } from photoDates. summer: the summer photo's tiles, or null for the other one.
export function drawHolePicture(el, { line: traced, par, yards = 0, rows = [], dates = {}, summer = null, native = 19 }) {
  const W = el.clientWidth, H = el.clientHeight; if (!W || !H) return;
  const one = (x, s) => `<button type="button" data-s="${s}" aria-pressed="${Boolean(summer) === Boolean(s)}">${x.season}<small>${x.when}</small></button>`;
  el.innerHTML = `<div class="hp-map"></div><div class="mapphoto" role="group" aria-label="Photo">${dates.summer && dates.other ? one(dates.summer, 1) + one(dates.other, 0) : dates.other ? `<span>Photo: ${dates.other.when}</span>` : ""}</div>
    ${rows.length ? `<div class="mapyards"><table>${rows.map(([t, y]) => `<tr${teeStyle(t)}><th scope="row">${esc(t)}</th><td>${esc(y)}</td></tr>`).join("")}</table></div>` : ""}<span class="hp-credit">${summer ? "USDA" : "© Esri"} · © OpenStreetMap</span>`;
  const map = el.querySelector(".hp-map"), sw = el.querySelector(".mapphoto"), box = el.querySelector(".mapyards");
  const rect = e => [e.offsetLeft, e.offsetTop, e.offsetLeft + e.offsetWidth, e.offsetTop + e.offsetHeight], credit = rect(el.querySelector(".hp-credit"));
  // keep clear of the photo switch, and of the close button where it sits on the picture (phones)
  const stay = sw.offsetWidth ? [rect(sw)] : [], shut = el.closest(".hp-box")?.querySelector(".hp-x");
  if (shut) { const p = el.getBoundingClientRect(), c = shut.getBoundingClientRect(), r = [c.left - p.left, c.top - p.top, c.right - p.left, c.bottom - p.top]; if (hits(r, [0, 0, W, H])) stay.push(r); }

  // the hole on flat ground, in yards from the tee, turned so the green is straight up
  const { line, drive, turns } = driveMark(traced, par), o = line[0], kx = 111320 * Math.cos(o[0] * R) * YD, ky = 110540 * YD;
  const flat = p => [(p[1] - o[1]) * kx, (p[0] - o[0]) * ky], g = flat(line.at(-1)), brg = Math.atan2(g[0], g[1]), sin = Math.sin(brg), cos = Math.cos(brg);
  const turn = p => { const [x, y] = flat(p); return [x * cos - y * sin, -(x * sin + y * cos)]; };
  const back = ([u, v]) => { const x = u * cos - v * sin, y = -u * sin - v * cos; return [o[0] + y / ky, o[1] + x / kx]; };
  const q = line.map(turn), run = [0]; for (let i = 1; i < q.length; i++) run.push(run[i - 1] + Math.hypot(q[i][0] - q[i - 1][0], q[i][1] - q[i - 1][1]));
  const total = run.at(-1), along = d => { let i = 1; while (i < q.length - 1 && run[i] < d) i++; const t = (d - run[i - 1]) / (run[i] - run[i - 1] || 1); return [q[i - 1][0] + (q[i][0] - q[i - 1][0]) * t, q[i - 1][1] + (q[i][1] - q[i - 1][1]) * t]; };
  const dots = []; for (let d = 0; d <= total; d += 3) dots.push(along(d)); dots.push(q.at(-1));
  const marks = [100, 150, 200, 250, 300].filter(y => y <= total - 44).map(y => ({ at: along(total - y), text: String(y), kind: "yd", w: 26 }));
  const pill = (at, text) => ({ at: turn(at), text, kind: "drive", w: text.length * 6.7 + 12 });
  for (const t of turns) marks.push(pill(t.at, drive ? `${t.yards} from drive` : `${t.yards} to the turn`));
  if (drive) marks.push(pill(drive.at, `${drive.yards} drive`));
  if (par === 3 && yards) marks.push({ at: q.at(-1), text: `${yards} yds`, kind: "dist", w: `${yards} yds`.length * 8 + 14 }); // the card's distance, beside the green
  const tagAt = (m, x, y, flip) => m.kind === "dist" ? [x + 12, y - 12, x + 12 + m.w, y + 12] : m.kind === "yd" ? [x + 9, y - 9, x + 9 + m.w, y + 9] : flip ? [x + 11, y - 10, x + 11 + m.w, y + 10] : [x - 11 - m.w, y - 10, x - 11, y + 10];

  // Biggest size that fits, then move and shrink it only as much as the buttons and the tee distances need. The box goes bottom left when it can.
  const us = q.map(p => p[0]), vs = q.map(p => p[1]), mu = (Math.min(...us) + Math.max(...us)) / 2, mv = (Math.min(...vs) + Math.max(...vs)) / 2, hu = (Math.max(...us) - Math.min(...us)) / 2, hv = (Math.max(...vs) - Math.min(...vs)) / 2;
  const lat = (o[0] + line.at(-1)[0]) / 2, full = Math.min((H * 0.92) / (2 * hv + 32), (W * 0.92) / (2 * hu + 32), 2 ** 19 / (EQ * Math.cos(lat * R) * YD)); // pixels per yard
  const bw = box?.offsetWidth || 0, bh = box?.offsetHeight || 0, low = H - bh - 8, spots = [[8, low], [W - bw - 8, low]];
  for (let y = low - 14; y > 8; y -= 16) spots.push([8, y], [W - bw - 8, y]);
  const fits = (spot, k, dx, dy, strict) => {
    const s = full * k, at = p => [(p[0] - mu) * s + W / 2 + dx, (p[1] - mv) * s + H / 2 + dy], b = spot && [spot[0], spot[1], spot[0] + bw, spot[1] + bh], gap = Math.max(8, Math.min(22, s * 16));
    if (b && (hits(b, credit, 2) || stay.some(r => hits(b, r, 6)))) return null;
    for (const p of dots) { const [x, y] = at(p); if (x < 12 || x > W - 12 || y < 14 || y > H - 14) return null; if (b && hits([x, y, x, y], b, gap)) return null; if (stay.some(r => hits([x, y, x, y], r, 8))) return null; }
    const tags = []; for (const m of marks) { const [x, y] = at(m.at); let t = tagAt(m, x, y); if (m.kind === "drive" && t[0] < 4) t = tagAt(m, x, y, true); tags.push(t); }
    if (strict && tags.some((t, i) => t[0] < 3 || t[2] > W - 3 || (b && hits(t, b, 3)) || stay.some(r => hits(t, r, 3)) || tags.some((z, j) => j > i && hits(t, z)))) return null;
    return { s, dx, dy, spot, tags, at };
  };
  const search = (list, least, strict) => {
    for (let k = 1; k >= least; k -= 0.03) {
      const mx = Math.max(0, W / 2 - 13 - hu * full * k), my = Math.max(0, H / 2 - 15 - hv * full * k), side = m => [0, -m / 3, m / 3, -m * 2 / 3, m * 2 / 3, -m, m];
      for (const [dx, dy] of side(mx).flatMap(x => side(my).map(y => [x, y])).sort((a, b) => Math.hypot(...a) - Math.hypot(...b))) for (const sp of list) { const r = fits(sp, k, dx, dy, strict); if (r) return r; }
    }
    return null;
  };
  const need = box ? spots : [null];
  const hit = search(need.slice(0, 1), 0.76, true) || search(need, 0.6, true) || search(need, 0.5, false) || search([null], 0.4, false) || { s: full, dx: 0, dy: 0, spot: null, tags: marks.map(m => null), at: p => [(p[0] - mu) * full + W / 2, (p[1] - mv) * full + H / 2] };
  if (box) { if (hit.spot) { box.style.left = `${Math.round(hit.spot[0])}px`; box.style.top = `${Math.round(hit.spot[1])}px`; } else box.hidden = true; }

  // the photo, turned to match
  const mid = back([mu - hit.dx / hit.s, mv - hit.dy / hit.s]), zf = Math.log2(EQ * Math.cos(mid[0] * R) * YD * hit.s), z = Math.max(12, Math.min(18, Math.floor(zf + 0.25))), scale = 2 ** (zf - z);
  const n = 256 * 2 ** z, cx = (mid[1] + 180) / 360 * n, cy = (1 - Math.log(Math.tan(mid[0] * R) + 1 / Math.cos(mid[0] * R)) / Math.PI) / 2 * n, r = Math.hypot(W, H) / 2 / scale + 8;
  let tiles = "";
  const lay = (level, url) => { const t = 256 * 2 ** (z - level); for (let x = Math.floor((cx - r) / t); x <= Math.floor((cx + r) / t); x++) for (let y = Math.floor((cy - r) / t); y <= Math.floor((cy + r) / t); y++) { const src = url(level, x, y); if (src) tiles += `<img alt="" src="${src}" style="left:${x * t - cx}px;top:${y * t - cy}px;width:${t}px;height:${t}px">`; } };
  if (summer) { const top = Math.max(16, z); lay(top - 1, summer.url); lay(top, summer.url); } else lay(Math.min(z, native), esriTile);
  const f = v => v.toFixed(1), pt = p => hit.at(p).map(f), [tx, ty] = pt(q[0]), [gx, gy] = pt(q.at(-1));
  const svg = marks.map((m, i) => { const [x, y] = pt(m.at), t = hit.tags[i] || tagAt(m, ...hit.at(m.at));
    return m.kind === "yd" ? `<circle cx="${x}" cy="${y}" r="4" fill="#ffcf3a" stroke="#111" stroke-width=".8"/><text class="yd" x="${f(t[0])}" y="${f(t[1] + 14)}">${m.text}</text>`
      : m.kind === "dist" ? `<rect x="${f(t[0])}" y="${f(t[1])}" width="${f(m.w)}" height="24" rx="7"/><text class="ds" x="${f((t[0] + t[2]) / 2)}" y="${f(t[1] + 17)}">${m.text}</text>`
      : `<circle cx="${x}" cy="${y}" r="5" fill="#fff" stroke="#15392a" stroke-width="2"/><rect x="${f(t[0])}" y="${f(t[1])}" width="${f(m.w)}" height="20" rx="6"/><text class="dr" x="${f((t[0] + t[2]) / 2)}" y="${f(t[1] + 14.3)}">${m.text}</text>`; }).join("");
  map.innerHTML = `<div class="hp-rot" style="transform:translate(${W / 2}px,${H / 2}px) rotate(${-brg / R}deg) scale(${scale})">${tiles}</div><svg class="hp-marks" viewBox="0 0 ${W} ${H}" width="${W}" height="${H}"><polyline points="${q.map(p => pt(p).join(",")).join(" ")}" fill="none" stroke="#fff" stroke-width="2.4" stroke-dasharray="6 5" opacity=".92"/><circle cx="${tx}" cy="${ty}" r="4.5" fill="#4f9dff" stroke="#fff" stroke-width="1.2"/><circle cx="${gx}" cy="${gy}" r="5" fill="#f2d33c" stroke="#111"/>${svg}</svg>`;
}
