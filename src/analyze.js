import { isInventoryUsable } from "./dashboard.js";

const RESTRICTED_RATE_PATTERN = /\b(junior|military|veteran|senior|resident)\b/i;
const PUBLIC_MEMBER_FOR_DAY_PATTERN = /\bmember for (?:a|the) day\b/i;

export function isPublicRate(rateName) {
  const name = String(rateName || "Standard");
  return !RESTRICTED_RATE_PATTERN.test(name)
    && (!/\b(member|members|guest of|member guest)\b/i.test(name) || PUBLIC_MEMBER_FOR_DAY_PATTERN.test(name));
}

// Making a formatter is slow and these run once per tee time, so each one is made once and reused.
const formatters = new Map();
function formatter(timeZone, options) {
  const key = `${timeZone}|${Object.keys(options)}`;
  if (!formatters.has(key)) formatters.set(key, new Intl.DateTimeFormat("en-US", { timeZone, ...options }));
  return formatters.get(key);
}

export function todayIso(timeZone = "America/New_York") {
  const parts = Object.fromEntries(
    formatter(timeZone, { year: "numeric", month: "2-digit", day: "2-digit" })
      .formatToParts(new Date())
      .map(part => [part.type, part.value]),
  );
  return `${parts.year}-${parts.month}-${parts.day}`;
}

export function nowMinutes(timeZone = "America/New_York") {
  const parts = Object.fromEntries(
    formatter(timeZone, { hour: "2-digit", minute: "2-digit", hourCycle: "h23" })
      .formatToParts(new Date())
      .map(part => [part.type, part.value]),
  );
  return Number(parts.hour) * 60 + Number(parts.minute);
}

export function parseTimeMinutes(time) {
  const match = String(time).match(/^(\d{1,2}):(\d{2})\s*(AM|PM)$/i);
  if (!match) return Number.POSITIVE_INFINITY;
  const hour = Number(match[1]) % 12 + (match[3].toUpperCase() === "PM" ? 12 : 0);
  return hour * 60 + Number(match[2]);
}

export function isUpcoming(teeTime, timeZone = "America/New_York") {
  const today = todayIso(timeZone);
  if (teeTime.date > today) return true;
  return teeTime.date === today && parseTimeMinutes(teeTime.time) >= nowMinutes(timeZone);
}

export function normalizeTeeTime(raw) {
  const standardAllInPrice = Number(raw.standardAllInPrice ?? raw.allInPrice);
  const golfPassAllInPrice = raw.golfPassAllInPrice == null ? null : Number(raw.golfPassAllInPrice);
  const golfPassEligible = Boolean(raw.golfPassEligible || golfPassAllInPrice != null);
  return {
    id: String(raw.id),
    source: String(raw.source || "Unknown"),
    course: String(raw.course),
    date: String(raw.date),
    time: String(raw.time),
    availablePlayers: Number(raw.availablePlayers),
    availablePartySizes: Array.isArray(raw.availablePartySizes) ? raw.availablePartySizes.map(Number) : null,
    dailyAvailableCount: raw.dailyAvailableCount == null ? null : Number(raw.dailyAvailableCount),
    holes: Number(raw.holes || 18),
    allInPrice: golfPassAllInPrice ?? standardAllInPrice,
    standardAllInPrice,
    golfPassAllInPrice,
    golfPassEligible,
    feesWaived: Boolean(raw.feesWaived),
    priceIsExact: raw.priceIsExact !== false,
    stale: raw.stale === true,
    verifiedAt: raw.verifiedAt || null,
    cacheExpiresAt: raw.cacheExpiresAt || null,
    hotDeal: Boolean(raw.hotDeal || raw.providerHotDeal || golfPassEligible),
    providerHotDeal: Boolean(raw.providerHotDeal ?? raw.hotDeal),
    deal: raw.deal || null,
    rateName: String(raw.rateName || "Standard"),
    distanceMiles: Number(raw.distanceMiles),
    url: String(raw.url || ""),
  };
}

export function isSycamoreNineHoleException(teeTime) {
  return String(teeTime.course).trim().toLowerCase() === "sycamore creek golf course" && Number(teeTime.holes) === 9;
}

export function isAllowedHoleCount(teeTime) {
  return Number(teeTime.holes) === 18;
}

export function isEligible(teeTime, config) {
  return teeTime.availablePlayers >= config.minimumPlayers
    && isInventoryUsable(teeTime, { allowCached: config.allowCachedInventory === true })
    && teeTime.distanceMiles <= config.maximumDistanceMiles
    && teeTime.allInPrice > 0
    && teeTime.priceIsExact
    && (isPublicRate(teeTime.rateName) || (teeTime.golfPassEligible && /\bgolfpass\b/i.test(teeTime.rateName)
      && !RESTRICTED_RATE_PATTERN.test(teeTime.rateName)));
}
