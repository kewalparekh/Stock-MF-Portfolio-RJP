// Mutual fund NAV history from mfapi.in (free, keyed by AMFI scheme code).
// Used to work out each fund's change on its latest NAV day and over the last 7 days.
// Response shape: { meta: {...}, data: [{ date: "DD-MM-YYYY", nav: "123.4567" }, ...] }, newest first.
// Each scheme's history is cached for 1 hour. Any failure leaves the fund's moves at 0.

const HISTORY_URL = "https://api.mfapi.in/mf/";
const CACHE_MS = 60 * 60 * 1000;
const TIMEOUT_MS = 6000;
const cache = new Map(); // schemeCode -> { at, history }

const MONTHS = { jan: 0, feb: 1, mar: 2, apr: 3, may: 4, jun: 5, jul: 6, aug: 7, sep: 8, oct: 9, nov: 10, dec: 11 };

// Accepts "11-12-2026" (mfapi) or "11-Dec-2026" (AMFI). Returns a UTC midnight timestamp in ms, or null.
function parseNavDate(value) {
  const m = String(value || "").trim().match(/^(\d{1,2})-([A-Za-z]{3}|\d{1,2})-(\d{4})$/);
  if (!m) return null;
  const month = /^\d+$/.test(m[2]) ? Number(m[2]) - 1 : MONTHS[m[2].toLowerCase()];
  if (month === undefined || month < 0 || month > 11) return null;
  return Date.UTC(Number(m[3]), month, Number(m[1]));
}

// Turns the API's data array into [{ t, nav }] sorted newest first, dropping bad rows.
function parseHistory(data) {
  const rows = Array.isArray(data?.data) ? data.data : [];
  return rows
    .map(r => ({ t: parseNavDate(r?.date), nav: Number(r?.nav) }))
    .filter(r => r.t !== null && Number.isFinite(r.nav) && r.nav > 0)
    .sort((a, b) => b.t - a.t);
}

async function fetchHistory(schemeCode) {
  const cached = cache.get(schemeCode);
  if (cached && Date.now() - cached.at < CACHE_MS) return cached.history;

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);
  try {
    const res = await fetch(HISTORY_URL + encodeURIComponent(schemeCode), {
      headers: { "User-Agent": "Mozilla/5.0 (compatible; portfolio-tracker/1.0)" },
      signal: controller.signal
    });
    if (!res.ok) {
      console.error(`mfapi NAV history HTTP ${res.status} for scheme ${schemeCode}`);
      return cached ? cached.history : null;
    }
    const history = parseHistory(await res.json());
    if (!history.length) {
      console.error(`mfapi returned no NAV history for scheme ${schemeCode}`);
      return cached ? cached.history : null;
    }
    cache.set(schemeCode, { at: Date.now(), history });
    return history;
  } catch (error) {
    console.error(`mfapi NAV history failed for scheme ${schemeCode}:`, error.name === "AbortError" ? "timeout" : error.message);
    return cached ? cached.history : null;
  } finally {
    clearTimeout(timer);
  }
}

const DAY_MS = 24 * 3600 * 1000;

// Works out one fund's moves from its history. The fund's current NAV (from AMFI) is kept
// when it is at least as new as the history; otherwise the newest history NAV is used.
function applyHistory(fund, history) {
  if (!history || !history.length) return;
  let currentT = parseNavDate(fund.navDate);
  if (currentT === null || history[0].t > currentT || !(fund.price > 0)) {
    currentT = history[0].t;
    fund.price = history[0].nav;
    fund.navDate = new Date(currentT).toISOString().slice(0, 10).split("-").reverse().join("-");
  }
  // Previous NAV: the newest entry before the current NAV date.
  const prev = history.find(r => r.t < currentT);
  if (prev) {
    fund.dayRef = prev.nav;
    fund.daily = (fund.price - prev.nav) / prev.nav * 100;
  }
  // 7-day reference: the newest entry on or before 7 days before the current NAV date.
  const week = history.find(r => r.t <= currentT - 7 * DAY_MS);
  if (week) {
    fund.weekRef = week.nav;
    fund.weekly = (fund.price - week.nav) / week.nav * 100;
  }
}

async function applyNavHistory(funds) {
  await Promise.all(funds.map(async f => {
    const code = String(f.schemeCode || "").trim();
    if (!/^\d+$/.test(code)) return;
    applyHistory(f, await fetchHistory(code));
  }));
  return funds;
}

module.exports = { applyNavHistory, applyHistory, parseHistory, parseNavDate };
