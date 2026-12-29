// Which aerial photo each course shows. "Summer" is the USDA's 2025 leaf-on survey, saved with the site (photos/<course>/<level>/<x>_<y>.avif);
// the other choice is Esri's World Imagery, streamed live. photos.json lists both dates per course: { slug: [summer or null, Esri] }.
export const slugOf = c => c.replace(/[^a-z0-9]+/gi, "_");
export const esriTile = (z, x, y) => `https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/${z}/${y}/${x}`;
const KEY = "golfPhotos";
export const wantsSummer = () => { try { return localStorage.getItem(KEY) !== "other"; } catch { return true; } };
export const choosePhotos = summer => { try { localStorage.setItem(KEY, summer ? "summer" : "other"); } catch {} };

const canShow = new Promise(done => { const i = new Image(); i.onload = () => done(i.width === 2); i.onerror = () => done(false);
  i.src = "data:image/avif;base64,AAAAIGZ0eXBhdmlmAAAAAGF2aWZtaWYxbWlhZk1BMUIAAADrbWV0YQAAAAAAAAAhaGRscgAAAAAAAAAAcGljdAAAAAAAAAAAAAAAAAAAAAAOcGl0bQAAAAAAAQAAAB5pbG9jAAAAAEQAAAEAAQAAAAEAAAETAAAAJAAAAChpaW5mAAAAAAABAAAAGmluZmUCAAAAAAEAAGF2MDFDb2xvcgAAAABqaXBycAAAAEtpcGNvAAAAFGlzcGUAAAAAAAAAAgAAAAIAAAAQcGl4aQAAAAADCAgIAAAADGF2MUOBAAwAAAAAE2NvbHJuY2x4AAEADQAGgAAAABdpcG1hAAAAAAAAAAEAAQQBAoMEAAAALG1kYXQSAAoIGAA2iAhoNCAyFhxHh4Xd0000wsAAAJA1jjx+49rWNSA="; });
let datesP = null; const setP = new Map();
const dates = () => datesP ||= fetch("photos.json", { cache: "no-cache" }).then(r => r.json()).catch(() => ({}));
const pretty = d => { if (!d) return null; const m = Number(d.slice(5, 7)); return { season: m === 12 || m < 4 ? "Winter" : m < 6 ? "Spring" : m < 9 ? "Summer" : "Fall", when: new Date(`${d}T12:00`).toLocaleDateString("en-US", { month: "short", year: "numeric" }) }; };
export async function photoDates(course) { const [s, e] = (await dates())[slugOf(course)] || []; return { summer: (await canShow) ? pretty(s) : null, other: pretty(e) }; }

// The saved summer tiles for a course: url(level, x, y), or null where there isn't one. Null when the course has no summer photo.
export function summerSet(course) {
  const slug = slugOf(course);
  if (!setP.has(slug)) setP.set(slug, (async () => {
    if (!(await canShow) || !(await dates())[slug]?.[0]) return null;
    const r = await fetch(`photos/${slug}/t.json`); if (!r.ok) return null;
    const m = await r.json(), close = new Set(m.t);
    const has = (z, x, y) => z === 18 ? close.has(`${x}_${y}`) : Boolean(m.r[z]) && x >= m.r[z][0] && x < m.r[z][2] && y >= m.r[z][1] && y < m.r[z][3];
    return { has, url: (z, x, y) => has(z, x, y) ? `photos/${slug}/${z}/${x}_${y}.avif` : null };
  })().catch(() => null));
  return setP.get(slug);
}
// Leaflet layers for the summer photo: wide and soft underneath, sharp around the holes on top.
export function summerLayers(L, set) {
  const sharp = (window.devicePixelRatio || 1) > 1 ? 1 : 0;
  return [15, 16, 17, 18].map(level => {
    const lay = L.tileLayer("", { tileSize: 512, zoomOffset: -1, minNativeZoom: level + 1, maxNativeZoom: level + 1, minZoom: level === 15 ? 0 : level + 1 - sharp, maxZoom: 22, zIndex: level });
    const ok = lay._isValidTile; lay._isValidTile = function (c) { return set.has(level, c.x, c.y) && ok.call(this, c); };
    lay.getTileUrl = c => set.url(level, c.x, c.y);
    return lay;
  });
}
// Esri has sharp imagery to zoom 19 in most of the US but only to 17-18 in some places (Costa Rica, Mexico...).
// Past that it sends a small grey "Map data not yet available" tile, so find the deepest real zoom for each course.
const nativeP = new Map();
export function nativeZoom(course, lat, lon) {
  if (!nativeP.has(course)) nativeP.set(course, (async () => {
    const n = z => 2 ** z, r = lat * Math.PI / 180;
    for (const z of [19, 18, 17]) { try { const b = await (await fetch(esriTile(z, Math.floor((lon + 180) / 360 * n(z)), Math.floor((1 - Math.log(Math.tan(r) + 1 / Math.cos(r)) / Math.PI) / 2 * n(z))))).blob(); if (b.size > 4000) return z; } catch { return 19; } }
    return 16;
  })());
  return nativeP.get(course);
}
