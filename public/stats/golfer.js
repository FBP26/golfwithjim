// The two front pages of Stats: "My stats" (everything about one golfer) and "The best" (the group's leaders and records).
// Helpers come from stats.js so both pages count rounds, cards and handicaps the same way as the rest of the site.
export function makeGolferViews(H) {
  const { D, state, esc, fmt, pct, avg, fmtDate, toPar, RESULTS, LABEL, COLORS, resultCounts, resultName, accuracy, cardsOf, fullCards, byBest, rid, scorecard, partnersOf, outingKey, complexOf, lineChart, hbars, flow, bestHolesFor, holeTile, holePh, handicapRows, summaryText, tipAttr } = H;
  const holesOf = rs => rs.flatMap(r => r.holes), thisYear = new Date().getFullYear();
  const signed = (v, d = 2) => `${v >= 0 ? "+" : "−"}${fmt(Math.abs(v), d)}`;
  const nth = n => `${n}${n % 100 > 10 && n % 100 < 14 ? "th" : ["th", "st", "nd", "rd"][n % 10] || "th"}`;
  const plural = (n, one, many = `${one}s`) => `${n.toLocaleString()} ${n === 1 ? one : many}`;
  const inPeriod = (r, y) => !y || (y === "12m" ? r.date >= new Date(Date.now() - 365 * 86400000).toISOString().slice(0, 10) : String(r.year) === y);
  const periodName = y => !y ? "all time" : y === "12m" ? "the last 12 months" : y;
  const who = p => `<button type="button" class="wholink" data-me="${esc(p)}">${esc(p)}</button>`;

  // ---------- numbers for every golfer in a period ----------
  const cache = new Map();
  function summaries(y) {
    if (cache.has(y)) return cache.get(y);
    const by = new Map(); for (const r of D.rounds) if (inPeriod(r, y)) { if (!by.has(r.player)) by.set(r.player, []); by.get(r.player).push(r); }
    const out = [...by].map(([p, rounds]) => {
      const holes = holesOf(rounds), full = fullCards(rounds), c = resultCounts(holes), a = accuracy(holes);
      return { p, rounds, holes, full, c, a, n: rounds.length, avg18: avg(full.map(r => r.score)), over: avg(holes.map(h => h.diff)), best: full.reduce((b, r) => !b || byBest(r, b) < 0 ? r : b, null), good: c.birdie + c.eagle, fir: a.firN ? a.fir / a.firN : NaN, gir: a.girN ? a.gir / a.girN : NaN, doubles: holes.length ? 18 * (c.double + c.triple) / holes.length : NaN };
    });
    cache.set(y, out); return out;
  }
  // Where one golfer stands among those with enough rounds for the number to mean something.
  function rank(y, p, val, ok, low) {
    const list = summaries(y).filter(s => ok(s) && Number.isFinite(val(s))).sort((a, b) => low ? val(a) - val(b) : val(b) - val(a)), i = list.findIndex(s => s.p === p);
    if (i < 0) return ""; const at = list.findIndex(s => val(s) === val(list[i]));
    return `${at === 0 ? "First" : nth(at + 1)} of ${plural(list.length, "golfer")}`;
  }
  const minFull = y => y ? 3 : 10;

  // ---------- records ----------
  function nines(rounds) { return rounds.flatMap(r => [[1, 9, "front nine"], [10, 18, "back nine"]].map(([a, b, side]) => { const hs = r.holes.filter(h => h.hole >= a && h.hole <= b); return hs.length === 9 ? { r, side, score: hs.reduce((t, h) => t + h.score, 0), par: hs.reduce((t, h) => t + h.par, 0) } : null; }).filter(Boolean)); }
  function run(r, ok) { let best = 0, cur = 0; for (const h of r.holes) { cur = ok(h) ? cur + 1 : 0; if (cur > best) best = cur; } return best; }
  const top = (list, val, low) => list.reduce((b, x) => { const v = val(x); if (!Number.isFinite(v)) return b; return !b || (low ? v < b.v : v > b.v) || (v === b.v && (x.r || x).date > (b.x.r || b.x).date) ? { v, x } : b; }, null);
  // Personal records, in three groups. `all` is every round behind a record made of more than one; `where` replaces the course name.
  function records(rounds) {
    const cards = cardsOf(rounds).toSorted((a, b) => a.date.localeCompare(b.date) || a.roundNumber - b.roundNumber), full = cards.filter(c => c.full), out = [];
    let group = ""; const add = (name, value, r, note = "", all = null, where = "") => out.push({ group, name, value, r, note, all, where });
    const over = r => r.score - r.par, count = ok => r => r.holes.filter(ok).length, drives = r => r.holes.filter(h => h.par > 3), hitGreen = h => Boolean(h.green) && h.green !== "miss";
    const other = (list, v, same) => list.some(x => over(x) === v && !same(x)) ? list.filter(x => !same(x)) : list; // on a tie, show a round that isn't already listed above
    const inARow = (list, ok) => { let cur = [], best = []; for (const r of list) { cur = ok(r) ? [...cur, r] : []; if (cur.length && cur.length >= best.length) best = cur; } return best; };

    group = "Low scores";
    const best = full.reduce((b, r) => !b || byBest(r, b) < 0 ? r : b, null); if (best) add("Lowest 18", best.score, best, `par ${best.par}`);
    const vs = full.length ? top(other(full, Math.min(...full.map(over)), r => r === best), over, true) : null; if (vs) add("Best vs par", toPar(vs.v), vs.x, `${vs.x.score} on a par ${vs.x.par}`);
    const halves = nines(rounds), nine = top(halves, x => x.score, true); if (nine) add("Lowest nine", nine.v, nine.x.r, `${nine.x.side}, par ${nine.x.par}`);
    const nineVs = halves.length ? top(other(halves, Math.min(...halves.map(over)), x => x === nine.x), over, true) : null; if (nineVs) add("Best nine vs par", toPar(nineVs.v), nineVs.x.r, `${nineVs.x.side}, ${nineVs.x.score} on a par ${nineVs.x.par}`);
    let five = null; for (let i = 5; i <= full.length; i++) { const five5 = full.slice(i - 5, i), v = avg(five5.map(r => r.score)); if (!five || v <= five.v) five = { v, all: five5 }; }
    if (five) add("Best 5-round average", fmt(five.v), five.all.at(-1), "18-hole rounds in a row", five.all);

    group = "In one round";
    const birds = top(cards, count(h => h.diff < 0)); if (birds?.v) add("Most birdies", birds.v, birds.x);
    const pars = top(cards, count(h => h.diff <= 0)); if (pars?.v) add("Most pars or better", pars.v, pars.x);
    const bad = top(full, count(h => h.diff >= 2), true); if (bad) add("Fewest doubles+", bad.v, bad.x, "doubles or worse in 18");
    for (const [par, least] of [[3, 4], [5, 3]]) { const x = top(full.filter(r => count(h => h.par === par)(r) >= least), r => r.holes.reduce((s, h) => s + (h.par === par ? h.diff : 0), 0), true); if (x) add(`Best on par ${par}s`, x.v ? toPar(x.v) : "Even", x.x, `${count(h => h.par === par)(x.x)} holes`); }
    const half = (r, a, b) => { const hs = r.holes.filter(h => h.hole >= a && h.hole <= b); return hs.length === 9 ? { d: hs.reduce((s, h) => s + h.diff, 0), s: hs.reduce((s, h) => s + h.score, 0) } : null; };
    const jump = top(full.filter(r => !r.pieces && half(r, 1, 9) && half(r, 10, 18)), r => half(r, 1, 9).d - half(r, 10, 18).d); if (jump?.v > 0) add("Back nine better by", jump.v, jump.x, `${half(jump.x, 1, 9).s} then ${half(jump.x, 10, 18).s}`);
    const fairways = top(full.filter(r => drives(r).filter(h => h.fir != null).length >= drives(r).length - 1), r => drives(r).filter(h => h.fir).length); if (fairways?.v) add("Most fairways hit", fairways.v, fairways.x, `of ${drives(fairways.x).length}`);
    const greens = top(full.filter(r => count(h => h.green != null)(r) >= 17), count(hitGreen)); if (greens?.v) add("Most greens hit", greens.v, greens.x);
    // fairway and green both hit on the same hole, for par 4s and 5s
    const pure = top(full.filter(r => drives(r).filter(h => h.fir != null && h.green != null).length >= drives(r).length - 1), r => drives(r).filter(h => h.fir && hitGreen(h)).length); if (pure?.v) add("Fairway + green hit", pure.v, pure.x, `on the same hole, of ${drives(pure.x).length}`);

    group = "Runs and big days";
    const hot = top(cards, r => run(r, h => h.diff < 0)); if (hot?.v) add("Birdie-or-better run", hot.v, hot.x, "holes in a row");
    const streak = top(cards, r => run(r, h => h.diff <= 0)); if (streak?.v > 1) add("Par-or-better run", streak.v, streak.x, "holes in a row");
    const clean = top(cards, r => run(r, h => h.diff <= 1)); if (clean?.v > 1) add("Bogey-or-better run", clean.v, clean.x, "holes in a row");
    // rounds in a row with a birdie or better in each: every round counts, nines too
    const birdRow = inARow(cards, r => r.holes.some(h => h.diff < 0)); if (birdRow.length) add("Birdie rounds in a row", birdRow.length, birdRow.at(-1), "at least one in each", birdRow);
    // the target is this golfer's own: their average, rounded up to the next 5
    const target = full.length ? Math.ceil(avg(full.map(r => r.score)) / 5) * 5 : 0, under = inARow(full, r => r.score < target); if (under.length > 1) add(`Under ${target} in a row`, under.length, under.at(-1), "18-hole rounds", under);
    const days = [...Map.groupBy(cards, r => r.date).values()].map(all => ({ all, date: all[0].date, n: all.reduce((s, r) => s + r.holes.length, 0) })), long = top(days, d => d.n);
    if (long?.v > 18) add("Most holes in a day", long.v, long.x.all.at(-1), "", long.x.all, [...new Set(long.x.all.map(r => r.course))].join(" + "));
    return out;
  }
  const roundRow = (r, cells) => `<tr class="clickable" data-round="${rid(r)}">${cells}</tr>`;
  // Dates are short on phones (12/26/26) so each record stays on one line.
  const day = iso => { const [y, m, d] = iso.split("-").map(Number); return `<td class="d" data-v="${iso}"><span class="xs-no">${fmtDate(iso)}</span><span class="xs-in">${m}/${d}/${String(y).slice(2)}</span></td>`; };
  // A column named "~Tees" is left out on phones; its value sits under the course name there instead.
  const xs = (...bits) => `<small class="xs-yes">${bits.filter(Boolean).join(" · ")}</small>`;
  const table = (head, rows, cls = "") => `<div class="scroll"><table class="data fit ${cls}"><thead><tr>${head.map(h => { const s = typeof h === "string" ? h : h[0], no = s[0] === "~"; return `<th class="${typeof h === "string" ? "" : "n"}${no ? " xs-no" : ""}">${no ? s.slice(1) : s}</th>`; }).join("")}</tr></thead><tbody>${rows}</tbody></table></div>`;

  // ---------- expandable sections ----------
  const section = (id, title, gist, body, open = false) => { const on = H.openSections.has(id) ? H.openSections.get(id) : open; return `<details class="card sec" data-sec="${id}" ${on ? "open" : ""}><summary><span class="sec-t">${title}</span><span class="sec-g">${gist}</span></summary><div class="sec-b">${body}</div></details>`; };

  // ---------- My stats ----------
  function pickMe() {
    const list = summaries("").toSorted((a, b) => b.n - a.n), chips = list.slice(0, 18).toSorted((a, b) => a.p.localeCompare(b.p));
    return `<section class="card pickme"><h2>Whose stats do you want to see?</h2><p class="explain">Pick your name once and this page remembers you on this device.</p>
      <div class="pick-names">${chips.map(s => `<button type="button" data-me="${esc(s.p)}">${esc(s.p)}</button>`).join("")}</div>
      <label class="field">Not there? Choose from everyone<select data-mesel><option value="">Pick a golfer…</option>${list.toSorted((a, b) => a.p.localeCompare(b.p)).map(s => `<option value="${esc(s.p)}">${esc(s.p)} (${s.n})</option>`).join("")}</select></label></section>`;
  }
  function meView() {
    const p = state.me, everything = D.rounds.filter(r => r.player === p); if (!p || !everything.length) return pickMe();
    const y = state.span, s = summaries(y).find(x => x.p === p), years = [...new Set(everything.map(r => r.year))].sort((a, b) => b - a);
    const names = summaries("").toSorted((a, b) => a.p.localeCompare(b.p));
    const head = `<section class="card mehead"><h2>${esc(p)}</h2><div class="me-pick"><label class="field">Golfer<select data-mesel>${names.map(x => `<option value="${esc(x.p)}" ${x.p === p ? "selected" : ""}>${esc(x.p)}</option>`).join("")}</select></label>
      <label class="field">Show<select data-span>${[["", "All time"], ["12m", "Last 12 months"], ...years.map(v => [String(v), v])].map(([v, l]) => `<option value="${v}" ${v === y ? "selected" : ""}>${l}</option>`).join("")}</select></label></div></section>`;
    if (!s) return head + `<section class="card"><p class="muted">${esc(p)} has no rounds in ${periodName(y)}. Pick another stretch above.</p></section>`;

    const { rounds, holes, full, c, a } = s, hc = handicapRows().find(r => r.p === p), recent = fullCards(everything).toSorted((x, z) => z.date.localeCompare(x.date) || z.roundNumber - x.roundNumber);
    const last5 = avg(recent.slice(0, 5).map(r => r.score)), group = summaries(y).filter(x => x.p !== p), gHoles = group.flatMap(x => x.holes);
    const ok18 = x => x.full.length >= minFull(y);
    // The tiles: tap one to see what it means and where you stand.
    const tiles = [
      ["Handicap", hc?.index == null ? "–" : fmt(hc.index), hc?.index == null ? "Needs three rounds at rated tees." : `The average of the ${hc.use === 1 ? "best score" : `${hc.use} best scores`} from the last ${hc.of}, adjusted for how hard each course is. An estimate, not an official GHIN number. ${(() => { const l = handicapRows().filter(r => r.index != null), i = l.findIndex(r => r.p === p); return `${nth(i + 1)} lowest of ${plural(l.length, "golfer")}.`; })()} <button type="button" class="linkish" data-gohcp="${esc(p)}">See the rounds behind it</button>`],
      ["Average 18", fmt(s.avg18), full.length ? `Across ${plural(full.length, "full 18-hole round")}. ${rank(y, p, x => x.avg18, ok18, true) || `Ranked once there are ${minFull(y)} full rounds`}${rank(y, p, x => x.avg18, ok18, true) ? ` with ${minFull(y)} or more full rounds` : ""}.` : "No full 18-hole rounds in this stretch."],
      ["Best 18", s.best?.score ?? "–", s.best ? `${esc(s.best.course)}, ${fmtDate(s.best.date)}: ${esc(summaryText(s.best))}. ${rank(y, p, x => x.best?.score, x => x.best, true)}. <button type="button" class="linkish" data-gobest>See the scorecard</button>` : "No full 18-hole rounds in this stretch."],
      ["Last 5 rounds", fmt(last5), recent.length ? `The average of the latest ${Math.min(5, recent.length)} full rounds, whatever stretch is picked above: ${recent.slice(0, 5).map(r => r.score).join(", ")}. The all-time average is ${fmt(avg(recent.map(r => r.score)))}.` : "No full rounds yet."],
      ["Rounds", s.n.toLocaleString(), `${plural(holes.length, "hole")} on ${plural(new Set(rounds.map(r => r.date)).size, "day")}, about ${Math.round(holes.reduce((t, h) => t + (h.yards || 0), 0) / 1760).toLocaleString()} miles of golf. ${rank(y, p, x => x.n, () => true)} for rounds played.`],
      ["Birdies or better", s.good.toLocaleString(), `${c.eagle ? `${plural(c.eagle, "eagle")} and ${plural(c.birdie, "birdie")}` : plural(c.birdie, "birdie")}: one every ${s.good ? Math.round(holes.length / s.good) : "–"} holes. ${rank(y, p, x => x.good / x.holes.length, x => x.holes.length >= 90)}${s.holes.length >= 90 ? " by how often." : ""}`],
      ["Fairways", pct(a.fir, a.firN), a.firN ? `Tee shots that found the fairway on par 4s and 5s: ${a.fir} of ${a.firN} tracked. ${rank(y, p, x => x.fir, x => x.a.firN >= 50) || "Ranked after 50 tracked holes"}.` : "Fairways haven't been tracked in this stretch."],
      ["Greens", pct(a.gir, a.girN), a.girN ? `Greens in regulation: on the putting surface with two putts left for par, ${a.gir} of ${a.girN} tracked. ${rank(y, p, x => x.gir, x => x.a.girN >= 72) || "Ranked after 72 tracked holes"}.${a.sgir ? ` ${plural(a.sgir, "super green")}, putting for eagle.` : ""}` : "Greens haven't been tracked in this stretch."],
    ];
    const kpis = `<div class="kpis taps">${tiles.map(([l, v, why], i) => `<button type="button" class="kpi" data-why="${i}" aria-expanded="false"><span class="v">${v}</span><span class="l">${l}</span></button>`).join("")}</div><p class="why" id="why" role="status" data-list="${esc(JSON.stringify(tiles.map(t => t[2])))}">Tap a number to see what it means and where you rank.</p>`;

    // Latest round
    const last = cardsOf(everything).toSorted((x, z) => z.date.localeCompare(x.date) || z.roundNumber - x.roundNumber)[0];
    const before = recent.filter(r => r !== last && r.id !== last.id), usual = avg(before.slice(0, 20).map(r => r.score)), gap = last.full ? last.score - usual : NaN;
    const verdict = !Number.isFinite(gap) ? "" : Math.abs(gap) < 0.5 ? "Right on the average of the 20 rounds before it." : `${fmt(Math.abs(gap))} ${gap < 0 ? "better" : "worse"} than the average of the ${Math.min(20, before.length)} rounds before it.`;
    const latest = section("latest", "Latest round", `${last.score}${last.full ? "" : ` for ${last.count} holes`} at ${esc(last.course)}, ${fmtDate(last.date)}`, `${verdict ? `<p>${verdict}</p>` : ""}<div class="scroll">${scorecard(last)}</div>`, true);

    // Scoring
    const pts = full.toSorted((x, z) => x.date.localeCompare(z.date)).map(r => ({ y: r.score, date: r.date, color: "var(--birdie)", tip: scorecard(r) }));
    const perYear = years.map(v => summaries(String(v)).find(x => x.p === p)).filter(Boolean), [now, prev] = perYear.filter(x => x.full.length >= 3);
    const trendGist = now && prev ? (() => { const d = now.avg18 - prev.avg18, ny = now.rounds[0].year, py = prev.rounds[0].year; return Math.abs(d) < 0.05 ? `Level in ${ny} and ${py}` : `${fmt(Math.abs(d))} ${d < 0 ? "better" : "worse"} in ${ny} than ${py}`; })() : `Average ${fmt(s.avg18)}`;
    const scoring = section("scoring", "Scoring over time", trendGist, `<p class="explain">Each dot is a full round and the line is the average of the last 10. Tap a dot for its scorecard.</p>${lineChart(pts, { rolling: 10, yLabel: "18-hole scores", height: 300 })}
      <h3 class="subhead">Year by year</h3>${table(["Year", ["Rounds"], ["Avg 18"], ["Best 18"], ["Over/<wbr>hole"], ["Birdies+"], ["FIR"], ["GIR"]], perYear.map(x => `<tr><td>${x.rounds[0].year}</td><td class="n">${x.n}</td><td class="n">${fmt(x.avg18)}</td><td class="n">${x.best?.score ?? "–"}</td><td class="n">${fmt(x.over, 2)}</td><td class="n">${x.good || ""}</td><td class="n">${pct(x.a.fir, x.a.firN)}</td><td class="n">${pct(x.a.gir, x.a.girN)}</td></tr>`).join(""))}`, true);

    // Records
    const recs = records(rounds), recTable = recs.length ? table(["Record", ["&nbsp;"], "Where", "Date"], recs.map((x, i) => (x.group === recs[i - 1]?.group ? "" : `<tr class="grp"><th colspan="4" scope="colgroup">${x.group}</th></tr>`) + (x.all?.length > 1 ? c => roundRow(x.r, c).replace("<tr ", `<tr data-run="${x.all.map(rid).join(" ")}" `) : c => roundRow(x.r, c))(`<td>${x.name}${x.note ? `<span class="muted xs-no"> · ${x.note}</span>` : ""}</td><td class="n"><b>${x.value}</b></td><td class="one">${x.where ? esc(x.where) : x.all?.length > 1 ? `from <span class="xs-no">${fmtDate(x.all[0].date)}</span><span class="xs-in">${x.all[0].date.split("-").map(Number).slice(1).join("/")}/${x.all[0].date.slice(2, 4)}</span>` : esc(x.r.course)}</td>${day(x.r.date)}`)).join(""), "nosort recs") : `<p class="muted">Nothing yet.</p>`;
    const personal = section("records", "Personal records", s.best ? `Lowest 18: ${s.best.score}` : recs[0] ? `${recs[0].name}: ${recs[0].value}` : "", `<p class="explain">Tap a record to see that scorecard.</p>${recTable}`, true);

    // Strengths and weaknesses against the group
    const rows = [3, 4, 5].map(k => { const mine = holes.filter(h => h.par === k), them = gHoles.filter(h => h.par === k); return { k, n: mine.length, b: mine.filter(h => h.diff < 0).length, m: avg(mine.map(h => h.diff)), g: avg(them.map(h => h.diff)) }; }).filter(r => r.n);
    const edge = rows.filter(r => r.n >= 18 && Number.isFinite(r.g)).toSorted((x, z) => (x.m - x.g) - (z.m - z.g));
    const share = k => holes.length ? c[k] / holes.length : 0;
    const strokes = section("strokes", "Where the strokes go", edge.length > 1 ? `Strongest on par ${edge[0].k}s, weakest on par ${edge.at(-1).k}s` : `${signed(s.over)} per hole`, `
      <h3 class="subhead">Compared with the rest of the group</h3>${table(["Holes", ["Played"], ["You"], ["Group"], ["Birdies+"]], rows.map(r => { return `<tr><td>Par ${r.k}s</td><td class="n">${r.n.toLocaleString()}</td><td class="n">${signed(r.m)}</td><td class="n">${Number.isFinite(r.g) ? signed(r.g) : "–"}</td><td class="n"><b>${r.b}</b> <span class="muted">· ${fmt(100 * r.b / r.n)}%</span></td></tr>`; }).join(""), "nosort")}
      <h3 class="subhead">How the holes finish</h3>${hbars(RESULTS.map(k => ({ label: LABEL[k], v: share(k) * 100, color: COLORS[k], note: `${c[k].toLocaleString()} · ${c[k] && share(k) < .001 ? fmt(share(k) * 100, 2) + "%" : pct(c[k], holes.length)}` })))}
      <h3 class="subhead">After the tee shot and approach (par 4s and 5s)</h3>${flow(holes)}<h3 class="subhead">Par 3s</h3>${flow(holes, true)}`);

    // Courses
    const spots = [...new Set(rounds.map(r => r.course))].map(k => { const rs = rounds.filter(r => r.course === k), hs = holesOf(rs), fu = rs.filter(r => r.full); return { k, n: rs.length, avg18: avg(fu.map(r => r.score)), best: fu.length ? Math.min(...fu.map(r => r.score)) : null, over: avg(hs.map(h => h.diff)), h: hs.length, last: rs.reduce((m, r) => r.date > m ? r.date : m, "") }; }).sort((x, z) => z.n - x.n);
    const good = spots.filter(x => x.h >= 36).toSorted((x, z) => x.over - z.over)[0];
    const courses = section("courses", "Courses", `${plural(spots.length, "course")}${good ? `, best at ${esc(good.k)}` : ""}`, `<p class="explain">Tap a course to see how you play each of its holes.</p>${table(["Course", ["Rounds"], ["Avg 18"], ["Best 18"], ["Over/<wbr>hole"], "Last played"], spots.map(x => `<tr class="clickable" data-mycourse="${esc(x.k)}"><td class="one">${esc(x.k)}</td><td class="n">${x.n}</td><td class="n">${fmt(x.avg18)}</td><td class="n">${x.best ?? "–"}</td><td class="n">${fmt(x.over, 2)}</td>${day(x.last)}</tr>`).join(""))}`);

    // Holes
    const byHole = new Map(); for (const h of holes) { if (h.condition) continue; const k = `${h.round.course}|${h.hole}`; if (!byHole.has(k)) byHole.set(k, []); byHole.get(k).push(h); }
    const often = [...byHole].filter(([, hs]) => hs.length >= 4).map(([k, hs]) => { const i = k.lastIndexOf("|"); return { course: k.slice(0, i), hole: Number(k.slice(i + 1)), par: Math.round(avg(hs.map(h => h.par))), yards: hs[0].yards, hs, over: avg(hs.map(h => h.diff)), c: resultCounts(hs) }; }).sort((x, z) => z.over - x.over);
    const gal = list => `<div class="hgallery">${list.map(r => holeTile(r.course, r, `<div class="ht-course">${esc(r.course)}</div>`)).join("")}</div>`;
    const holesSec = section("holes", "Best and toughest holes", often.length ? `Toughest: ${esc(often[0].course)} #${often[0].hole}` : "", `${often.length ? `<h3 class="subhead">Toughest (played 4 or more times)</h3>${gal(often.slice(0, 6))}` : ""}<h3 class="subhead">Best</h3>${bestHolesFor(holes, 25)}`);

    // Birdies
    const great = holes.filter(h => h.diff < 0).sort((x, z) => x.diff - z.diff || z.round.date.localeCompare(x.round.date)), lastOne = great.toSorted((x, z) => z.round.date.localeCompare(x.round.date))[0];
    const birdies = section("birdies", "Every birdie and eagle", great.length ? `${plural(great.length, "hole")}, latest ${fmtDate(lastOne.round.date)}` : "None yet in this stretch", great.length ? table([" ", "Result", "Course", ["Hole"], ["Par"], ["~Yds"], "Date"], great.slice(0, 300).map(h => `<tr class="clickable" data-round="${h.round.id}" data-hole="${h.hole}"><td class="ph">${holePh(h.round.course, h.hole, "mini")}</td><td><span class="pill r-${resultName(h.diff)}">${h.score === 1 ? "ace" : resultName(h.diff)}</span></td><td>${esc(h.round.course)}${xs(h.yards ? `${h.yards} yds` : "")}</td><td class="n">${h.hole}</td><td class="n">${h.par}</td><td class="n xs-no">${h.yards || ""}</td>${day(h.round.date)}</tr>`).join("")) + (great.length > 300 ? `<p class="muted">Showing 300 of ${great.length}.</p>` : "") : `<p class="muted">Keep swinging.</p>`);

    // Partners. Each day together is one result: fewer strokes over the holes both played that day, so the results add up to the days
    // even when somebody plays 9, leaves early or goes around again.
    const pals = new Map(), shots = rs => { const m = new Map(); for (const r of rs.toSorted((a, b) => a.roundNumber - b.roundNumber)) for (const h of r.holes) { const k = `${r.course}|${h.hole}`; if (!m.has(k)) m.set(k, []); m.get(k).push(h.score); } return m; };
    for (const [, mine] of Map.groupBy(rounds, outingKey)) { const my = shots(mine);
      for (const [n, rs] of Map.groupBy(partnersOf(mine[0]), r => r.player)) { if (!pals.has(n)) pals.set(n, { days: new Map(), w: 0, l: 0, t: 0 });
        const day = pals.get(n).days, sum = day.get(mine[0].date) || [0, 0]; for (const [k, v] of shots(rs)) for (let q = 0; q < Math.min(v.length, my.get(k)?.length || 0); q++) { sum[0] += my.get(k)[q] - v[q]; sum[1]++; } day.set(mine[0].date, sum); } }
    for (const v of pals.values()) for (const [d, held] of v.days.values()) if (held) v[d < 0 ? "w" : d > 0 ? "l" : "t"]++;
    const mates = [...pals].sort((x, z) => z[1].days.size - x[1].days.size);
    const partners = section("partners", "Playing partners", mates.length ? `Most often with ${esc(mates[0][0])} (${plural(mates[0][1].days.size, "day")})` : "", `<p class="explain">One result per day: whoever took fewer strokes over the holes you both played. No strokes given.</p>${table(["Golfer", ["Days"], ["You won"], ["They won"], ["Tied"]], mates.slice(0, 60).map(([n, v]) => `<tr><td>${who(n)}</td><td class="n">${v.days.size}</td><td class="n">${v.w}</td><td class="n">${v.l}</td><td class="n">${v.t}</td></tr>`).join(""))}`);

    // Every round
    const cards = cardsOf(rounds).sort((x, z) => z.date.localeCompare(x.date) || z.roundNumber - x.roundNumber);
    const all = section("rounds", "Every round", plural(s.n, "round"), `<p class="explain">Tap a round for the scorecard. Tap a column name to sort by it.<span class="xs-in"> A number after the course means it wasn't 18 holes.</span></p>${table(["Date", "Course", "~Tees", ["~Holes"], ["Score"], ["+/-"], ["Birdies+"], ["Pars"]], cards.slice(0, 500).map(r => { const k = resultCounts(r.holes); return roundRow(r, `${day(r.date)}<td class="one">${esc(r.course)}${r.count === 18 ? "" : `<span class="muted xs-in"> · ${r.count}</span>`}</td><td class="xs-no">${esc(r.tees)}</td><td class="n xs-no">${r.count}</td><td class="n"><b>${r.score}</b></td><td class="n">${toPar(r.score - r.par)}</td><td class="n">${(k.birdie + k.eagle) || ""}</td><td class="n">${k.par || ""}</td>`); }).join(""))}`);

    return `${head}${kpis}<div class="sec-tools"><button type="button" class="linkish" data-secall="1">Open all</button> · <button type="button" class="linkish" data-secall="0">Close all</button></div>${latest}${scoring}${personal}${strokes}${courses}${holesSec}${birdies}${partners}${all}`;
  }

  // ---------- The best ----------
  function leadersView() {
    // always the whole history: a year picked on another page doesn't carry over, because this page has no filters
    const y = "", S = summaries(y), min = minFull(y), latest = D.rounds.reduce((m, r) => r.date > m ? r.date : m, "");
    // `one` gives the round a line is about: tapping that line opens its scorecard and hole pictures underneath.
    const board = (title, note, list, row, one) => { const line = (x, i) => `<li${one ? ` class="opens" data-round="${rid(one(x))}" tabindex="0" role="button" aria-expanded="false"` : ""}><span class="bd-n">${i + 1}</span>${row(x)}</li>`; return `<section class="card board"><h2>${title}</h2><p class="explain">${note}</p>${list.length ? `<ol>${list.slice(0, 5).map(line).join("")}</ol>${list.length > 5 ? `<details><summary>Show more</summary><ol>${list.slice(5, 25).map((x, i) => line(x, i + 5)).join("")}</ol></details>` : ""}` : `<p class="muted">Nobody qualifies yet.</p>`}</section>`; };
    const rbar = (p, v, sub) => `<span class="bd-w"><b class="bd-p">${esc(p)}</b><small>${sub}</small></span><b>${v}</b>`;
    const bar = (p, v, sub = "") => `<span class="bd-w">${who(p)}${sub ? `<small>${sub}</small>` : ""}</span><b>${v}</b>`;
    const by = (val, ok, low) => S.filter(s => ok(s) && Number.isFinite(val(s))).sort((a, b) => (low ? val(a) - val(b) : val(b) - val(a)) || b.n - a.n);
    const lowest = S.flatMap(s => s.full).sort((a, b) => byBest(a, b) || a.date.localeCompare(b.date)), nine = S.flatMap(s => nines(s.rounds)).sort((a, b) => a.score - b.score || b.par - a.par || a.r.date.localeCompare(b.r.date));
    const runs = S.flatMap(s => cardsOf(s.rounds)).map(r => ({ r, v: run(r, h => h.diff <= 0) })).sort((a, b) => b.v - a.v || b.r.date.localeCompare(a.r.date)), birdDay = S.flatMap(s => cardsOf(s.rounds)).map(r => ({ r, v: r.holes.filter(h => h.diff < 0).length })).sort((a, b) => b.v - a.v || b.r.date.localeCompare(a.r.date));
    const hc = handicapRows().filter(r => r.index != null && r.last >= new Date(Date.now() - 365 * 86400000).toISOString().slice(0, 10));
    const yr = Number(y) || thisYear, A = new Map(summaries(String(yr)).map(s => [s.p, s])), B = new Map(summaries(String(yr - 1)).map(s => [s.p, s]));
    const improved = [...A.values()].filter(s => s.full.length >= 5 && B.get(s.p)?.full.length >= 5).map(s => ({ p: s.p, d: B.get(s.p).avg18 - s.avg18, a: B.get(s.p).avg18, b: s.avg18 })).filter(x => x.d > 0).sort((a, b) => b.d - a.d);
    const rare = S.flatMap(s => s.holes).filter(h => h.diff <= -2 || h.score === 1).sort((a, b) => b.round.date.localeCompare(a.round.date));
    const recs = new Map(); for (const r of S.flatMap(s => s.full)) { const b = recs.get(r.course); if (!b || byBest(r, b) < 0 || (r.score === b.score && r.par === b.par && r.date < b.date)) recs.set(r.course, r); }
    const at = r => `${esc(r.course)}, ${fmtDate(r.date)}`;
    return `<p class="lead">The best of the group since 2017: ${D.rounds.length.toLocaleString()} rounds, the latest on ${fmtDate(latest)}. Tap an underlined name for that golfer's stats, or a line with a course and date to open that round.</p>
    <div class="boards">
      ${board("Lowest rounds", "Best 18-hole scores.", lowest, r => rbar(r.player, r.score, at(r)), r => r)}
      ${board("Best rounds vs par", "Fewest strokes over par for 18, so the par 70 courses don't get a head start.", S.flatMap(s => s.full).sort((a, b) => (a.score - a.par) - (b.score - b.par) || a.score - b.score || a.date.localeCompare(b.date)), r => rbar(r.player, toPar(r.score - r.par), `${r.score} at ${at(r)}`), r => r)}
      ${board("Best average", `Average 18-hole score, ${min} or more full rounds.`, by(s => s.avg18, s => s.full.length >= min, true), s => bar(s.p, fmt(s.avg18), plural(s.full.length, "round")))}
      ${board("Lowest handicaps", "Estimated index right now, for golfers who played in the last year.", hc, r => bar(r.p, fmt(r.index), `best ${r.use} of ${r.of}`))}
      ${board("Most birdies or better", "Total birdies and eagles.", by(s => s.good, s => s.good > 0), s => bar(s.p, s.good, `one every ${Math.round(s.holes.length / s.good)} holes`))}
      ${board("Most improved", `Average 18 in ${yr} compared with ${yr - 1}, 5 or more full rounds each year.`, improved, x => bar(x.p, `${fmt(x.d)} better`, `${fmt(x.a)} to ${fmt(x.b)}`))}
      ${board("Lowest nines", "Best front or back nine in any round.", nine, x => rbar(x.r.player, x.score, `${x.side}, ${at(x.r)}`), x => x.r)}
      ${board("Greens in regulation", "Share of tracked greens hit, 72 or more holes.", by(s => s.gir, s => s.a.girN >= 72), s => bar(s.p, pct(s.a.gir, s.a.girN), `${s.a.gir} of ${s.a.girN}`))}
      ${board("Fairways hit", "Share of tracked fairways hit, 50 or more holes.", by(s => s.fir, s => s.a.firN >= 50), s => bar(s.p, pct(s.a.fir, s.a.firN), `${s.a.fir} of ${s.a.firN}`))}
      ${board("Hot streaks", "Most holes in a row at par or better, in one round.", runs.filter(x => x.v > 1), x => rbar(x.r.player, x.v, at(x.r)), x => x.r)}
      ${board("Birdie days", "Most birdies or better in one round.", birdDay.filter(x => x.v), x => rbar(x.r.player, x.v, at(x.r)), x => x.r)}
      ${board("Fewest blow-ups", `Doubles or worse per 18 holes, ${min} or more full rounds.`, by(s => s.doubles, s => s.full.length >= min, true), s => bar(s.p, fmt(s.doubles), plural(s.full.length, "round")))}
      ${board("Most rounds", "Who plays the most.", by(s => s.n, () => true), s => bar(s.p, s.n, plural(s.holes.length, "hole")))}
    </div>
    ${section("lead-rare", "Eagles and aces", rare.length ? `${plural(rare.length, "time")}` : "None yet", rare.length ? table([" ", "Golfer", "Result", "Course", ["Hole"], ["Par"], ["~Yds"], "Date"], rare.map(h => `<tr class="clickable" data-round="${h.round.id}" data-hole="${h.hole}"><td class="ph">${holePh(h.round.course, h.hole, "mini")}</td><td>${esc(h.round.player)}</td><td><span class="pill r-eagle">${h.score === 1 ? "ace" : h.diff <= -3 ? "albatross" : "eagle"}</span></td><td>${esc(h.round.course)}${xs(h.yards ? `${h.yards} yds` : "")}</td><td class="n">${h.hole}</td><td class="n">${h.par}</td><td class="n xs-no">${h.yards || ""}</td>${day(h.round.date)}</tr>`).join("")) : "", true)}
    ${section("lead-courses", "Course records", plural(recs.size, "course"), `<p class="explain">The lowest full 18 at each course. Tap a row for the scorecard.</p>${table(["Course", "Golfer", ["Score"], ["Par"], "Date"], [...recs.values()].sort((a, b) => a.course.localeCompare(b.course)).map(r => roundRow(r, `<td class="one">${esc(r.course)}</td><td>${esc(r.player)}</td><td class="n"><b>${r.score}</b></td><td class="n">${r.par}</td>${day(r.date)}`)).join(""))}`)}
    ${section("lead-100", "The 100 lowest rounds", lowest.length ? `${lowest[0].score} to ${lowest[Math.min(99, lowest.length - 1)].score}` : "", table([["Score"], ["Par"], "Golfer", "Date", "Course", "~Tees", "How"], lowest.slice(0, 100).map(r => `<tr class="clickable" data-round="${rid(r)}" ${tipAttr(scorecard(r))}><td class="n"><b>${r.score}</b></td><td class="n">${r.par}</td><td>${esc(r.player)}</td>${day(r.date)}<td>${esc(r.course)}${xs(esc(r.tees))}</td><td class="xs-no">${esc(r.tees)}</td><td>${esc(summaryText(r))}</td></tr>`).join("")))}
    ${section("lead-pb", "Everyone's personal best", plural(S.filter(s => s.best).length, "golfer"), table(["Golfer", ["Best 18"], "Course", "Date"], S.filter(s => s.best).sort((a, b) => byBest(a.best, b.best)).map(s => roundRow(s.best, `<td>${esc(s.p)}</td><td class="n"><b>${s.best.score}</b></td><td>${esc(s.best.course)}</td>${day(s.best.date)}`)).join("")))}`;
  }
  return { meView, leadersView };
}
