import { isPublicRate } from "../analyze.js";

const endpoint = "https://phx-api-be-east-1b.kenna.io/v2/tee-times";

function ratePrice(rate) {
  const cents = rate.promotion?.greenFeeCart ?? rate.greenFeeCart;
  return Number(cents) / 100 + (rate.showTransactionFees ? Number(rate.transactionFees) || 0 : 0);
}

function localDateTime(iso) {
  const dateFormatter = new Intl.DateTimeFormat("en-US", { timeZone: "America/New_York", year: "numeric", month: "2-digit", day: "2-digit" });
  const timeFormatter = new Intl.DateTimeFormat("en-US", { timeZone: "America/New_York", hour: "numeric", minute: "2-digit" });
  const parts = Object.fromEntries(dateFormatter.formatToParts(new Date(iso)).map(part => [part.type, part.value]));
  return { date: `${parts.year}-${parts.month}-${parts.day}`, time: timeFormatter.format(new Date(iso)) };
}

export function extractTeeItUpInventory(payload, defaults = {}) {
  // One booking page can cover several courses (Lake Chesdin and Birkdale); keep only the one asked for.
  const teetimes = (payload?.length > 1 && defaults.facilityId
    ? payload.find(item => item.teetimes?.some(teetime => teetime.rates?.some(rate => String(rate.golfFacilityId ?? rate.golfnow?.GolfFacilityId) === String(defaults.facilityId))))
    : payload?.[0])?.teetimes || [];
  const stableCourse = String(defaults.course).toLowerCase().replace(/[^a-z0-9]+/g, "-");
  return teetimes.flatMap(teetime => {
    const eighteenHoleRates = (teetime.rates || []).filter(rate => rate.holes === 18 && isPublicRate(rate.name));
    if (!eighteenHoleRates.length) return [];
    const { date, time } = localDateTime(teetime.teetime);
    if (defaults.date && date !== defaults.date) return [];
    const stableTime = time.toLowerCase().replace(/[^a-z0-9]+/g, "-");
    return eighteenHoleRates.toSorted((left, right) => ratePrice(left) - ratePrice(right)).flatMap(rate => {
      const price = ratePrice(rate);
      const capacity = Math.max(0, Math.min(4, Number(teetime.maxPlayers) || 0));
      const availablePartySizes = (Array.isArray(rate.allowedPlayers) ? rate.allowedPlayers.map(Number)
        : Array.from({ length: capacity }, (_, index) => index + 1))
        .filter(players => Number.isInteger(players) && players >= 1 && players <= capacity);
      if (!(price > 0) || !availablePartySizes.length) return [];
      return [{
        id: `teeitup-${stableCourse}-${date}-${stableTime}-${rate._id}`,
        source: "GolfNow/TeeItUp",
        course: defaults.course,
        date,
        time,
        availablePlayers: Math.max(...availablePartySizes),
        availablePartySizes,
        holes: 18,
        allInPrice: Math.round(price * 100) / 100,
        priceIsExact: true,
        hotDeal: rate.showAsHotDeal === true,
        rateName: String(rate.name || "Standard"),
        distanceMiles: defaults.distanceMiles,
        url: defaults.url,
      }];
    });
  });
}

function requestTarget(date, alias, facilityId) {
  const target = new URL(endpoint);
  target.searchParams.set("date", date);
  if (facilityId) target.searchParams.set("facilityIds", facilityId);
  target.searchParams.set("returnPromotedRates", "true");
  const proxyUrl = process.env.TEEITUP_PROXY_URL;
  if (!proxyUrl) return { url: target, headers: { Accept: "application/json", "x-be-alias": alias } };
  const proxy = new URL(proxyUrl);
  proxy.searchParams.set("target", target);
  proxy.searchParams.set("alias", alias);
  const proxyToken = process.env.TEEITUP_PROXY_TOKEN;
  return { url: proxy, headers: { Accept: "application/json", ...(proxyToken ? { Authorization: `Bearer ${proxyToken}` } : {}) } };
}

async function fetchWithRetry(fetchImpl, requestUrl, options, attempts = 3) {
  for (let attempt = 0; attempt < attempts; attempt++) {
    const response = await fetchImpl(requestUrl, options);
    if (response.status !== 429 || attempt === attempts - 1) return response;
    const retryAfterSeconds = Number(response.headers.get("retry-after"));
    // Cap the wait regardless of what the provider asks for, so one blocked course can't stall the whole collection run.
    const delay = Number.isFinite(retryAfterSeconds) && retryAfterSeconds > 0
      ? Math.min(retryAfterSeconds * 1000, 4000)
      : 400 * 2 ** attempt + Math.random() * 400;
    await new Promise(resolve => setTimeout(resolve, delay));
  }
  throw new Error("Unreachable");
}

// Every course shares one TeeItUp server, so keep to a few requests at a time however many courses there are.
const LANES = 6, PAUSE = 150;
const lanes = Array.from({ length: LANES }, () => Promise.resolve());
let nextLane = 0;
function inLane(work) {
  const lane = nextLane; nextLane = (nextLane + 1) % LANES;
  const result = lanes[lane].then(work);
  lanes[lane] = result.catch(() => {}).then(() => new Promise(resolve => setTimeout(resolve, PAUSE)));
  return result;
}

export async function collectTeeItUpDay({ url, date, course, distanceMiles, fetchImpl = fetch }) {
  const alias = new URL(url).hostname.split(".")[0], facilityId = new URL(url).searchParams.get("course");
  const { url: requestUrl, headers } = requestTarget(date, alias, facilityId);
  // The shared TeeItUp API rate-limits bursts from a single IP (e.g. CI runners collecting many courses at once).
  const response = await inLane(() => fetchWithRetry(fetchImpl, requestUrl, { headers, signal: AbortSignal.timeout(20_000) }));
  if (!response.ok) throw new Error(`TeeItUp returned HTTP ${response.status} for ${alias}.`);
  return extractTeeItUpInventory(await response.json(), {
    course, date, distanceMiles, facilityId,
    url: `${url}${url.includes("?") ? "&" : "?"}date=${date}`,
  });
}
