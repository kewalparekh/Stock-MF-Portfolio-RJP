// Server-side live quotes from Yahoo Finance (unofficial endpoint).
// NSE symbols map to "<SYMBOL>.NS"; BSE scrip codes map to "<CODE>.BO".
// Results are cached in memory for a few minutes to limit upstream calls.

const CACHE_MS = 5 * 60 * 1000;
const TIMEOUT_MS = 4000;
const cache = new Map(); // key -> { at, quote }

function yahooTicker(holding) {
  const exchange = String(holding.exchange || "").toUpperCase();
  const symbol = String(holding.symbol || "").trim();
  const scrip = String(holding.bseCode || "").trim();
  if (["NASDAQ", "NYSE"].includes(exchange) && symbol) return symbol.toUpperCase();
  if (exchange === "BSE" && symbol && !/^\d+$/.test(symbol)) return `${symbol.toUpperCase()}.BO`;
  if (exchange === "BSE" && /^\d{6}$/.test(scrip || symbol)) return `${scrip || symbol}.BO`;
  if (symbol && !/^\d+$/.test(symbol)) return `${symbol}.NS`;
  if (/^\d{6}$/.test(scrip)) return `${scrip}.BO`;
  return null;
}

async function fetchQuote(ticker) {
  const cached = cache.get(ticker);
  if (cached && Date.now() - cached.at < CACHE_MS) return cached.quote;

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);
  try {
    const url = `https://query1.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(ticker)}?range=1d&interval=1d`;
    const res = await fetch(url, {
      headers: { "User-Agent": "Mozilla/5.0 (compatible; portfolio-tracker/1.0)" },
      signal: controller.signal
    });
    if (!res.ok) return null;
    const data = await res.json();
    const meta = data?.chart?.result?.[0]?.meta;
    const price = Number(meta?.regularMarketPrice);
    const previousClose = Number(meta?.chartPreviousClose ?? meta?.previousClose);
    if (!Number.isFinite(price) || price <= 0) return null;
    const quote = {
      price,
      previousClose: Number.isFinite(previousClose) && previousClose > 0 ? previousClose : null,
      marketTime: meta?.regularMarketTime ? new Date(meta.regularMarketTime * 1000).toISOString() : null
    };
    cache.set(ticker, { at: Date.now(), quote });
    return quote;
  } catch (error) {
    console.error(`Yahoo quote failed for ${ticker}:`, error.name === "AbortError" ? "timeout" : error.message);
    return null;
  } finally {
    clearTimeout(timer);
  }
}


const WEEK_CACHE_MS = 60 * 60 * 1000;
const weekCache = new Map(); // ticker -> { at, close }

// Returns the last daily close on or before 7 days ago, or null.
async function fetchWeekReference(ticker) {
  const cached = weekCache.get(ticker);
  if (cached && Date.now() - cached.at < WEEK_CACHE_MS) return cached.close;

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);
  try {
    const url = `https://query1.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(ticker)}?range=10d&interval=1d`;
    const res = await fetch(url, {
      headers: { "User-Agent": "Mozilla/5.0 (compatible; portfolio-tracker/1.0)" },
      signal: controller.signal
    });
    if (!res.ok) {
      console.error(`Yahoo weekly history HTTP ${res.status} for ${ticker}`);
      return null;
    }
    const data = await res.json();
    const result = data?.chart?.result?.[0];
    if (!result) console.error(`Yahoo weekly history returned no data for ${ticker}`);
    const times = result?.timestamp || [];
    const closes = result?.indicators?.quote?.[0]?.close || [];
    const cutoff = Date.now() / 1000 - 7 * 24 * 3600;
    let close = null;
    for (let i = 0; i < times.length; i++) {
      const c = Number(closes[i]);
      if (times[i] <= cutoff && Number.isFinite(c) && c > 0) close = c;
    }
    if (close !== null) weekCache.set(ticker, { at: Date.now(), close });
    else console.error(`No close on or before 7 days ago for ${ticker}`);
    return close;
  } catch (error) {
    console.error(`Yahoo weekly history failed for ${ticker}:`, error.name === "AbortError" ? "timeout" : error.message);
    return null;
  } finally {
    clearTimeout(timer);
  }
}

// Mutates the given stock holdings with live prices where available.
// Anything that fails keeps the value from the Google Sheet.
async function applyLiveQuotes(stocks) {
  const jobs = stocks.map(async h => {
    const ticker = yahooTicker(h);
    if (!ticker) return;
    const quote = await fetchQuote(ticker);
    if (!quote) return;
    h.price = quote.price;
    if (quote.previousClose) {
      h.daily = (quote.price - quote.previousClose) / quote.previousClose * 100;
      h.dayRef = quote.previousClose;
    }
    const weekRef = await fetchWeekReference(ticker);
    if (weekRef) {
      h.weekly = (quote.price - weekRef) / weekRef * 100;
      h.weekRef = weekRef;
    }
    h.quoteSource = "yahoo";
    h.quoteTime = quote.marketTime;
  });
  await Promise.all(jobs);
  return stocks;
}

module.exports = { applyLiveQuotes, yahooTicker, fetchQuote, fetchWeekReference };
