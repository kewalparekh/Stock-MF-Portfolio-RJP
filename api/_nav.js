// Live mutual fund NAVs from AMFI's daily NAV file (free, official).
// File lines look like: schemeCode;ISIN;ISIN;schemeName;NAV;date
// The whole file is downloaded once and cached for 1 hour.

const NAV_URL = "https://portal.amfiindia.com/spages/NAVAll.txt";
const CACHE_MS = 60 * 60 * 1000;
const TIMEOUT_MS = 10000;
let cache = { at: 0, map: null };

// Each record: schemeCode;ISIN;ISIN;schemeName;plan;option;NAV;date
// Matched per line, so headings and the header row can't pull in fields from the next line.
const RECORD = /(\d+);([^;\r\n]*);([^;\r\n]*);([^;\r\n]*);([^;\r\n]*);([^;\r\n]*);([\d.]+);(\d{1,2}-[A-Za-z]{3}-\d{4})/g;

function parseNavText(text) {
  const map = new Map();
  for (const m of text.matchAll(RECORD)) {
    const nav = Number(m[7]);
    if (!Number.isFinite(nav) || nav <= 0) continue;
    map.set(m[1], { nav, date: m[8] });
  }
  return map;
}

async function loadNavMap() {
  if (cache.map && Date.now() - cache.at < CACHE_MS) return cache.map;

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);
  try {
    const res = await fetch(NAV_URL, {
      headers: { "User-Agent": "Mozilla/5.0 (compatible; portfolio-tracker/1.0)" },
      signal: controller.signal
    });
    if (!res.ok) {
      console.error(`AMFI NAV file HTTP ${res.status}`);
      return cache.map;
    }
    const text = await res.text();
    const map = parseNavText(text);
    console.log(`AMFI NAV file loaded: ${map.size} schemes`);
    if (map.size === 0) {
      console.log(`AMFI response (${text.length} chars, content-type ${res.headers.get("content-type")}): ${text.slice(0, 300).replace(/\s+/g, " ")}`);
    }
    cache = { at: Date.now(), map };
    return map;
  } catch (error) {
    console.error("AMFI NAV fetch failed:", error.name === "AbortError" ? "timeout" : error.message);
    return cache.map;
  } finally {
    clearTimeout(timer);
  }
}

// Sets each fund's price (NAV) and NAV date from AMFI. Funds without a match keep sheet values.
async function applyLiveNavs(funds) {
  const map = await loadNavMap();
  if (!map) return funds;
  for (const f of funds) {
    const row = map.get(String(f.schemeCode || "").trim());
    if (!row) {
      console.log(`AMFI: no NAV found for scheme ${f.schemeCode}`);
      continue;
    }
    f.price = row.nav;
    f.navDate = row.date;
    f.quoteSource = "amfi";
  }
  return funds;
}

module.exports = { applyLiveNavs, parseNavText };
