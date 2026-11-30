var __defProp = Object.defineProperty;
var __name = (target, value) => __defProp(target, "name", { value, configurable: true });

// ../src/dashboard.js
var LOCAL_COURSES = /* @__PURE__ */ new Set([
  "Birkdale Golf Club",
  "Brickshire Golf Club",
  "Colonial Heritage Golf Club",
  "Dogwood Trace Golf Course",
  "Gold Course at The Golden Horseshoe",
  "Green Course at The Golden Horseshoe",
  "Hanover Golf Club",
  "The Golf Club at The Highlands",
  "The Hollows Golf Club",
  "Hunting Hawk Golf Club",
  "Independence Championship Course",
  "Lake Chesdin Golf Club",
  "Magnolia Green Golf Club",
  "Mattaponi Springs Golf Club",
  "Meadowbrook Country Club",
  "Mill Quarter Plantation Golf Club",
  "Pendleton Golf Club",
  "Providence Golf Club",
  "Queenfield Golf Club",
  "Royal New Kent Golf Club",
  "Spring Creek Golf Club",
  "Stonehouse Golf Club",
  "Sycamore Creek Golf Course",
  "The Club at Viniterra"
]);
var NORMAL_RATE_NAMES = /^(?:18 holes|standard(?: with cart)?|public 18 holes|championship adult 18 holes(?: \d{4})?(?: \d-\d)?)$/i;
function priceOptionLabels(teeTime) {
  const labels = [];
  if (teeTime.golfPassEligible) labels.push("GolfPass");
  if (teeTime.providerHotDeal) labels.push(teeTime.source === "GolfNow" ? "GolfNow Hot Deal" : "Hot Deal");
  if (teeTime.feesWaived) labels.push("Fees waived");
  const rateName = String(teeTime.rateName || "").trim();
  if (rateName && !NORMAL_RATE_NAMES.test(rateName) && !/^hot deal$/i.test(rateName)) labels.push(rateName);
  return [...new Set(labels)];
}
__name(priceOptionLabels, "priceOptionLabels");
function shortCourseName(name) {
  if (name === "Gold Course at The Golden Horseshoe") return "Golden Horseshoe Gold";
  if (name === "Green Course at The Golden Horseshoe") return "Golden Horseshoe Green";
  const shortened = String(name).replace(/^(?:The\s+)?(?:Golf\s+)?Club at\s+(?:The\s+)?/i, "").replace(/^The\s+/i, "").replace(/\s+(?:Golf\s+(?:Club|Course)|(?:Golf\s*&\s*)?Country Club)\b/gi, "").trim();
  if (shortened === "Mill Quarter Plantation") return "Mill Quarter";
  if (shortened === "Independence Championship Course") return "Independence";
  return shortened;
}
__name(shortCourseName, "shortCourseName");

// ../src/analyze.js
var RESTRICTED_RATE_PATTERN = /\b(junior|military|veteran|senior|resident)\b/i;
var PUBLIC_MEMBER_FOR_DAY_PATTERN = /\bmember for (?:a|the) day\b/i;
function isPublicRate(rateName) {
  const name = String(rateName || "Standard");
  return !RESTRICTED_RATE_PATTERN.test(name) && (!/\b(member|members|guest of|member guest)\b/i.test(name) || PUBLIC_MEMBER_FOR_DAY_PATTERN.test(name));
}
__name(isPublicRate, "isPublicRate");
function parseTimeMinutes(time) {
  const match = String(time).match(/^(\d{1,2}):(\d{2})\s*(AM|PM)$/i);
  if (!match) return Number.POSITIVE_INFINITY;
  const hour = Number(match[1]) % 12 + (match[3].toUpperCase() === "PM" ? 12 : 0);
  return hour * 60 + Number(match[2]);
}
__name(parseTimeMinutes, "parseTimeMinutes");

// ../src/personal-alerts.js
var alertCourseGroups = [
  { value: "group:all", label: "All courses" },
  { value: "group:local", label: "Local courses" },
  { value: "group:regional", label: "Regional courses" }
];
var defaultAlertPriceOption = "";
var alertOnOptions = [
  { value: "standout", label: "Standout deals only (25%+ off)" },
  { value: "deals", label: "Any deal (15%+ off)" },
  { value: "all", label: "Every matching tee time" }
];
var standoutDeal = { minimumPercent: 25, minimumSavings: 10 };
var legacyAlertOn = /* @__PURE__ */ __name((rule) => rule.alertOn ?? (rule.priceDropOnly ? "standout" : "all"), "legacyAlertOn");
var easternFormatter = new Intl.DateTimeFormat("en-US", { timeZone: "America/New_York", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hourCycle: "h23" });
var defaultAlerts = [
  { id: "magnolia-saturday", alertOn: "all", name: "Magnolia Saturday", course: "Magnolia Green Golf Club", days: [6], from: "00:00", until: "10:00", minPrice: 0, maxPrice: null, players: 0, priceOption: defaultAlertPriceOption, enabled: true, startDate: "", endDate: "" },
  { id: "spring-creek-price", alertOn: "all", name: "Spring Creek under $120", course: "Spring Creek Golf Club", days: [0, 1, 2, 3, 4, 5, 6], from: "00:00", until: "23:59", minPrice: 0, maxPrice: 119.99, players: 0, priceOption: defaultAlertPriceOption, enabled: true, startDate: "", endDate: "" }
];
function validateAlerts(rules, courseNames2) {
  if (!Array.isArray(rules) || rules.length > 20) throw new Error("Choose up to 20 alerts.");
  const ids = /* @__PURE__ */ new Set();
  return rules.map((rule) => {
    if (!rule || typeof rule !== "object" || !/^[a-zA-Z0-9-]{1,64}$/.test(rule.id) || ids.has(rule.id)) throw new Error("Invalid alert identifier.");
    ids.add(rule.id);
    const name = rule.name ?? "";
    if (typeof name !== "string" || name.trim().length > 64) throw new Error("Enter an alert name up to 64 characters.");
    if (!courseNames2.includes(rule.course) && !alertCourseGroups.some((group) => group.value === rule.course)) throw new Error("Choose a supported course or course group.");
    if (!Array.isArray(rule.days) || !rule.days.length || rule.days.some((day) => !Number.isInteger(day) || day < 0 || day > 6)) throw new Error("Choose at least one day.");
    if (![rule.from, rule.until].every((value) => typeof value === "string" && /^([01]\d|2[0-3]):[0-5]\d$/.test(value)) || rule.from > rule.until) throw new Error("Enter an ordered time range.");
    if (!Number.isFinite(rule.minPrice) || rule.minPrice < 0 || rule.minPrice > 2e3 || rule.maxPrice !== null && (!Number.isFinite(rule.maxPrice) || rule.maxPrice < rule.minPrice || rule.maxPrice > 2e3)) throw new Error("Enter a price range from $0 to $2,000, or leave the maximum blank.");
    if (!Number.isInteger(rule.players) || rule.players < 0 || rule.players > 4) throw new Error("Choose any party size or 1 to 4 golfers.");
    for (const value of [rule.startDate, rule.endDate]) {
      if (value !== "" && (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value) || !Number.isFinite(Date.parse(value)) || new Date(value).toISOString().slice(0, 10) !== value)) throw new Error("Enter a valid date.");
    }
    if (rule.startDate && rule.endDate && rule.startDate > rule.endDate) throw new Error("The last date must follow the first date.");
    const priceOption = rule.priceOption ?? defaultAlertPriceOption;
    if (typeof rule.enabled !== "boolean" || typeof priceOption !== "string" || priceOption.length > 120) throw new Error("Invalid alert options.");
    const alertOn = legacyAlertOn(rule);
    if (!alertOnOptions.some((option) => option.value === alertOn)) throw new Error("Choose what to be alerted about.");
    return { id: rule.id, alertOn, name: name.trim(), course: rule.course, days: [...new Set(rule.days)].sort(), from: rule.from, until: rule.until, minPrice: rule.minPrice, maxPrice: rule.maxPrice, players: rule.players, priceOption, enabled: rule.enabled, startDate: rule.startDate, endDate: rule.endDate };
  });
}
__name(validateAlerts, "validateAlerts");
function matchesAlert(teeTime, rule, now = /* @__PURE__ */ new Date()) {
  const courseMatches = teeTime.course === rule.course || rule.course === "group:all" || rule.course === "group:local" && LOCAL_COURSES.has(teeTime.course) || rule.course === "group:regional" && !LOCAL_COURSES.has(teeTime.course);
  if (!rule.enabled || !courseMatches || teeTime.stale || teeTime.priceIsExact !== true || teeTime.holes !== 18 || !isPublicRate(teeTime.rateName)) return false;
  if (!Number.isFinite(teeTime.allInPrice) || teeTime.allInPrice <= 0 || teeTime.allInPrice < rule.minPrice || rule.maxPrice !== null && teeTime.allInPrice > rule.maxPrice) return false;
  const alertOn = legacyAlertOn(rule);
  if (alertOn !== "all" && !teeTime.deal) return false;
  if (alertOn === "standout" && !(teeTime.deal.percent >= standoutDeal.minimumPercent && teeTime.deal.savings >= standoutDeal.minimumSavings)) return false;
  const priceOption = rule.priceOption ?? defaultAlertPriceOption;
  if (priceOption && (priceOption === "__discounts" ? priceOptionLabels(teeTime).length === 0 : !priceOptionLabels(teeTime).includes(priceOption))) return false;
  const minutes = parseTimeMinutes(teeTime.time);
  const toMinutes = /* @__PURE__ */ __name((value) => Number(value.slice(0, 2)) * 60 + Number(value.slice(3)), "toMinutes");
  if (!Number.isFinite(minutes) || minutes < toMinutes(rule.from) || minutes > toMinutes(rule.until)) return false;
  const date = /* @__PURE__ */ new Date(`${teeTime.date}T12:00:00Z`);
  if (!Number.isFinite(date.getTime()) || !rule.days.includes(date.getUTCDay())) return false;
  if (rule.startDate && teeTime.date < rule.startDate || rule.endDate && teeTime.date > rule.endDate) return false;
  const parts = Object.fromEntries(easternFormatter.formatToParts(now).map((part) => [part.type, part.value]));
  const today = `${parts.year}-${parts.month}-${parts.day}`;
  if (teeTime.date < today || teeTime.date === today && minutes <= Number(parts.hour) * 60 + Number(parts.minute)) return false;
  const sizes = Array.isArray(teeTime.availablePartySizes) ? teeTime.availablePartySizes.filter((size) => Number.isInteger(size) && size >= 1 && size <= 4 && size <= teeTime.availablePlayers) : [1, 2, 3, 4].filter((size) => size <= teeTime.availablePlayers);
  return rule.players === 0 ? sizes.length > 0 : sizes.includes(rule.players);
}
__name(matchesAlert, "matchesAlert");
function alertSummary(rule) {
  const days = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
  const price = rule.maxPrice === null ? rule.minPrice ? `$${rule.minPrice.toFixed(2)}+` : "Any price" : `$${rule.minPrice.toFixed(2)}-$${rule.maxPrice.toFixed(2)}`;
  const course = alertCourseGroups.find((group) => group.value === rule.course)?.label || rule.course;
  const priceOption = rule.priceOption ?? defaultAlertPriceOption;
  const option = priceOption === "__discounts" ? "All deals & offers" : priceOption;
  const alertOn = alertOnOptions.find((item) => item.value === legacyAlertOn(rule))?.label || "";
  return `${rule.enabled ? "Active" : "Paused"}: ${rule.name ? `${rule.name}; ` : ""}${alertOn}; ${course}; ${rule.days.length === 7 ? "Every day" : rule.days.map((day) => days[day]).join(", ")}; ${rule.from}-${rule.until} Eastern; ${price} per golfer; ${rule.players || "Any available"} golfer${rule.players === 1 ? "" : "s"}; 18 holes${option ? `; ${option}` : ""}${rule.startDate ? `; from ${rule.startDate}` : ""}${rule.endDate ? `; through ${rule.endDate}` : ""}`;
}
__name(alertSummary, "alertSummary");

// node_modules/uint8array-extras/index.js
var objectToString = Object.prototype.toString;
var uint8ArrayStringified = "[object Uint8Array]";
function isType(value, typeConstructor, typeStringified) {
  if (!value) {
    return false;
  }
  if (value.constructor === typeConstructor) {
    return true;
  }
  return objectToString.call(value) === typeStringified;
}
__name(isType, "isType");
function isUint8Array(value) {
  return isType(value, Uint8Array, uint8ArrayStringified);
}
__name(isUint8Array, "isUint8Array");
function assertUint8Array(value) {
  if (!isUint8Array(value)) {
    throw new TypeError(`Expected \`Uint8Array\`, got \`${typeof value}\``);
  }
}
__name(assertUint8Array, "assertUint8Array");
function toUint8Array(value) {
  if (value instanceof ArrayBuffer) {
    return new Uint8Array(value);
  }
  if (ArrayBuffer.isView(value)) {
    return new Uint8Array(value.buffer, value.byteOffset, value.byteLength);
  }
  throw new TypeError(`Unsupported value, got \`${typeof value}\`.`);
}
__name(toUint8Array, "toUint8Array");
function concatUint8Arrays(arrays, totalLength) {
  if (arrays.length === 0) {
    return new Uint8Array(0);
  }
  totalLength ??= arrays.reduce((accumulator, currentValue) => accumulator + currentValue.length, 0);
  const returnValue = new Uint8Array(totalLength);
  let offset = 0;
  for (const array of arrays) {
    assertUint8Array(array);
    returnValue.set(array, offset);
    offset += array.length;
  }
  return returnValue;
}
__name(concatUint8Arrays, "concatUint8Arrays");
var cachedDecoders = {
  utf8: new globalThis.TextDecoder("utf8")
};
function assertString(value) {
  if (typeof value !== "string") {
    throw new TypeError(`Expected \`string\`, got \`${typeof value}\``);
  }
}
__name(assertString, "assertString");
var cachedEncoder = new globalThis.TextEncoder();
function stringToUint8Array(string) {
  assertString(string);
  return cachedEncoder.encode(string);
}
__name(stringToUint8Array, "stringToUint8Array");
function base64ToBase64Url(base64) {
  return base64.replaceAll("+", "-").replaceAll("/", "_").replace(/=+$/, "");
}
__name(base64ToBase64Url, "base64ToBase64Url");
function base64UrlToBase64(base64url) {
  const base64 = base64url.replaceAll("-", "+").replaceAll("_", "/");
  const padding = (4 - base64.length % 4) % 4;
  return base64 + "=".repeat(padding);
}
__name(base64UrlToBase64, "base64UrlToBase64");
var MAX_BLOCK_SIZE = 65535;
function uint8ArrayToBase64(array, { urlSafe = false } = {}) {
  assertUint8Array(array);
  let base64 = "";
  for (let index = 0; index < array.length; index += MAX_BLOCK_SIZE) {
    const chunk = array.subarray(index, index + MAX_BLOCK_SIZE);
    base64 += globalThis.btoa(String.fromCodePoint.apply(void 0, chunk));
  }
  return urlSafe ? base64ToBase64Url(base64) : base64;
}
__name(uint8ArrayToBase64, "uint8ArrayToBase64");
function base64ToUint8Array(base64String) {
  assertString(base64String);
  return Uint8Array.from(globalThis.atob(base64UrlToBase64(base64String)), (x) => x.codePointAt(0));
}
__name(base64ToUint8Array, "base64ToUint8Array");
var byteToHexLookupTable = Array.from({ length: 256 }, (_, index) => index.toString(16).padStart(2, "0"));

// node_modules/@block65/webcrypto-web-push/dist/lib/utils.js
function encodeRecordSize(size) {
  const bytes = new Uint8Array(4);
  new DataView(bytes.buffer).setUint32(0, size);
  return bytes;
}
__name(encodeRecordSize, "encodeRecordSize");
function invariant(condition, message) {
  if (!condition) {
    throw new Error(message);
  }
}
__name(invariant, "invariant");

// node_modules/@block65/webcrypto-web-push/dist/lib/client-keys.js
async function deriveClientKeys(sub) {
  const bytes = base64ToUint8Array(sub.keys.p256dh);
  const authSecretBytes = base64ToUint8Array(sub.keys.auth);
  invariant(bytes.byteLength === 65 && bytes[0] === 4, "Subscription p256dh is not an uncompressed P-256 point");
  invariant(authSecretBytes.byteLength === 16, "Subscription auth secret is not 16 bytes");
  return {
    publicKeyBytes: bytes,
    publicKey: await crypto.subtle.importKey("raw", bytes, {
      name: "ECDH",
      namedCurve: "P-256"
    }, false, []),
    authSecretBytes
  };
}
__name(deriveClientKeys, "deriveClientKeys");

// node_modules/@block65/webcrypto-web-push/dist/lib/hkdf.js
function createHMAC(data) {
  const keyPromise = crypto.subtle.importKey("raw", data, {
    name: "HMAC",
    hash: "SHA-256"
  }, false, ["sign"]);
  return {
    hash: /* @__PURE__ */ __name(async (input) => {
      const k = await keyPromise;
      return crypto.subtle.sign("HMAC", k, input);
    }, "hash")
  };
}
__name(createHMAC, "createHMAC");
async function hkdf(salt, ikm) {
  const prkhPromise = createHMAC(salt).hash(ikm).then((prk) => createHMAC(prk));
  return {
    extract: /* @__PURE__ */ __name(async (info, len) => {
      const prkh = await prkhPromise;
      const blocks = await Array.from({ length: Math.ceil(len / 32) }, (_, i) => i).reduce(async (acc, i) => {
        const previous = await acc;
        const hash = await prkh.hash(new Uint8Array([...previous.at(-1) ?? [], ...info, i + 1]));
        return [...previous, new Uint8Array(hash)];
      }, Promise.resolve([]));
      return concatUint8Arrays(blocks).slice(0, len);
    }, "extract")
  };
}
__name(hkdf, "hkdf");

// node_modules/@block65/webcrypto-web-push/dist/lib/info.js
function createKeyInfo(clientPublic, serverPublic) {
  return new Uint8Array([
    ...stringToUint8Array("WebPush: info\0"),
    ...clientPublic,
    ...serverPublic
  ]);
}
__name(createKeyInfo, "createKeyInfo");
function createInfo(type) {
  return stringToUint8Array(`Content-Encoding: ${type}\0`);
}
__name(createInfo, "createInfo");

// node_modules/@block65/webcrypto-web-push/dist/lib/local-keys.js
async function generateLocalKeys() {
  const keyPair = await crypto.subtle.generateKey({
    name: "ECDH",
    namedCurve: "P-256"
  }, false, ["deriveBits"]);
  return {
    privateKey: keyPair.privateKey,
    publicKeyBytes: new Uint8Array(await crypto.subtle.exportKey("raw", keyPair.publicKey))
  };
}
__name(generateLocalKeys, "generateLocalKeys");

// node_modules/@block65/webcrypto-web-push/dist/lib/salt.js
async function getSalt() {
  return crypto.getRandomValues(new Uint8Array(16));
}
__name(getSalt, "getSalt");

// node_modules/@block65/webcrypto-web-push/dist/lib/encrypt.js
var recordSize = 4096;
var headerSize = 21 + 65;
var maxPlaintextSize = recordSize - headerSize - 17;
async function encryptNotification(subscription, plaintext, options = {}) {
  invariant(plaintext.byteLength <= maxPlaintextSize, `Payload is ${plaintext.byteLength} bytes, the maximum is ${maxPlaintextSize}`);
  const clientKeys = await deriveClientKeys(subscription);
  const salt = await getSalt();
  const localKeys = await generateLocalKeys();
  const sharedSecret = await crypto.subtle.deriveBits({
    name: "ECDH",
    public: clientKeys.publicKey
  }, localKeys.privateKey, 256);
  const keyInfo = createKeyInfo(clientKeys.publicKeyBytes, localKeys.publicKeyBytes);
  const cekInfo = createInfo("aes128gcm");
  const nonceInfo = createInfo("nonce");
  const ikmHkdf = await hkdf(clientKeys.authSecretBytes, sharedSecret);
  const ikm = await ikmHkdf.extract(keyInfo, 32);
  const messageHkdf = await hkdf(salt, ikm);
  const cekBytes = await messageHkdf.extract(cekInfo, 16);
  const nonceBytes = await messageHkdf.extract(nonceInfo, 12);
  const cekCryptoKey = await crypto.subtle.importKey("raw", cekBytes, {
    name: "AES-GCM",
    length: 128
  }, false, ["encrypt"]);
  const padTo = options.pad ?? true ? maxPlaintextSize : plaintext.byteLength;
  const padded = new Uint8Array(padTo + 1);
  padded.set(plaintext);
  padded[plaintext.byteLength] = 2;
  const encrypted = await crypto.subtle.encrypt({
    name: "AES-GCM",
    iv: nonceBytes
  }, cekCryptoKey, padded);
  return new Uint8Array([
    ...salt,
    ...encodeRecordSize(recordSize),
    localKeys.publicKeyBytes.byteLength,
    ...localKeys.publicKeyBytes,
    ...new Uint8Array(encrypted)
  ]);
}
__name(encryptNotification, "encryptNotification");

// node_modules/@block65/webcrypto-web-push/dist/lib/base64.js
function encodeBase64Url(value) {
  return uint8ArrayToBase64(toUint8Array(value), { urlSafe: true });
}
__name(encodeBase64Url, "encodeBase64Url");
function objectToBase64Url(obj) {
  return encodeBase64Url(stringToUint8Array(JSON.stringify(obj)));
}
__name(objectToBase64Url, "objectToBase64Url");

// node_modules/@block65/webcrypto-web-push/dist/lib/jwt.js
async function sign(payload, key) {
  const headerStr = objectToBase64Url({
    typ: "JWT",
    alg: "ES256"
  });
  const payloadStr = objectToBase64Url({
    iat: Math.floor(Date.now() / 1e3),
    ...payload
  });
  const dataStr = `${headerStr}.${payloadStr}`;
  const signature = await crypto.subtle.sign({
    name: "ECDSA",
    hash: "SHA-256"
  }, key, stringToUint8Array(dataStr));
  return `${dataStr}.${encodeBase64Url(signature)}`;
}
__name(sign, "sign");

// node_modules/@block65/webcrypto-web-push/dist/lib/vapid.js
async function vapidHeaders(subscription, vapid) {
  invariant(vapid.subject, "Vapid subject is empty");
  invariant(vapid.privateKey, "Vapid private key is empty");
  invariant(vapid.publicKey, "Vapid public key is empty");
  const endpoint = new URL(subscription.endpoint);
  invariant(endpoint.protocol === "https:", `Subscription endpoint is not https: ${endpoint.protocol}`);
  const vapidPublicKeyBytes = base64ToUint8Array(vapid.publicKey);
  const publicKey = await crypto.subtle.importKey("jwk", {
    kty: "EC",
    crv: "P-256",
    x: encodeBase64Url(vapidPublicKeyBytes.slice(1, 33)),
    y: encodeBase64Url(vapidPublicKeyBytes.slice(33, 65)),
    d: vapid.privateKey
  }, {
    name: "ECDSA",
    namedCurve: "P-256"
  }, false, ["sign"]);
  const jwt = await sign({
    aud: endpoint.origin,
    exp: Math.floor(Date.now() / 1e3) + 12 * 60 * 60,
    sub: vapid.subject
  }, publicKey);
  return {
    headers: {
      authorization: `vapid t=${jwt}, k=${vapid.publicKey}`
    }
  };
}
__name(vapidHeaders, "vapidHeaders");

// node_modules/@block65/webcrypto-web-push/dist/lib/payload.js
async function buildPushPayload(message, subscription, vapid) {
  const { headers } = await vapidHeaders(subscription, vapid);
  const body = await encryptNotification(subscription, stringToUint8Array(
    // if its a primitive, convert to string, otherwise stringify
    typeof message.data === "string" || typeof message.data === "number" ? message.data.toString() : JSON.stringify(message.data)
  ));
  return {
    headers: {
      ...headers,
      ttl: (message.options?.ttl || 60).toString(),
      ...message.options?.urgency && {
        urgency: message.options.urgency
      },
      ...message.options?.topic && {
        topic: message.options.topic
      },
      "content-encoding": "aes128gcm",
      "content-length": body.byteLength.toString(),
      "content-type": "application/octet-stream"
    },
    method: "post",
    body
  };
}
__name(buildPushPayload, "buildPushPayload");

// signup-notifications.js
function signupEmailConfigured(env) {
  return Boolean(env.SIGNUP_EMAIL_TO && env.EMAIL_RELAY_URL && env.EMAIL_RELAY_SECRET);
}
__name(signupEmailConfigured, "signupEmailConfigured");
async function signupStatement(env, endpoint, deviceId, userAgent) {
  if (!env.SIGNUP_EMAIL_TO) return null;
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(endpoint));
  const id = [...new Uint8Array(digest)].map((byte) => byte.toString(16).padStart(2, "0")).join("");
  const deviceKind = /iPhone/i.test(userAgent) ? "iPhone" : /iPad/i.test(userAgent) ? "iPad" : /Android/i.test(userAgent) ? "Android" : "Browser device";
  return env.DB.prepare("INSERT OR IGNORE INTO signup_notifications (id, device_kind, created_at) SELECT ?, ?, ? WHERE EXISTS (SELECT 1 FROM push_devices WHERE id = ?)").bind(id, deviceKind, Date.now(), deviceId);
}
__name(signupStatement, "signupStatement");
async function flushSignupEmails(env) {
  if (!signupEmailConfigured(env)) return 0;
  const pending = (await env.DB.prepare("SELECT * FROM signup_notifications WHERE sent_at IS NULL AND claim_until < ? ORDER BY created_at LIMIT 10").bind(Date.now()).all()).results;
  let sent = 0;
  for (const signup of pending) {
    const claimed = await env.DB.prepare("UPDATE signup_notifications SET claim_until=?, attempts=attempts+1 WHERE id=? AND sent_at IS NULL AND claim_until < ?").bind(Date.now() + 12e4, signup.id, Date.now()).run();
    if (!claimed.meta.changes) continue;
    try {
      const when = new Date(signup.created_at).toLocaleString("en-US", { timeZone: "America/New_York", timeZoneName: "short" });
      const subject = "New Golf With Jim notification signup";
      const body = `A new device registered for Golf With Jim tee-time notifications.

Device: ${signup.device_kind}
Registered: ${when}

This identifies a browser installation, not a verified person. No name or email is collected during push signup.

Manage alerts: https://fbp26.github.io/golfwithjim/alerts.html

Tee-time alerts remain push-only.`;
      const htmlBody = `<div style="font:15px/1.5 Arial,sans-serif;color:#17241e"><h2>New notification signup</h2><p>Device: ${signup.device_kind}<br>Registered: ${when}</p><p>This identifies a browser installation, not a verified person. No name or email is collected during push signup.</p><p><a href="https://fbp26.github.io/golfwithjim/alerts.html" style="display:inline-block;background:#245944;color:#fff;padding:12px 18px;border-radius:4px;text-decoration:none;font-weight:bold">Manage alerts</a></p><p>Tee-time alerts remain push-only.</p></div>`;
      const response = await fetch(env.EMAIL_RELAY_URL, { method: "POST", headers: { "Content-Type": "text/plain;charset=UTF-8" }, body: JSON.stringify({ action: "send-notification-email", secret: env.EMAIL_RELAY_SECRET, to: env.SIGNUP_EMAIL_TO, subject, body, htmlBody }), signal: AbortSignal.timeout(25e3) });
      const result = await response.json().catch(() => null);
      if (!response.ok || result?.ok !== true) throw new Error(`Signup email was not accepted (HTTP ${response.status}).`);
      await env.DB.prepare("UPDATE signup_notifications SET sent_at=?, claim_until=0, last_error=NULL WHERE id=?").bind(Date.now(), signup.id).run();
      sent++;
    } catch (error) {
      const retryDelay = Math.min(36e5, 6e4 * 2 ** Math.min(signup.attempts, 6));
      await env.DB.prepare("UPDATE signup_notifications SET claim_until=?, last_error=? WHERE id=?").bind(Date.now() + retryDelay, error.message, signup.id).run();
    }
  }
  return sent;
}
__name(flushSignupEmails, "flushSignupEmails");

// ../src/push-format.js
var dayFormatter = new Intl.DateTimeFormat("en-US", { weekday: "short", month: "short", day: "numeric", timeZone: "UTC" });
var dollars = /* @__PURE__ */ __name((value) => `$${Number(value).toFixed(2).replace(/\.00$/, "")}`, "dollars");
function pushDate(date, time) {
  return `${dayFormatter.format(/* @__PURE__ */ new Date(`${date}T12:00:00Z`)).replace(",", "").replace(/^Thu /, "Thur, ").replace(/^(\w+) /, "$1, ").replace("Sep ", "Sept ")} ${time}`;
}
__name(pushDate, "pushDate");
function pushNotice(matches, rules, resultId) {
  const matchedRules = rules.filter((rule) => matches.some((match) => match.ruleId === rule.id));
  let title = matchedRules.length === 1 ? matchedRules[0].name || "Tee Time Alert" : "Tee Time Alerts";
  if (title.length > 64) title = "Tee Time Alerts";
  const unique = [...new Map(matches.map(({ teeTime }) => [`${teeTime.course}|${teeTime.date}|${teeTime.time}|${teeTime.allInPrice}|${teeTime.source}|${teeTime.rateName}`, teeTime])).values()].toSorted((left, right) => left.date.localeCompare(right.date) || left.time.localeCompare(right.time) || left.allInPrice - right.allInPrice);
  const dates = [...new Set(unique.map((teeTime) => teeTime.date))];
  const starts = new Set(unique.map((teeTime) => `${teeTime.course}|${teeTime.date}|${teeTime.time}`)).size;
  const firstDate = pushDate(dates[0], "").trim();
  const dateSummary = dates.length === 1 ? `${firstDate} \xB7 ${starts} tee time${starts === 1 ? "" : "s"}` : `${firstDate} + ${dates.length - 1} day${dates.length === 2 ? "" : "s"} \xB7 ${starts} tee times`;
  const lines = unique.map((teeTime) => `${dates.length > 1 ? `${pushDate(teeTime.date, "").trim()} \xB7 ` : ""}${shortCourseName(teeTime.course)}: ${teeTime.time} \xB7 ${dollars(teeTime.allInPrice)} \xB7 ${teeTime.availablePlayers} spots`);
  const notification = { title, body: "", tag: `golf-${resultId}`, url: `./?notification=${resultId}` };
  const selected = [dateSummary];
  for (const line of lines) {
    const candidate = [...selected, line].join("\n");
    if (new TextEncoder().encode(JSON.stringify({ ...notification, body: `${candidate}
+${lines.length - selected.length + 1} more` })).length > 3800) break;
    selected.push(line);
  }
  const displayed = selected.length - 1;
  notification.body = selected.join("\n") + (displayed < lines.length ? `
+${lines.length - displayed} more` : "");
  return notification;
}
__name(pushNotice, "pushNotice");

// push.js
function validateSubscription(value) {
  if (!value || typeof value.endpoint !== "string" || value.endpoint.length > 2048) throw new Error("Invalid push subscription.");
  const url = new URL(value.endpoint);
  const host = url.hostname;
  const allowed = host === "web.push.apple.com" || host.endsWith(".push.apple.com") || host === "fcm.googleapis.com" || host === "updates.push.services.mozilla.com";
  if (!allowed || url.protocol !== "https:" || url.port || url.username || url.password || url.hash) throw new Error("Unsupported push service.");
  if (!/^[A-Za-z0-9_-]{87}$/.test(value.keys?.p256dh || "") || !/^[A-Za-z0-9_-]{22}$/.test(value.keys?.auth || "")) throw new Error("Invalid push encryption keys.");
  return { endpoint: url.href, expirationTime: null, keys: { p256dh: value.keys.p256dh, auth: value.keys.auth } };
}
__name(validateSubscription, "validateSubscription");
function pushConfigured(env) {
  return Boolean(env.VAPID_PUBLIC_KEY && env.VAPID_PRIVATE_KEY);
}
__name(pushConfigured, "pushConfigured");
async function sendPush(env, subscription, notification) {
  const payload = await buildPushPayload({ data: JSON.stringify(notification), options: { ttl: 900 } }, subscription, {
    subject: "mailto:fbpool07@gmail.com",
    publicKey: env.VAPID_PUBLIC_KEY,
    privateKey: env.VAPID_PRIVATE_KEY
  });
  return fetch(subscription.endpoint, { ...payload, redirect: "manual", signal: AbortSignal.timeout(2e4) });
}
__name(sendPush, "sendPush");
async function pushRequest(request, env, path) {
  if (/^\/push\/results\/[a-f0-9-]{36}$/.test(path) && request.method === "GET") {
    const result = await env.DB.prepare("SELECT payload FROM push_results WHERE id = ? AND expires_at > ?").bind(path.split("/").at(-1), Date.now()).first();
    if (!result) throw new Error("These notification results have expired or are unavailable. Open All tee times for current availability.");
    return JSON.parse(result.payload);
  }
  if (path === "/push/config" && request.method === "GET") return { publicKey: env.VAPID_PUBLIC_KEY || "", configured: pushConfigured(env) };
  if (!["/push/subscribe", "/push/unsubscribe", "/push/test"].includes(path) || request.method !== "POST") return null;
  if (!pushConfigured(env)) throw new Error("Push notifications are not configured yet.");
  if (!request.headers.get("Content-Type")?.startsWith("application/json")) throw new Error("JSON required.");
  const body = await request.text();
  if (body.length > 5e3) throw new Error("Request too large.");
  const subscription = validateSubscription(JSON.parse(body).subscription);
  const subscriber = await env.DB.prepare("SELECT id FROM subscribers WHERE email = ?").bind(env.PUBLIC_EDITOR_EMAIL || "").first();
  if (!subscriber) throw new Error("Alerts are not configured.");
  const bucket = `push:${request.headers.get("CF-Connecting-IP") || "unknown"}:${Math.floor(Date.now() / 864e5)}`;
  const limit = await env.DB.prepare("INSERT INTO link_requests (bucket, created_at) VALUES (?, ?) ON CONFLICT(bucket) DO UPDATE SET requests=requests+1 WHERE requests < 60").bind(bucket, Date.now()).run();
  if (!limit.meta.changes) throw new Error("Too many notification requests. Try again tomorrow.");
  const device = await env.DB.prepare("SELECT * FROM push_devices WHERE endpoint = ? AND subscriber_id = ?").bind(subscription.endpoint, subscriber.id).first();
  if (device && JSON.parse(device.subscription).keys.auth !== subscription.keys.auth) throw new Error("This device subscription has changed. Enable notifications again.");
  if (path === "/push/unsubscribe") {
    if (device) await env.DB.prepare("DELETE FROM push_devices WHERE id = ?").bind(device.id).run();
    return { ok: true };
  }
  if (path === "/push/subscribe") {
    const count = await env.DB.prepare("SELECT COUNT(*) AS total FROM push_devices WHERE subscriber_id = ?").bind(subscriber.id).first();
    if (!device && count.total >= 10) throw new Error("Ten devices are already enabled. Disable notifications on an old device first.");
    const deviceId = crypto.randomUUID();
    const statements = [env.DB.prepare("INSERT INTO push_devices (id, subscriber_id, endpoint, subscription, created_at) VALUES (?, ?, ?, ?, ?) ON CONFLICT(endpoint) DO UPDATE SET subscription=excluded.subscription").bind(deviceId, subscriber.id, subscription.endpoint, JSON.stringify(subscription), Date.now())];
    const signup = await signupStatement(env, subscription.endpoint, deviceId, request.headers.get("User-Agent") || "");
    if (signup) statements.push(signup);
    const results = await env.DB.batch(statements);
    return { ok: true, newDevice: Boolean(signup && results[1].meta.changes) };
  }
  if (!device) throw new Error("Enable notifications on this device first.");
  const response = await sendPush(env, subscription, { title: "Golf With Jim", body: "Push notifications are ready. Your saved tee-time alerts will appear here.", tag: "golf-test", url: "./" });
  if (response.status === 404 || response.status === 410) await env.DB.prepare("DELETE FROM push_devices WHERE id = ?").bind(device.id).run();
  if (!response.ok) throw new Error("The push service did not accept the test. Enable notifications again and retry.");
  return { ok: true, accepted: true };
}
__name(pushRequest, "pushRequest");
var pushPacing = { quietFrom: 21, quietUntil: 7, minimumGapMs: 2 * 60 * 60 * 1e3 };
function inQuietHours(now = /* @__PURE__ */ new Date()) {
  const hour = Number(new Intl.DateTimeFormat("en-US", { timeZone: "America/New_York", hour: "2-digit", hourCycle: "h23" }).format(now));
  return hour >= pushPacing.quietFrom || hour < pushPacing.quietUntil;
}
__name(inQuietHours, "inQuietHours");
async function checkPushAlerts(env, feed, selectMatches2) {
  if (!pushConfigured(env)) return { sent: 0, failed: 0 };
  if (inQuietHours()) return { sent: 0, failed: 0, quiet: true };
  let sent = 0;
  let failed = 0;
  const devices = (await env.DB.prepare("SELECT push_devices.*, subscribers.rules FROM push_devices JOIN subscribers ON subscribers.id = push_devices.subscriber_id WHERE subscribers.paused = 0").all()).results;
  for (const device of devices) {
    try {
      const last = await env.DB.prepare("SELECT MAX(sent_at) AS sent_at FROM push_matches WHERE device_id = ?").bind(device.id).first();
      if (last?.sent_at && Date.now() - last.sent_at < pushPacing.minimumGapMs) continue;
      const seen = new Set((await env.DB.prepare("SELECT match_key FROM push_matches WHERE device_id = ?").bind(device.id).all()).results.map((row) => row.match_key));
      const rules = JSON.parse(device.rules);
      const matches = selectMatches2(feed, rules, seen).slice(0, 100);
      if (!matches.length) continue;
      const resultId = crypto.randomUUID();
      const createdAt = Date.now();
      const matchedCourses = new Set(matches.map((match) => match.teeTime.course));
      const payload = { notificationId: resultId, createdAt, checkedAt: feed.checkedAt, teeTimes: matches.map((match) => match.teeTime), courses: feed.courses.filter((course) => matchedCourses.has(course.course)), sourceChecks: feed.sourceChecks.filter((source) => matchedCourses.has(source.course)) };
      await env.DB.prepare("INSERT INTO push_results (id, created_at, expires_at, payload) VALUES (?, ?, ?, ?)").bind(resultId, createdAt, createdAt + 30 * 864e5, JSON.stringify(payload)).run();
      const response = await sendPush(env, JSON.parse(device.subscription), pushNotice(matches, rules, resultId));
      if (!response.ok) {
        await env.DB.prepare("DELETE FROM push_results WHERE id = ?").bind(resultId).run();
        if (response.status === 404 || response.status === 410) await env.DB.prepare("DELETE FROM push_devices WHERE id = ?").bind(device.id).run();
        else failed++;
        continue;
      }
      for (let offset = 0; offset < matches.length; offset += 25) {
        const chunk = matches.slice(offset, offset + 25);
        await env.DB.prepare(`INSERT OR IGNORE INTO push_matches (device_id, match_key, sent_at) VALUES ${chunk.map(() => "(?, ?, ?)").join(", ")}`).bind(...chunk.flatMap((match) => [device.id, match.key, Date.now()])).run();
      }
      sent++;
    } catch {
      failed++;
    }
  }
  await env.DB.prepare("DELETE FROM push_matches WHERE sent_at < ?").bind(Date.now() - 90 * 864e5).run();
  await env.DB.prepare("DELETE FROM push_results WHERE expires_at < ?").bind(Date.now()).run();
  return { sent, failed };
}
__name(checkPushAlerts, "checkPushAlerts");

// ../src/price-history.js
var dealPolicy = { minimumPercent: 15, minimumSavings: 5, referenceSavingsFraction: 0.1, maximumSavingsFloor: 15, historyDays: 56 };
var dayMillis = 864e5;
var median = /* @__PURE__ */ __name((values) => {
  const sorted = values.toSorted((left, right) => left - right);
  const middle = Math.floor(sorted.length / 2);
  return sorted.length ? (sorted[middle] + sorted[Math.max(0, Math.ceil(sorted.length / 2) - 1)]) / 2 : null;
}, "median");
var easternFormat = new Intl.DateTimeFormat("en-CA", { timeZone: "America/New_York", year: "numeric", month: "2-digit", day: "2-digit" });
var easternDay = /* @__PURE__ */ __name((value) => easternFormat.format(new Date(value)), "easternDay");
var rateKey = /* @__PURE__ */ __name((offer) => String(offer.rateName || "public").toLowerCase().replace(/\b(hot\s*deal|golfpass|discounted|special|promo)\b/g, "").replace(/[^a-z0-9]+/g, " ").trim() || "public", "rateKey");
var partyKey = /* @__PURE__ */ __name((offer) => (offer.availablePartySizes?.length ? [...offer.availablePartySizes] : [1, 2, 3, 4].filter((size) => size <= offer.availablePlayers)).sort().join(","), "partyKey");
var isPromotionRate = /* @__PURE__ */ __name((rateName) => /\b(promo(?:tion)?|hot\s*deal|golfpass|discount(?:ed)?|special)\b/i.test(String(rateName)), "isPromotionRate");
var isRegularCourseRate = /* @__PURE__ */ __name((rateName) => /^(18 holes|standard|regular|public|online rate)$/i.test(String(rateName).replace(/\s+/g, " ").trim()), "isRegularCourseRate");
var includesParty = /* @__PURE__ */ __name((available, required) => required.every((size) => available.includes(size)), "includesParty");
var partySizes = /* @__PURE__ */ __name((value) => String(value).split(",").map(Number).filter(Number.isFinite), "partySizes");
var leadBand = /* @__PURE__ */ __name((date, observed) => {
  const days = Math.max(0, Math.round((Date.parse(date) - Date.parse(observed)) / dayMillis));
  return days === 0 ? "same day" : days <= 3 ? "1-3 days" : days <= 7 ? "4-7 days" : "8+ days";
}, "leadBand");
var period = /* @__PURE__ */ __name((minutes) => minutes < 720 ? "Morning" : minutes < 900 ? "Afternoon" : "Twilight", "period");
var valid = /* @__PURE__ */ __name((offer) => !offer.stale && !offer.cacheExpiresAt && offer.priceIsExact === true && offer.holes === 18 && Number.isFinite(offer.allInPrice) && offer.allInPrice > 0 && offer.availablePlayers > 0 && isPublicRate(offer.rateName) && Number.isFinite(parseTimeMinutes(offer.time)), "valid");
var isTaggedDeal = /* @__PURE__ */ __name((offer) => Boolean(offer.providerHotDeal ?? offer.hotDeal) || offer.golfPassEligible === true, "isTaggedDeal");
var family = /* @__PURE__ */ __name((offer) => JSON.stringify([offer.course, offer.source, rateKey(offer), partyKey(offer)]), "family");
var offerKey = /* @__PURE__ */ __name((offer) => JSON.stringify([offer.course, offer.date, offer.time, offer.source, offer.rateName, offer.allInPrice, partyKey(offer)]), "offerKey");
function sourceTimes(sourceChecks, now) {
  const checks = /* @__PURE__ */ new Map();
  for (const check of sourceChecks) {
    const stamp = Date.parse(check.checkedAt);
    if (!check.error && Number.isFinite(stamp) && stamp <= now + 3e5 && now - stamp <= 30 * 36e5) checks.set(JSON.stringify([check.course, check.source || ""]), check.checkedAt);
  }
  return checks;
}
__name(sourceTimes, "sourceTimes");
var sourceTime = /* @__PURE__ */ __name((offer, checks) => checks.get(JSON.stringify([offer.course, offer.source])) || checks.get(JSON.stringify([offer.course, ""])), "sourceTime");
function priceObservations(feed, now = Date.now()) {
  const checks = sourceTimes(feed.sourceChecks || [], now);
  const observedDays = new Map([...checks.values()].map((stamp) => [stamp, easternDay(stamp)]));
  const groups = /* @__PURE__ */ new Map();
  for (const offer of feed.teeTimes) {
    if (!valid(offer)) continue;
    const seenAt = sourceTime(offer, checks);
    if (!seenAt) continue;
    const observed = observedDays.get(seenAt);
    if (offer.date < observed) continue;
    const band = Math.floor(parseTimeMinutes(offer.time) / 15) * 15;
    const key = JSON.stringify([family(offer), offer.date, band, observed]);
    if (!groups.has(key)) groups.set(key, { course: offer.course, observed, date: offer.date, band, source: offer.source, rate: rateKey(offer), party: partyKey(offer), lead: leadBand(offer.date, observed), seenAt, prices: [], providerPromo: false });
    const row = groups.get(key);
    row.prices.push(offer.allInPrice);
    row.providerPromo ||= Boolean(offer.providerHotDeal ?? offer.hotDeal);
  }
  return [...groups.values()].map(({ prices, ...row }) => ({ ...row, low: Math.min(...prices), high: Math.max(...prices), median: median(prices), count: prices.length }));
}
__name(priceObservations, "priceObservations");
function mergePriceDay(previous, incoming) {
  const key = /* @__PURE__ */ __name((row) => JSON.stringify([row.date, row.band, row.source, row.rate, row.party]), "key");
  const rows = new Map(previous.map((row) => [key(row), row]));
  for (const row of incoming) {
    const old = rows.get(key(row));
    if (old && old.seenAt >= row.seenAt) continue;
    rows.set(key(row), { ...row, low: Math.min(old?.low ?? Infinity, row.low), high: Math.max(old?.high ?? 0, row.high) });
  }
  return [...rows.values()];
}
__name(mergePriceDay, "mergePriceDay");
function qualifyDeals(offers, history = [], now = Date.now(), sourceChecks = null) {
  // Nov 30: same rules as before, but every per-offer search uses an index built once (it used to rescan all offers and all history for each offer)
  const today = easternDay(now);
  const checks = sourceChecks && sourceTimes(sourceChecks, now);
  const memo = fn => { const cache = new Map(); return key => { if (cache.has(key)) return cache.get(key); const value = fn(key); cache.set(key, value); return value } };
  const minutesOf = memo(parseTimeMinutes), weekday = memo(date => new Date(`${date}T12:00:00Z`).getUTCDay()), dateMs = memo(date => Date.parse(date)), leadToday = memo(date => leadBand(date, today));
  const partyOf = memo(partySizes), regularRate = memo(isRegularCourseRate);
  const eligibleSet = new Set(offers.filter(offer => valid(offer) && (!checks || sourceTime(offer, checks))));
  const groups = new Map(), regularAt = new Map();
  for (const offer of offers) {
    const minutes = minutesOf(offer.time);
    if (eligibleSet.has(offer)) {
      const key = JSON.stringify([family(offer), offer.date, period(minutes)]);
      if (!groups.has(key)) groups.set(key, []);
      groups.get(key).push(offer);
    }
    if (regularRate(offer.rateName)) {
      const key = JSON.stringify([offer.course, offer.source, offer.date, minutes]);
      if (!regularAt.has(key)) regularAt.set(key, []);
      regularAt.get(key).push(offer);
    }
  }
  const historyGroups = new Map(), regularHistory = new Map();
  for (const row of history) {
    if (row.observed < today && regularRate(row.rate)) {
      const key = JSON.stringify([row.course, row.source, row.band]);
      if (!regularHistory.has(key)) regularHistory.set(key, []);
      regularHistory.get(key).push(row);
    }
    if (Date.parse(row.observed) < now - dealPolicy.historyDays * dayMillis || Date.parse(row.seenAt) > now) continue;
    const key = JSON.stringify([row.course, row.source, row.rate, row.party, row.band]);
    if (!historyGroups.has(key)) historyGroups.set(key, []);
    historyGroups.get(key).push(row);
  }
  return offers.map(offer => {
    const output = {
      ...offer,
      providerHotDeal: Boolean(offer.providerHotDeal ?? offer.hotDeal),
      hotDeal: isTaggedDeal(offer),
      deal: null,
    };
    if (!eligibleSet.has(offer)) return output;
    const minutes = minutesOf(offer.time), band = Math.floor(minutes / 15) * 15, offerDay = weekday(offer.date), offerMs = dateMs(offer.date), lead = leadToday(offer.date);
    const sameWindow = row => weekday(row.date) === offerDay && row.lead === lead && Math.abs(dateMs(row.date) - offerMs) <= 56 * dayMillis;
    const references = [];
    if (Number.isFinite(offer.standardAllInPrice) && offer.standardAllInPrice > offer.allInPrice) references.push({ price: offer.standardAllInPrice, basis: "Same offer standard price", samples: 1 });
    const peers = groups.get(JSON.stringify([family(offer), offer.date, period(minutes)])) || [];
    const atSameTime = peers.filter(peer => peer !== offer && minutesOf(peer.time) === minutes && peer.allInPrice > offer.allInPrice);
    if (atSameTime.length) references.push({ price: Math.min(...atSameTime.map(peer => peer.allInPrice)), basis: "Same start and comparable rate", samples: atSameTime.length });
    if (isPromotionRate(offer.rateName)) {
      const promotionParty = partyOf(partyKey(offer));
      const regularAtSameStart = (regularAt.get(JSON.stringify([offer.course, offer.source, offer.date, minutes])) || [])
        .filter(peer => peer !== offer && includesParty(partyOf(partyKey(peer)), promotionParty) && peer.allInPrice > offer.allInPrice);
      if (regularAtSameStart.length) references.push({ price: Math.min(...regularAtSameStart.map(peer => peer.allInPrice)), basis: "Same start regular course rate", samples: regularAtSameStart.length });
      const historicalRegular = (regularHistory.get(JSON.stringify([offer.course, offer.source, band])) || [])
        .filter(row => includesParty(partyOf(row.party), promotionParty) && sameWindow(row));
      if (new Set(historicalRegular.map(row => row.observed)).size >= 3 && new Set(historicalRegular.map(row => row.date)).size >= 3) {
        references.push({ price: median(historicalRegular.map(row => row.median)), basis: "Historical regular course rate at same weekday and start", samples: historicalRegular.length });
      }
    }
    const before = peers.filter(peer => minutesOf(peer.time) < minutes && minutes - minutesOf(peer.time) <= 30);
    const after = peers.filter(peer => minutesOf(peer.time) > minutes && minutesOf(peer.time) - minutes <= 30);
    if (before.length && after.length) references.push({ price: Math.min(...before.map(peer => peer.allInPrice), ...after.map(peer => peer.allInPrice)), basis: "Comparable starts on both sides", samples: before.length + after.length });
    const past = (historyGroups.get(JSON.stringify([offer.course, offer.source, rateKey(offer), partyKey(offer), band])) || [])
      .filter(row => row.observed < today && sameWindow(row));
    if (new Set(past.map(row => row.observed)).size >= 3 && new Set(past.map(row => row.date)).size >= 3) references.push({ price: median(past.map(row => row.median)), basis: "Same weekday, time, terms and booking window", samples: past.length });
    const reference = references.toSorted((left, right) => left.price - right.price)[0];
    if (!reference || reference.price <= offer.allInPrice) return output;
    const savings = Math.round((reference.price - offer.allInPrice) * 100) / 100;
    const percent = savings / reference.price * 100;
    const minimumSavings = Math.max(dealPolicy.minimumSavings, Math.min(dealPolicy.maximumSavingsFloor, reference.price * dealPolicy.referenceSavingsFraction));
    if (savings + 0.000001 >= minimumSavings && percent + 0.000001 >= dealPolicy.minimumPercent) {
      output.hotDeal = true;
      output.deal = { referencePrice: reference.price, savings, percent: Math.round(percent), basis: reference.basis, samples: reference.samples };
    }
    return output;
  });
}
__name(qualifyDeals, "qualifyDeals");

// prices.js

// Nov 30: past days' prices never change once the day is over, so each day is also kept in a compact form
// (course_price_compact: repeated text stored once per day, rows as small arrays). Every 15-minute run now reads
// the full rows only for the day(s) being updated and the compact rows for the rest of the 56-day history.
const COMPACT_FIELDS = ["source", "rate", "party", "date", "lead", "seenAt"];
function compactDay(rows) {
  const strings = [], index = new Map();
  const id = value => { const key = String(value); if (!index.has(key)) { index.set(key, strings.length); strings.push(key) } return index.get(key) };
  return JSON.stringify({ v: 1, observed: rows[0]?.observed ?? null, course: rows[0]?.course ?? null, s: strings, r: rows.map(row => [...COMPACT_FIELDS.map(field => id(row[field])), row.band, row.median]) });
}
function expandDay(payload) {
  const day = JSON.parse(payload), s = day.s;
  return day.r.map(r => ({ course: day.course, observed: day.observed, source: s[r[0]], rate: s[r[1]], party: s[r[2]], date: s[r[3]], lead: s[r[4]], seenAt: s[r[5]], band: r[6], median: r[7] }));
}
const ensured = new WeakSet();
async function ensureCompactTable(db) {
  if (ensured.has(db)) return;
  await db.prepare("CREATE TABLE IF NOT EXISTS course_price_compact (course TEXT NOT NULL, observed_day TEXT NOT NULL, payload TEXT NOT NULL, PRIMARY KEY (course, observed_day))").run();
  ensured.add(db);
}
const inList = list => JSON.stringify(list);

async function recordPrices(env, feed, { now = Date.now(), publish = true } = {}) {
  await ensureCompactTable(env.DB);
  const grouped = Map.groupBy(priceObservations(feed, now), row => JSON.stringify([row.course, row.observed]));
  const courseOffers = Map.groupBy(feed.teeTimes, offer => offer.course);
  const courses = [...courseOffers.keys()];
  const since = new Date(now - 56 * 86400000).toISOString().slice(0, 10);
  const liveDays = [...new Set([...grouped.values()].map(rows => rows[0].observed))];
  const updates = [];
  const teeTimes = [];
  for (let offset = 0; offset < courses.length; offset += 5) {
    const batch = courses.slice(offset, offset + 5);
    // full rows for the day(s) this run merges into; compact rows for every other day in the window
    const full = (await env.DB.prepare("SELECT course, observed_day, payload FROM course_price_days WHERE course IN (SELECT value FROM json_each(?)) AND observed_day >= ? AND observed_day IN (SELECT value FROM json_each(?))").bind(inList(batch), since, inList(liveDays)).all()).results;
    const existing = new Map(full.map(row => [JSON.stringify([row.course, row.observed_day]), JSON.parse(row.payload)]));
    const history = [...existing.values()].flat();
    const compact = (await env.DB.prepare("SELECT course, observed_day, payload FROM course_price_compact WHERE course IN (SELECT value FROM json_each(?)) AND observed_day >= ? AND observed_day NOT IN (SELECT value FROM json_each(?))").bind(inList(batch), since, inList(liveDays)).all()).results;
    const have = new Set(compact.map(row => JSON.stringify([row.course, row.observed_day])));
    for (const row of compact) history.push(...expandDay(row.payload));
    // first run (or a gap): build the compact copy of any past day that only has full rows
    const days = (await env.DB.prepare("SELECT course, observed_day FROM course_price_days WHERE course IN (SELECT value FROM json_each(?)) AND observed_day >= ? AND observed_day NOT IN (SELECT value FROM json_each(?))").bind(inList(batch), since, inList(liveDays)).all()).results;
    const missing = days.filter(row => !have.has(JSON.stringify([row.course, row.observed_day])));
    for (let i = 0; i < missing.length; i += 10) {
      const part = missing.slice(i, i + 10);
      const rows = (await env.DB.prepare("SELECT course, observed_day, payload FROM course_price_days WHERE (course, observed_day) IN (SELECT json_extract(value, '$[0]'), json_extract(value, '$[1]') FROM json_each(?))").bind(JSON.stringify(part.map(row => [row.course, row.observed_day]))).all()).results;
      const writes = [];
      for (const row of rows) { const parsed = JSON.parse(row.payload); history.push(...parsed); if (parsed.length) writes.push({ course: row.course, day: row.observed_day, payload: compactDay(parsed) }) }
      if (writes.length) await env.DB.prepare("INSERT INTO course_price_compact (course, observed_day, payload) SELECT json_extract(value, '$.course'), json_extract(value, '$.day'), json_extract(value, '$.payload') FROM json_each(?) WHERE true ON CONFLICT(course, observed_day) DO UPDATE SET payload=excluded.payload").bind(JSON.stringify(writes)).run();
    }
    for (const [key, rows] of grouped) {
      if (!batch.includes(rows[0].course)) continue;
      const before = existing.get(key) || [];
      const merged = mergePriceDay(before, rows);
      if (JSON.stringify(before) !== JSON.stringify(merged)) updates.push({ course: rows[0].course, day: rows[0].observed, payload: JSON.stringify(merged), compact: compactDay(merged) });
    }
    teeTimes.push(...qualifyDeals(batch.flatMap(course => courseOffers.get(course)), history, now, feed.sourceChecks || []));
  }
  for (let offset = 0; offset < updates.length; offset += 5) {
    const part = JSON.stringify(updates.slice(offset, offset + 5));
    await env.DB.prepare("INSERT INTO course_price_days (course, observed_day, payload) SELECT json_extract(value, '$.course'), json_extract(value, '$.day'), json_extract(value, '$.payload') FROM json_each(?) WHERE true ON CONFLICT(course, observed_day) DO UPDATE SET payload=excluded.payload").bind(part).run();
    await env.DB.prepare("INSERT INTO course_price_compact (course, observed_day, payload) SELECT json_extract(value, '$.course'), json_extract(value, '$.day'), json_extract(value, '$.compact') FROM json_each(?) WHERE true ON CONFLICT(course, observed_day) DO UPDATE SET payload=excluded.payload").bind(part).run();
  }
  if (publish) {
    const payload = { checkedAt: feed.checkedAt, computedAt: new Date(now).toISOString(), policy: dealPolicy, deals: teeTimes.filter(offer => offer.deal).map(offer => ({ key: offerKey(offer), deal: offer.deal })) };
    await env.DB.prepare("INSERT INTO price_state (id, payload) VALUES (1, ?) ON CONFLICT(id) DO UPDATE SET payload=excluded.payload").bind(JSON.stringify(payload)).run();
    const cutoff = new Date(now - 400 * 86400000).toISOString().slice(0, 10);
    await env.DB.prepare("DELETE FROM course_price_days WHERE observed_day < ?").bind(cutoff).run();
    await env.DB.prepare("DELETE FROM course_price_compact WHERE observed_day < ?").bind(cutoff).run();
  }
  return { ...feed, teeTimes };
}

async function priceRequest(env, url) {
  if (url.pathname === "/prices/current") {
    const row = await env.DB.prepare("SELECT payload FROM price_state WHERE id=1").first();
    return row ? JSON.parse(row.payload) : { deals: [], checkedAt: null, policy: dealPolicy };
  }
  const course = url.searchParams.get("course");
  if (!course) return { courses: (await env.DB.prepare("SELECT course, MIN(observed_day) AS firstSeen, MAX(observed_day) AS lastSeen FROM course_price_days GROUP BY course ORDER BY course").all()).results, policy: dealPolicy };
  if (course.length > 200) throw new Error("Invalid course.");
  const days = Math.min(400, Math.max(1, Number(url.searchParams.get("days")) || 90));
  const rows = (await env.DB.prepare("SELECT payload FROM course_price_days WHERE course=? AND observed_day>=? ORDER BY observed_day").bind(course, new Date(Date.now() - days * 86400000).toISOString().slice(0, 10)).all()).results;
  return { course, observations: rows.flatMap(row => JSON.parse(row.payload)), policy: dealPolicy };
}

// worker.js
var siteOrigin = "https://fbp26.github.io";
var feedUrl = "https://fbp26.github.io/golfwithjim/api/tee-times.json";
var managementUrl = "https://fbp26.github.io/golfwithjim/alerts.html";
var maximumAge = 30 * 60 * 60 * 1e3;
var escapeHtml = /* @__PURE__ */ __name((value) => String(value).replace(/[&<>"']/g, (character) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[character]), "escapeHtml");
function json(value, status = 200) {
  return new Response(status === 204 ? null : JSON.stringify(value), { status, headers: {
    "Content-Type": "application/json",
    "Access-Control-Allow-Origin": siteOrigin,
    "Access-Control-Allow-Methods": "GET, PUT, POST, OPTIONS",
    "Access-Control-Allow-Headers": "Authorization, Content-Type",
    "Cache-Control": "no-store",
    "Referrer-Policy": "no-referrer",
    "X-Content-Type-Options": "nosniff"
  } });
}
__name(json, "json");
async function tokenDigest(token) {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(token));
  return [...new Uint8Array(digest)].map((byte) => byte.toString(16).padStart(2, "0")).join("");
}
__name(tokenDigest, "tokenDigest");
async function issueToken(env, subscriberId) {
  const token = [...crypto.getRandomValues(new Uint8Array(32))].map((byte) => byte.toString(16).padStart(2, "0")).join("");
  await env.DB.prepare("INSERT INTO access_tokens (digest, subscriber_id, expires_at) VALUES (?, ?, ?)").bind(await tokenDigest(token), subscriberId, Date.now() + 90 * 864e5).run();
  return `${managementUrl}#token=${token}`;
}
__name(issueToken, "issueToken");
async function getFeed() {
  const response = await fetch(`${feedUrl}?alerts=${Date.now()}`, { signal: AbortSignal.timeout(2e4), cache: "no-store" });
  if (!response.ok) throw new Error("Inventory feed unavailable.");
  const feed = await response.json();
  if (!Array.isArray(feed.courses) || !Array.isArray(feed.teeTimes) || !Array.isArray(feed.sourceChecks)) throw new Error("Invalid inventory feed.");
  return feed;
}
__name(getFeed, "getFeed");
function courseNames(feed) {
  return [...new Set(feed.courses.filter((course) => course.collector && course.showInventory !== false).map((course) => course.course))].sort();
}
__name(courseNames, "courseNames");
function selectMatches(feed, rules, seen, now = /* @__PURE__ */ new Date()) {
  const checked = Date.parse(feed.checkedAt);
  if (!Number.isFinite(checked) || now.getTime() - checked > maximumAge || checked > now.getTime() + 3e5) return [];
  const matches = /* @__PURE__ */ new Map();
  const supportedCourses = new Set(courseNames({ courses: feed.courses || [] }));
  const alertedPrice = /* @__PURE__ */ new Map();
  for (const key of seen) {
    try {
      const [ruleId, course, date, time, price, players] = JSON.parse(key);
      const base = JSON.stringify([ruleId, course, date, time, players]);
      alertedPrice.set(base, Math.min(alertedPrice.get(base) ?? Infinity, Number(price)));
    } catch {
    }
  }
  for (const rule of rules) for (const teeTime of feed.teeTimes) {
    if (alertCourseGroups.some((group) => group.value === rule.course) && !supportedCourses.has(teeTime.course)) continue;
    if (!matchesAlert(teeTime, rule, now)) continue;
    const checks = feed.sourceChecks.filter((source) => source.course === teeTime.course && (!source.source || source.source === teeTime.source));
    if (!checks.some((check) => !check.error && Number.isFinite(Date.parse(check.checkedAt)) && now.getTime() - Date.parse(check.checkedAt) <= maximumAge && Date.parse(check.checkedAt) <= now.getTime() + 3e5)) continue;
    const key = JSON.stringify([rule.id, teeTime.course, teeTime.date, teeTime.time, teeTime.allInPrice, rule.players]);
    const previousPrice = alertedPrice.get(JSON.stringify([rule.id, teeTime.course, teeTime.date, teeTime.time, rule.players]));
    if (seen.has(key) || matches.has(key) || previousPrice !== void 0 && teeTime.allInPrice > previousPrice - 5) continue;
    matches.set(key, { key, ruleId: rule.id, teeTime });
  }
  const cheapest = /* @__PURE__ */ new Map();
  for (const match of matches.values()) {
    const base = JSON.stringify([match.ruleId, match.teeTime.course, match.teeTime.date, match.teeTime.time]);
    if (!cheapest.has(base) || match.teeTime.allInPrice < cheapest.get(base).teeTime.allInPrice) cheapest.set(base, match);
  }
  return [...cheapest.values()].sort((left, right) => left.teeTime.date.localeCompare(right.teeTime.date) || left.teeTime.course.localeCompare(right.teeTime.course));
}
__name(selectMatches, "selectMatches");
function formatPersonalEmail(rules, matches, manageLink, checkedAt, welcome = false, paused = false) {
  const subject = welcome ? "Your Golf With Jim alerts are ready" : `Golf With Jim: ${matches.length} matching tee time${matches.length === 1 ? "" : "s"}`;
  const button = /* @__PURE__ */ __name((url, label) => `<a href="${escapeHtml(url)}" style="display:inline-block;background:#245944;color:#ffffff;padding:12px 18px;border:1px solid #245944;border-radius:4px;text-decoration:none;font-weight:bold;text-align:center">${label}</a>`, "button");
  const summaries = rules.map(alertSummary);
  const accessNote = manageLink.includes("#token=") ? "Your private management link expires in 90 days. Do not forward it." : "Manage your alerts on Golf With Jim.";
  const rows = matches.slice(0, 100).map(({ teeTime }) => {
    const url = /^https:\/\//i.test(teeTime.url) ? teeTime.url : "https://fbp26.github.io/golfwithjim/";
    return `<tr><td>${escapeHtml(teeTime.course)}</td><td>${escapeHtml(teeTime.date)} ${escapeHtml(teeTime.time)}</td><td>$${teeTime.allInPrice.toFixed(2)}</td><td>${escapeHtml(teeTime.availablePartySizes?.join(", ") || `Up to ${teeTime.availablePlayers}`)}</td><td>${button(url, "Book tee time")}</td></tr>`;
  }).join("");
  const intro = welcome ? "Your saved rules are listed below. Matching tee times are emailed when detected in a newly checked feed." : "These newly matching offers were found in the published inventory.";
  const timing = "All times are Eastern; prices are per golfer for 18 holes. The alert service checks the published feed every 15 minutes; course collection follows the site's existing refresh schedule. Availability is not held and may change before booking.";
  const body = `${intro}

${matches.map(({ teeTime }) => `${teeTime.course}: ${teeTime.date} ${teeTime.time}, $${teeTime.allInPrice.toFixed(2)}, ${teeTime.url}`).join("\n")}

Your alerts${paused ? " (all paused)" : ""}:
${summaries.join("\n")}

Manage, pause, or remove alerts: ${manageLink}

${timing}
Feed checked: ${checkedAt}
${accessNote}`;
  const htmlBody = `<div style="font:15px/1.5 Arial,sans-serif;color:#17241e;max-width:900px"><h2>${escapeHtml(subject)}</h2><p>${intro}</p>${rows ? `<table cellpadding="8" style="border-collapse:collapse;width:100%" border="1"><thead><tr><th>Course</th><th>Eastern start</th><th>Price</th><th>Golfers</th><th>Booking</th></tr></thead><tbody>${rows}</tbody></table>` : ""}${matches.length > 100 ? `<p>${matches.length - 100} additional matching offers. Open the site for full availability.</p>` : ""}<h3>Your alerts${paused ? " (all paused)" : ""}</h3><ul>${summaries.map((summary) => `<li>${escapeHtml(summary)}</li>`).join("") || "<li>No saved alerts</li>"}</ul><p>${button(manageLink, "Manage alerts")}</p><p>${timing}</p><p style="font-size:12px">Feed checked: ${escapeHtml(checkedAt)}. ${accessNote}</p></div>`;
  return { subject, body, htmlBody };
}
__name(formatPersonalEmail, "formatPersonalEmail");
async function send(env, email, message) {
  if (env.EMAIL_DELIVERY_ENABLED === "false") throw new Error("Email delivery is disabled.");
  if (!env.EMAIL_RELAY_URL || !env.EMAIL_RELAY_SECRET) throw new Error("Email delivery is not configured.");
  const response = await fetch(env.EMAIL_RELAY_URL, {
    method: "POST",
    headers: { "Content-Type": "text/plain;charset=UTF-8" },
    body: JSON.stringify({ action: "send-notification-email", secret: env.EMAIL_RELAY_SECRET, to: email, ...message }),
    signal: AbortSignal.timeout(25e3)
  });
  const result = await response.json().catch(() => null);
  if (!response.ok || result?.ok !== true) throw new Error(`Email relay did not confirm delivery (HTTP ${response.status}).`);
}
__name(send, "send");
async function deliverBatch(env, subscriber, batch) {
  const current = await env.DB.prepare("SELECT version, paused FROM subscribers WHERE id = ?").bind(subscriber.id).first();
  const keys = JSON.parse(batch.match_keys);
  if (!current || current.version !== subscriber.version || current.paused && keys.length) {
    await env.DB.prepare("UPDATE delivery_batches SET sent_at = -1, message = '{}' WHERE id = ?").bind(batch.id).run();
    return false;
  }
  await env.DB.prepare("UPDATE delivery_batches SET attempts = attempts + 1 WHERE id = ?").bind(batch.id).run();
  try {
    await send(env, subscriber.email, JSON.parse(batch.message));
    const statements = [];
    for (let offset = 0; offset < keys.length; offset += 25) {
      const chunk = keys.slice(offset, offset + 25);
      statements.push(env.DB.prepare(`INSERT OR IGNORE INTO sent_matches (subscriber_id, match_key, sent_at) VALUES ${chunk.map(() => "(?, ?, ?)").join(", ")}`).bind(...chunk.flatMap((key) => [subscriber.id, key, Date.now()])));
    }
    statements.push(env.DB.prepare("UPDATE delivery_batches SET sent_at = ?, message = '{}', last_error = NULL WHERE id = ?").bind(Date.now(), batch.id));
    await env.DB.batch(statements);
    return true;
  } catch (error) {
    await env.DB.prepare("UPDATE delivery_batches SET last_error = ? WHERE id = ?").bind(error.message, batch.id).run();
    return false;
  }
}
__name(deliverBatch, "deliverBatch");
async function enqueue(env, subscriber, matches, checkedAt, welcome = false) {
  const manageLink = subscriber.email === env.PUBLIC_EDITOR_EMAIL ? managementUrl : await issueToken(env, subscriber.id);
  const batch = { id: crypto.randomUUID(), message: JSON.stringify(formatPersonalEmail(JSON.parse(subscriber.rules), matches, manageLink, checkedAt, welcome, Boolean(subscriber.paused))), match_keys: JSON.stringify(matches.map((match) => match.key)) };
  await env.DB.prepare("INSERT INTO delivery_batches (id, subscriber_id, message, match_keys, created_at) VALUES (?, ?, ?, ?, ?)").bind(batch.id, subscriber.id, batch.message, batch.match_keys, Date.now()).run();
  return deliverBatch(env, subscriber, batch);
}
__name(enqueue, "enqueue");
async function notifyStaleCourses(env, feed, now = /* @__PURE__ */ new Date()) {
  const stale = (feed.staleCourses || []).map((item) => item.course).sort();
  if (!stale.length || !pushConfigured(env) || inQuietHours(now)) return false;
  await env.DB.prepare("CREATE TABLE IF NOT EXISTS ops_notices (key TEXT PRIMARY KEY, value TEXT NOT NULL, sent_at INTEGER NOT NULL)").run();
  const previous = await env.DB.prepare("SELECT value, sent_at FROM ops_notices WHERE key = 'stale-courses'").first();
  if (previous && previous.value === JSON.stringify(stale) && now.getTime() - previous.sent_at < 864e5) return false;
  const devices = (await env.DB.prepare("SELECT push_devices.* FROM push_devices JOIN subscribers ON subscribers.id = push_devices.subscriber_id WHERE subscribers.email = ?").bind(env.PUBLIC_EDITOR_EMAIL || "").all()).results;
  if (!devices.length) return false;
  const names = stale.map((course) => course.replace(/ (Golf|Country) (Club|Course).*$/, "")).join(", ");
  const notice = { title: "Golf With Jim: courses not updating", body: `${names} ${stale.length === 1 ? "has" : "have"} not updated for over a day. Their prices may be out of date.`, tag: "golf-stale-courses", url: "./" };
  for (const device of devices) await sendPush(env, JSON.parse(device.subscription), notice).catch(() => null);
  await env.DB.prepare("INSERT INTO ops_notices (key, value, sent_at) VALUES ('stale-courses', ?, ?) ON CONFLICT(key) DO UPDATE SET value=excluded.value, sent_at=excluded.sent_at").bind(JSON.stringify(stale), now.getTime()).run();
  return true;
}
__name(notifyStaleCourses, "notifyStaleCourses");
async function checkAlerts(env) {
  await flushSignupEmails(env);
  const emailEnabled = env.EMAIL_DELIVERY_ENABLED !== "false" && env.EMAIL_RELAY_SECRET && env.EMAIL_RELAY_URL;
  if (!emailEnabled && !pushConfigured(env)) return { configured: false, sent: 0 };
  const owner = crypto.randomUUID();
  const lock = await env.DB.prepare("INSERT INTO job_lock (id, owner, expires_at) VALUES (1, ?, ?) ON CONFLICT(id) DO UPDATE SET owner=excluded.owner, expires_at=excluded.expires_at WHERE job_lock.expires_at < ?").bind(owner, Date.now() + 6e5, Date.now()).run();
  if (!lock.meta.changes) return { busy: true, sent: 0 };
  let sent = 0;
  try {
    let feed = await getFeed();
    try {
      feed = await recordPrices(env, feed);
    } catch (error) {
      console.error("Price history capture failed", error.message);
      feed = { ...feed, teeTimes: qualifyDeals(feed.teeTimes, [], Date.now(), feed.sourceChecks || []) };
    }
    const subscribers = emailEnabled ? (await env.DB.prepare("SELECT * FROM subscribers WHERE paused = 0").all()).results : [];
    for (const subscriber of subscribers) {
      const pending = await env.DB.prepare("SELECT * FROM delivery_batches WHERE subscriber_id = ? AND sent_at IS NULL ORDER BY created_at LIMIT 1").bind(subscriber.id).first();
      if (pending) {
        const keys = JSON.parse(pending.match_keys);
        const stillMatching = new Set(selectMatches(feed, JSON.parse(subscriber.rules), /* @__PURE__ */ new Set()).map((match) => match.key));
        if (pending.attempts >= 3 || Date.now() - pending.created_at > 864e5 || keys.some((key) => !stillMatching.has(key))) {
          await env.DB.prepare("UPDATE delivery_batches SET sent_at = -1, message = '{}' WHERE id = ?").bind(pending.id).run();
        } else if (await deliverBatch(env, subscriber, pending)) sent++;
        continue;
      }
      const seen = new Set((await env.DB.prepare("SELECT match_key FROM sent_matches WHERE subscriber_id = ?").bind(subscriber.id).all()).results.map((row) => row.match_key));
      const rules = validateAlerts(JSON.parse(subscriber.rules), courseNames(feed));
      const matches = selectMatches(feed, rules, seen).slice(0, 100);
      if (matches.length && await enqueue(env, subscriber, matches, feed.checkedAt)) sent++;
    }
    await env.DB.prepare("DELETE FROM access_tokens WHERE expires_at < ?").bind(Date.now()).run();
    await env.DB.prepare("DELETE FROM link_requests WHERE created_at < ?").bind(Date.now() - 2 * 864e5).run();
    await env.DB.prepare("DELETE FROM sent_matches WHERE sent_at < ?").bind(Date.now() - 90 * 864e5).run();
    const push = await checkPushAlerts(env, feed, selectMatches);
    const staleNotice = await notifyStaleCourses(env, feed).catch((error) => {
      console.error("Stale-course notice failed", error.message);
      return false;
    });
    return { configured: true, sent, pushSent: push.sent, pushFailed: push.failed, staleNotice };
  } finally {
    await env.DB.prepare("DELETE FROM job_lock WHERE id = 1 AND owner = ?").bind(owner).run();
  }
}
__name(checkAlerts, "checkAlerts");
var worker_default = {
  async scheduled(event, env, context) {
    context.waitUntil(checkAlerts(env));
  },
  async fetch(request, env, context) {
    const url = new URL(request.url);
    if (request.method === "OPTIONS") return json(null, 204);
    if (url.pathname === "/health") return json({ ok: true, emailConfigured: Boolean(env.EMAIL_RELAY_URL && env.EMAIL_RELAY_SECRET), emailEnabled: env.EMAIL_DELIVERY_ENABLED !== "false", pushConfigured: pushConfigured(env), signupEmailConfigured: signupEmailConfigured(env) });
    const origin = request.headers.get("Origin");
    if (origin && origin !== siteOrigin) return json({ error: "Origin not allowed." }, 403);
    if (["/prices", "/prices/current"].includes(url.pathname) && request.method === "GET") {
      try {
        return json(await priceRequest(env, url));
      } catch {
        return json({ error: "Price history is temporarily unavailable." }, 503);
      }
    }
    if (url.pathname.startsWith("/push/")) {
      try {
        const result = await pushRequest(request, env, url.pathname);
        if (result?.newDevice) context.waitUntil(flushSignupEmails(env));
        return result ? json(result) : json({ error: "Not found." }, 404);
      } catch (error) {
        return json({ error: error.message || "Notification request failed." }, 400);
      }
    }
    if (url.pathname === "/request-link" && request.method === "POST") {
      if (env.EMAIL_DELIVERY_ENABLED === "false") return json({ error: "Email delivery is disabled. Open Alerts on the website." }, 409);
      if (!request.headers.get("Content-Type")?.startsWith("application/json")) return json({ error: "JSON required." }, 415);
      const body = await request.text();
      if (body.length > 512) return json({ error: "Request too large." }, 413);
      let email;
      try {
        email = JSON.parse(body).email?.trim().toLowerCase();
      } catch {
        return json({ error: "Invalid request." }, 400);
      }
      if (typeof email !== "string" || email.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return json({ error: "Enter a valid email address." }, 400);
      const day = Math.floor(Date.now() / 864e5);
      const keys = [`email:${await tokenDigest(email)}:${day}`, `ip:${await tokenDigest(request.headers.get("CF-Connecting-IP") || "unknown")}:${day}`];
      const limits = await env.DB.batch(keys.map((key, index) => env.DB.prepare("INSERT INTO link_requests (bucket, created_at) VALUES (?, ?) ON CONFLICT(bucket) DO UPDATE SET requests=requests+1 WHERE requests < ?").bind(key, Date.now(), index === 0 ? 3 : 10)));
      if (limits.every((result) => result.meta.changes) && env.EMAIL_RELAY_SECRET) context.waitUntil((async () => {
        const subscriber2 = await env.DB.prepare("SELECT * FROM subscribers WHERE email = ?").bind(email).first();
        if (!subscriber2) return;
        const manageLink = await issueToken(env, subscriber2.id);
        const message = formatPersonalEmail(JSON.parse(subscriber2.rules), [], manageLink, (/* @__PURE__ */ new Date()).toISOString(), true, Boolean(subscriber2.paused));
        await send(env, email, message);
      })());
      return json({ ok: true, message: "If this address has saved alerts, a new management link will be emailed. Limit: three requests per day." }, 202);
    }
    const bearer = request.headers.get("Authorization")?.replace(/^Bearer /, "") || "";
    if (url.pathname.startsWith("/admin/")) {
      if (!env.ADMIN_SECRET || await tokenDigest(bearer) !== await tokenDigest(env.ADMIN_SECRET)) return json({ error: "Unauthorized." }, 401);
      try {
        if (request.method === "POST" && url.pathname === "/admin/check") return json(await checkAlerts(env));
        if (request.method === "POST" && url.pathname === "/admin/enroll") {
          if (env.EMAIL_DELIVERY_ENABLED === "false" || !env.EMAIL_RELAY_SECRET || !env.EMAIL_RELAY_URL) return json({ error: "Email enrollment is disabled." }, 503);
          const { email } = await request.json();
          if (typeof email !== "string" || email.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return json({ error: "Invalid email." }, 400);
          const existing = await env.DB.prepare("SELECT * FROM subscribers WHERE email = ?").bind(email.toLowerCase()).first();
          if (existing) return json({ ok: true, alreadyEnrolled: true });
          const subscriber2 = { id: crypto.randomUUID(), email: email.toLowerCase(), rules: JSON.stringify(defaultAlerts), paused: 0, version: 1 };
          await env.DB.prepare("INSERT INTO subscribers (id, email, rules, created_at) VALUES (?, ?, ?, ?)").bind(subscriber2.id, subscriber2.email, subscriber2.rules, Date.now()).run();
          const delivered = await enqueue(env, subscriber2, [], (/* @__PURE__ */ new Date()).toISOString(), true);
          return json({ ok: true, enrolled: true, welcomeDelivered: delivered });
        }
      } catch {
        return json({ error: "Alert operation failed. Check private delivery status." }, 503);
      }
      return json({ error: "Not found." }, 404);
    }
    if (url.pathname !== "/preferences" || !["GET", "PUT"].includes(request.method)) return json({ error: "Not found." }, 404);
    const publicEditor = !bearer && Boolean(env.PUBLIC_EDITOR_EMAIL);
    if (!publicEditor && !/^[a-f0-9]{64}$/.test(bearer)) return json({ error: "Open the private link in your latest alert email." }, 401);
    const subscriber = publicEditor ? await env.DB.prepare("SELECT * FROM subscribers WHERE email = ?").bind(env.PUBLIC_EDITOR_EMAIL).first() : await env.DB.prepare("SELECT subscribers.* FROM subscribers JOIN access_tokens ON subscribers.id=access_tokens.subscriber_id WHERE access_tokens.digest = ? AND access_tokens.expires_at > ?").bind(await tokenDigest(bearer), Date.now()).first();
    if (!subscriber) return json({ error: "This link is invalid or expired. Use a newer alert email." }, 401);
    try {
      const feed = await getFeed();
      const courses = courseNames(feed);
      if (request.method === "GET") return json({ email: subscriber.email, rules: JSON.parse(subscriber.rules), paused: Boolean(subscriber.paused), version: subscriber.version, savedAt: subscriber.updated_at, courses, courseGroups: alertCourseGroups });
      if (!request.headers.get("Content-Type")?.startsWith("application/json")) return json({ error: "JSON required." }, 415);
      const body = await request.text();
      if (body.length > 24e3) return json({ error: "Request too large." }, 413);
      const payload = JSON.parse(body);
      if (typeof payload.paused !== "boolean" || !Number.isInteger(payload.version)) return json({ error: "Invalid preferences." }, 400);
      const rules = validateAlerts(payload.rules, courses);
      const savedAt = Date.now();
      const result = await env.DB.prepare("UPDATE subscribers SET rules=?, paused=?, updated_at=?, version=version+1 WHERE id=? AND version=?").bind(JSON.stringify(rules), Number(payload.paused), savedAt, subscriber.id, payload.version).run();
      if (!result.meta.changes) return json({ error: "Not saved: alerts changed in another tab. Reload this page before editing again." }, 409);
      await env.DB.prepare("DELETE FROM delivery_batches WHERE subscriber_id = ? AND sent_at IS NULL").bind(subscriber.id).run();
      return json({ ok: true, version: payload.version + 1, savedAt });
    } catch (error) {
      return json({ error: error.message || "Unable to load preferences." }, 400);
    }
  }
};
export {
  checkAlerts,
  worker_default as default,
  formatPersonalEmail,
  notifyStaleCourses,
  selectMatches,
  tokenDigest
};
//# sourceMappingURL=worker.js.map
