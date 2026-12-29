// Hole lines Jim has adjusted on the Hole preview page. They're kept in the golf database and replace the line in the course's map file for everyone.
import { API } from "./golf-data.js?v=20261229p";
const KEEP = "golfHoleLines.v1";
let loading = null, lines = {};
export function publishedLines() {
  return loading ||= fetch(`${API}/lines`, { cache: "no-store", signal: AbortSignal.timeout?.(5000) }).then(r => { if (!r.ok) throw new Error(`HTTP ${r.status}`); return r.json(); })
    .then(b => { lines = b.lines || {}; try { localStorage.setItem(KEEP, JSON.stringify(lines)); } catch {} return lines; })
    .catch(() => { try { lines = JSON.parse(localStorage.getItem(KEEP) || "{}"); } catch {} return lines; });
}
// Outlines (green, tee boxes, bunkers) that sit nowhere near the new line belong to the spot the hole was wrongly drawn at.
const near = (f, line) => f.g?.some(p => { const k = Math.cos(p[0] * Math.PI / 180) * 111320; return line.some((b, i) => { if (!i) return false; const a = line[i - 1], A = [(a[1] - p[1]) * k, (a[0] - p[0]) * 110540], B = [(b[1] - p[1]) * k, (b[0] - p[0]) * 110540], d = [B[0] - A[0], B[1] - A[1]], t = Math.max(0, Math.min(1, -(A[0] * d[0] + A[1] * d[1]) / (d[0] ** 2 + d[1] ** 2 || 1))); return Math.hypot(A[0] + d[0] * t, A[1] + d[1] * t) < 60; }); });
export function withLines(geo, course, mine, extra = {}) {
  const ns = Object.keys(mine || {}).map(Number); if (!ns.length) return geo;
  const old = new Map((geo?.holes || []).map(h => [h.n, h]));
  for (const n of ns) old.set(n, { ...old.get(n), n, line: mine[n], f: (old.get(n)?.f || []).filter(f => near(f, mine[n])), ...extra });
  return { ...(geo || { course }), holes: [...old.values()].sort((a, b) => a.n - b.n) };
}
export async function withPublished(geo, course) { return withLines(geo, course, (await publishedLines())[course]); }
export const isPublished = (course, hole) => Boolean(lines[course]?.[hole]);
// line = null puts the original back. Resolves to "" when it worked, otherwise why it didn't.
export async function publishLine(course, hole, line) {
  let key = null; try { key = localStorage.getItem("golfEntryKey"); } catch {}
  if (!key) return "no passcode on this device";
  try {
    const r = await fetch(`${API}/lines`, { method: "POST", headers: { "Content-Type": "application/json", "X-Golf-Key": key }, body: JSON.stringify({ course, hole, line }) });
    const b = await r.json().catch(() => ({})); if (!r.ok) return b.error || `HTTP ${r.status}`;
  } catch { return "no connection"; }
  await publishedLines();
  lines[course] ||= {}; if (line) lines[course][hole] = line; else delete lines[course][hole];
  try { localStorage.setItem(KEEP, JSON.stringify(lines)); } catch {}
  return "";
}
