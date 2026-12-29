import { readFile, writeFile } from "node:fs/promises";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { collectChronogolfDay } from "./collectors/chronogolf.js";
import { collectClubCaddieDay } from "./collectors/clubcaddie.js";
import { collectForeUpDay } from "./collectors/foreup.js";
import { collectGolfNowDay } from "./collectors/golfnow.js";
import { collectPlay18Day } from "./collectors/play18.js";
import { collectTeeItUpDay } from "./collectors/teeitup.js";
import { collectTeeSnapDay } from "./collectors/teesnap.js";
import { config, sourceRegistry } from "./config.js";

const root = resolve(fileURLToPath(new URL("..", import.meta.url)));
const argument = name => process.argv.find(value => value.startsWith(`--${name}=`))?.split("=").slice(1).join("=");

function datesFrom(start, count) {
  const first = new Date(`${start}T12:00:00Z`);
  if (Number.isNaN(first.valueOf())) throw new Error(`Invalid start date: ${start}`);
  return Array.from({ length: count }, (_, offset) => {
    const date = new Date(first);
    date.setUTCDate(date.getUTCDate() + offset);
    return date.toISOString().slice(0, 10);
  });
}

async function collectSource(source, date, fetchImpl) {
  if (source.collector === "chronogolf") {
    return collectChronogolfDay({
      courseUuid: source.providerCourseUuid,
      affiliationTypeId: source.providerAffiliationTypeId,
      date,
      course: source.course,
      distanceMiles: source.distanceMiles,
      url: source.url,
      fetchImpl,
    });
  }
  if (source.collector === "golfnow") {
    return collectGolfNowDay({
      facilityId: source.providerCourseId,
      date,
      course: source.course,
      distanceMiles: source.distanceMiles,
      latitude: source.latitude,
      longitude: source.longitude,
      fetchImpl,
    });
  }
  if (source.collector === "play18") {
    return collectPlay18Day({
      url: source.url,
      date,
      course: source.course,
      distanceMiles: source.distanceMiles,
      fetchImpl,
    });
  }
  if (source.collector === "teesnap") {
    return collectTeeSnapDay({
      baseUrl: source.url,
      courseId: source.providerCourseId,
      date,
      course: source.course,
      distanceMiles: source.distanceMiles,
      fetchImpl,
    });
  }
  if (source.collector === "teeitup") {
    return collectTeeItUpDay({
      url: source.url,
      date,
      course: source.course,
      distanceMiles: source.distanceMiles,
      fetchImpl,
    });
  }
  if (source.collector === "foreup") {
    return collectForeUpDay({
      url: source.url,
      date,
      course: source.course,
      distanceMiles: source.distanceMiles,
      fetchImpl,
    });
  }
  if (source.collector === "clubcaddie") {
    return collectClubCaddieDay({
      url: source.url,
      date,
      course: source.course,
      distanceMiles: source.distanceMiles,
      fetchImpl,
    });
  }
  return [];
}

export async function collectLiveInventory({ registry = sourceRegistry, dates, fetchImpl = fetch } = {}) {
  const sources = (registry.interactiveOnly || []).filter(source => source.collector && source.showInventory !== false);
  const checkedAt = new Date().toISOString();
  const results = await Promise.all(sources.map(async source => {
    const sourceDates = dates.slice(0, source.collectionDays || config.detailedDays);
    const teeTimes = [];
    try {
      for (const date of sourceDates) teeTimes.push(...await collectSource(source, date, fetchImpl));
      return {
        course: source.course,
        checkedAt,
        requestedFrom: sourceDates[0] || null,
        requestedThrough: sourceDates.at(-1) || null,
        latestAvailableDate: teeTimes.map(teeTime => teeTime.date).sort().at(-1) || null,
        teeTimeCount: teeTimes.length,
        teeTimes,
      };
    } catch (error) {
      return {
        course: source.course,
        checkedAt,
        requestedFrom: sourceDates[0] || null,
        requestedThrough: sourceDates.at(-1) || null,
        error: error.message,
        teeTimes: [],
      };
    }
  }));
  const successful = results.filter(result => !result.error);
  return {
    checkedAt,
    collection: "complete starts from configured live collectors",
    sources: successful.map(result => result.course),
    sourceChecks: results.map(({ teeTimes, ...check }) => check),
    teeTimes: successful.flatMap(result => result.teeTimes),
  };
}

function replaceCoursesInPlace(existingItems, replacementItems, replacedCourses, courseOf) {
  const replacements = new Map();
  for (const item of replacementItems) {
    const course = courseOf(item);
    if (!replacements.has(course)) replacements.set(course, []);
    replacements.get(course).push(item);
  }
  const inserted = new Set();
  const result = [];
  for (const item of existingItems) {
    const course = courseOf(item);
    if (!replacedCourses.has(course)) {
      result.push(item);
    } else if (!inserted.has(course)) {
      result.push(...(replacements.get(course) || []));
      inserted.add(course);
    }
  }
  for (const [course, items] of replacements) {
    if (!inserted.has(course)) result.push(...items);
  }
  return result;
}

// Remembers when a tee time got cheaper: if the same start (course, date, time, source, rate) was listed
// at a higher price in the previous feed, keep that price as previousPrice. A drop stays visible for
// 48 hours unless the price changes again; a price that rises back clears it.
const priceKey = teeTime => JSON.stringify([teeTime.course, teeTime.date, teeTime.time, teeTime.source, teeTime.rateName]);
export function trackPriceDrops(baseTeeTimes, collectedTeeTimes, checkedAt) {
  const previous = new Map();
  for (const teeTime of baseTeeTimes) {
    const key = priceKey(teeTime);
    if (!previous.has(key) || teeTime.allInPrice < previous.get(key).allInPrice) previous.set(key, teeTime);
  }
  const checked = Date.parse(checkedAt);
  return collectedTeeTimes.map(teeTime => {
    const { previousPrice, priceDroppedAt, ...current } = teeTime;
    const before = previous.get(priceKey(teeTime));
    if (!before || !(before.allInPrice > 0)) return current;
    if (before.allInPrice - current.allInPrice >= 1) return { ...current, previousPrice: before.allInPrice, priceDroppedAt: checkedAt };
    const recent = Date.parse(before.priceDroppedAt);
    if (before.allInPrice === current.allInPrice && before.previousPrice > current.allInPrice && checked - recent < 48 * 60 * 60_000) {
      return { ...current, previousPrice: before.previousPrice, priceDroppedAt: before.priceDroppedAt };
    }
    return current;
  });
}

export function mergeCollectedInventory(baseFeed, collected, { partial = false } = {}) {
  // Days that have passed are dropped, otherwise a course that stops updating leaves its old times in the feed for good.
  const today = new Date(collected.checkedAt || Date.now()).toLocaleDateString("en-CA", { timeZone: "America/New_York" });
  const baseTeeTimes = (Array.isArray(baseFeed) ? baseFeed : baseFeed.teeTimes || []).filter(teeTime => !(teeTime.date < today));
  const replacedCourses = new Set(collected.sources);
  const checkedCourses = new Set((collected.sourceChecks || []).map(check => check.course));
  const previousChecks = new Map((baseFeed.sourceChecks || []).map(check => [check.course, check]));
  const cacheHours = new Map(sourceRegistry.interactiveOnly.filter(source => source.cacheMaxAgeHours).map(source => [source.course, Math.min(24, source.cacheMaxAgeHours)]));
  const stamp = (teeTime, verifiedAt) => ({
    ...teeTime,
    ...(verifiedAt ? { verifiedAt } : {}),
    ...(cacheHours.has(teeTime.course) && Number.isFinite(Date.parse(verifiedAt))
      ? { cacheExpiresAt: new Date(Date.parse(verifiedAt) + cacheHours.get(teeTime.course) * 60 * 60_000).toISOString() } : {}),
  });
  const checks = (collected.sourceChecks || []).map(check => {
    const previous = previousChecks.get(check.course);
    const lastSuccessfulAt = check.error ? previous?.lastSuccessfulAt || (!previous?.error ? previous?.checkedAt : undefined) : check.checkedAt;
    return { ...check, ...(lastSuccessfulAt ? { lastSuccessfulAt } : {}) };
  });
  const existingTeeTimes = baseTeeTimes.map(teeTime => {
    if (partial && !checkedCourses.has(teeTime.course)) return teeTime;
    const previous = previousChecks.get(teeTime.course);
    const verifiedAt = teeTime.verifiedAt || previous?.lastSuccessfulAt || (!previous?.error ? previous?.checkedAt : undefined);
    return stamp({ ...teeTime, stale: true }, verifiedAt);
  });
  const collectedTeeTimes = trackPriceDrops(baseTeeTimes, collected.teeTimes, collected.checkedAt).map(teeTime => stamp(teeTime, collected.checkedAt));
  return {
    checkedAt: collected.checkedAt,
    collection: "saved coverage with complete starts from configured live collectors",
    completeSources: partial ? [...(baseFeed.completeSources || []).filter(course => !checkedCourses.has(course)), ...collected.sources] : collected.sources,
    sourceChecks: partial ? replaceCoursesInPlace(baseFeed.sourceChecks || [], checks, checkedCourses, check => check.course) : checks,
    teeTimes: replaceCoursesInPlace(existingTeeTimes, collectedTeeTimes, replacedCourses, teeTime => teeTime.course),
  };
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const today = new Date().toISOString().slice(0, 10);
  const requestedDays = Number(argument("days") || config.detailedDays);
  const sourceDays = (sourceRegistry.interactiveOnly || []).map(source => Number(source.collectionDays || 0));
  const dates = datesFrom(argument("start") || today, Math.max(requestedDays, ...sourceDays));
  const course = argument("course");
  // --collectors=golfnow collects only those booking systems; --skip-collectors=golfnow (or SKIP_COLLECTORS)
  // leaves them out. Either way the run is a partial update: other courses' rows and checks are kept as they are.
  // GolfNow refuses GitHub's servers, so GitHub skips it and a home PC collects GolfNow instead.
  const only = (argument("collectors") || "").split(",").filter(Boolean);
  const skip = (argument("skip-collectors") || process.env.SKIP_COLLECTORS || "").split(",").filter(Boolean);
  let registry = course ? { interactiveOnly: sourceRegistry.interactiveOnly.filter(source => source.course === course && source.collector && source.showInventory !== false) } : sourceRegistry;
  if (course && !registry.interactiveOnly.length) throw new Error(`No live collector configured for ${course}`);
  if (only.length || skip.length) registry = { ...registry, interactiveOnly: registry.interactiveOnly.filter(source => (!only.length || only.includes(source.collector)) && !skip.includes(source.collector)) };
  let result = await collectLiveInventory({ dates, registry });
  const base = argument("base");
  if (base) result = mergeCollectedInventory(JSON.parse(await readFile(resolve(root, base), "utf8")), result, { partial: Boolean(course || only.length || skip.length) });
  const output = argument("output");
  if (output) {
    const outputPath = resolve(root, output);
    await writeFile(outputPath, `${JSON.stringify(result, null, 2)}\n`);
    const sourceCount = (result.completeSources || result.sources).length;
    console.log(`Wrote ${result.teeTimes.length} tee times with ${sourceCount} complete source(s) to ${outputPath}.`);
  } else {
    process.stdout.write(`${JSON.stringify(result, null, 2)}\n`);
  }
}