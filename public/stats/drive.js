// Where a normal drive ends up on a hole: 230 yards from the tee dot when the hole lets you hit it that far, otherwise the longest shorter drive that fits. Every par 4 and par 5 gets one.
export const DRIVE = 230;
const OFF_LINE = 15; // a straight 230 may stray this many yards from the middle of the hole before we say the bend is in the way, and the drive has to be shorter
const LEAVES = 40; // and it has to stop at least this far short of the green
const YD = 1.09361, rad = d => d * Math.PI / 180;
export function driveMark(line, par) {
  const o = line[0], k = Math.cos(rad(o[0])) * 111320 * YD, q = line.map(([a, b]) => [(b - o[1]) * k, (a - o[0]) * 110540 * YD]);
  const back = ([x, y]) => [o[0] + y / (110540 * YD), o[1] + x / k], gap = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);
  // real bends (12 degrees or more), with the walking distance from the tee
  const turns = []; let run = 0;
  for (let i = 1; i < q.length; i++) {
    run += gap(q[i - 1], q[i]); if (i === q.length - 1) break;
    const h1 = Math.atan2(q[i][0] - q[i - 1][0], q[i][1] - q[i - 1][1]), h2 = Math.atan2(q[i + 1][0] - q[i][0], q[i + 1][1] - q[i][1]);
    const turn = Math.abs(((h2 - h1) * 180 / Math.PI + 540) % 360 - 180);
    if (turn >= 12) turns.push({ at: line[i], yards: Math.round(run) });
  }
  const none = { drive: null, turns };
  if (par === 3) return none;
  // walk the hole's line: every spot that a straight shot can reach without straying, with room left before the green
  const total = q.slice(1).reduce((t, p, i) => t + gap(q[i], p), 0); let best = null; run = 0;
  const check = (p, seg, gone) => {
    const yards = Math.hypot(...p), left = total - gone; if (yards > DRIVE + 0.01 || yards < 1 || left < LEAVES) return;
    const stray = Math.max(0, ...q.slice(1, seg).map(b => Math.abs(b[0] * p[1] - b[1] * p[0]) / yards));
    if (stray <= OFF_LINE && yards > (best?.yards ?? 0)) best = { at: back(p), yards, left: Math.round(left), stray: Math.round(stray) };
  };
  for (let i = 1; i < q.length; i++) {
    const a = q[i - 1], b = q[i], d = gap(a, b), at = t => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
    for (let s = 0; s < d; s += 0.5) check(at(s / d), i, run + s);
    if (Math.hypot(...a) < DRIVE && Math.hypot(...b) >= DRIVE) { let lo = 0, hi = 1; for (let n = 0; n < 40; n++) { const m = (lo + hi) / 2; Math.hypot(...at(m)) < DRIVE ? lo = m : hi = m; } check(at(hi), i, run + d * hi); } // exactly 230
    run += d;
  }
  if (!best) return none;
  best.yards = Math.round(best.yards);
  return { drive: best, turns: turns.filter((t, i) => i || t.yards > 330), was: turns[0]?.yards <= 330 ? turns[0].yards : null };
}
