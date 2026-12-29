// Where a normal drive ends up on a hole: 230 yards from the tee dot when the hole lets you hit it that far, otherwise the bend you have to stop at.
export const DRIVE = 230;
const OFF_LINE = 15; // a straight 230 may stray this many yards from the middle of the hole before we say the bend is in the way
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
  // the spot on the hole's line that is 230 yards from the tee in a straight shot
  let end = null, seg = 0;
  for (let i = 1; i < q.length && !end; i++) if (gap(q[0], q[i]) >= DRIVE) { let a = 0, b = 1; const at = t => [q[i - 1][0] + (q[i][0] - q[i - 1][0]) * t, q[i - 1][1] + (q[i][1] - q[i - 1][1]) * t]; for (let n = 0; n < 40; n++) { const m = (a + b) / 2; Math.hypot(...at(m)) < DRIVE ? a = m : b = m; } end = at(b); seg = i; }
  if (!end) return none;
  let left = gap(end, q[seg]); for (let i = seg + 1; i < q.length; i++) left += gap(q[i - 1], q[i]);
  const stray = Math.max(0, ...q.slice(1, seg).map(p => Math.abs(p[0] * end[1] - p[1] * end[0]) / DRIVE));
  if (left < LEAVES || stray > OFF_LINE) return none;
  return { drive: { at: back(end), yards: DRIVE, left: Math.round(left), stray: Math.round(stray) }, turns: turns.filter((t, i) => i || t.yards > 330), was: turns[0]?.yards <= 330 ? turns[0].yards : null };
}
