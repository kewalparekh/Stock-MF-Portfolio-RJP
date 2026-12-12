const { google } = require("googleapis");
const { requireAuth } = require("./_auth");
const { applyLiveQuotes } = require("./_market");
const { applyLiveNavs } = require("./_nav");
const { applyNavHistory } = require("./_navHistory");

function number(value) {
  if (value === undefined || value === null || value === "") return 0;
  const parsed = Number(String(value).replace(/,/g, "").replace(/%$/, ""));
  return Number.isFinite(parsed) ? parsed : 0;
}
function text(value) { return value === undefined || value === null ? "" : String(value).trim(); }

module.exports = async function handler(req, res) {
  if (!["GET", "PUT"].includes(req.method)) return res.status(405).json({ error: "Method not allowed" });
  if (!requireAuth(req, res)) return;

  try {
    const sheetId = process.env.GOOGLE_SHEET_ID;
    const rawCredentials = process.env.GOOGLE_SERVICE_ACCOUNT_JSON;
    if (!sheetId || !rawCredentials) {
      return res.status(500).json({ error: "Google Sheets environment variables are missing." });
    }

    const credentials = JSON.parse(rawCredentials);
    const auth = new google.auth.GoogleAuth({
      credentials,
      scopes: ["https://www.googleapis.com/auth/spreadsheets"]
    });
    const sheets = google.sheets({ version: "v4", auth });
    const result = await sheets.spreadsheets.values.batchGet({
      spreadsheetId: sheetId,
      ranges: ["Stocks!A1:J", "MF!A1:I"],
      valueRenderOption: "UNFORMATTED_VALUE"
    });
    const ranges = result.data.valueRanges || [];
    const allStockRows = (ranges[0] && ranges[0].values || []);
    const allFundRows = (ranges[1] && ranges[1].values || []);
    if (req.method === "PUT") {
      const incoming = req.body && req.body.holdings;
      if (!Array.isArray(incoming) || incoming.length > 1000) return res.status(400).json({ error: "Invalid holdings list." });
      const valid = incoming.filter(h => h && ["stock", "fund"].includes(h.type) && text(h.id) && text(h.name) && Number(h.qty) >= 0 && Number.isFinite(Number(h.qty)) && Number.isFinite(Number(h.buy)));
      if (valid.length !== incoming.length) return res.status(400).json({ error: "One or more holdings have invalid fields." });
      const oldStocks = new Map(allStockRows.slice(1).map(r => [text(r[0]), r]));
      const oldFunds = new Map(allFundRows.slice(1).map(r => [text(r[0]), r]));
      const stockValues = valid.filter(h => h.type === "stock").map(h => {
        const old = oldStocks.get(text(h.id)) || [];
        return [h.id, h.name, h.symbol || "", old[3] || h.exchange || "", old[4] || "", old[5] || h.isin || "", h.qty, h.buy, old[8] ?? h.price ?? "", old[9] ?? ""];
      });
      const fundValues = valid.filter(h => h.type === "fund").map(h => {
        const old = oldFunds.get(text(h.id)) || [];
        const symbolParts = (h.symbol || "").split(" ");
        return [h.id, h.name, old[2] || h.schemeCode || "", old[3] || symbolParts[0] || "", old[4] || symbolParts.slice(1).join(" ") || "", h.qty, h.buy, old[7] ?? h.price ?? "", old[8] ?? h.navDate ?? ""];
      });
      await sheets.spreadsheets.values.batchClear({ spreadsheetId: sheetId, requestBody: { ranges: ["Stocks!A2:J", "MF!A2:I"] } });
      const data = [];
      if (stockValues.length) data.push({ range: "Stocks!A2:J" + (stockValues.length + 1), values: stockValues });
      if (fundValues.length) data.push({ range: "MF!A2:I" + (fundValues.length + 1), values: fundValues });
      if (data.length) await sheets.spreadsheets.values.batchUpdate({ spreadsheetId: sheetId, requestBody: { valueInputOption: "USER_ENTERED", data } });
      return res.status(200).json({ ok: true, saved: valid.length });
    }
    const stockRows = allStockRows.slice(1);
    const fundRows = allFundRows.slice(1);

    const stocks = stockRows.filter(row => row.some(cell => text(cell))).map((r, i) => {
      const previousClose = number(r[9]);
      const price = number(r[8]);
      const calculatedDaily = previousClose > 0 ? (price - previousClose) / previousClose * 100 : 0;
      return {
        id: text(r[0]) || `stock-row-${i + 2}`,
        type: "stock",
        name: text(r[1]),
        symbol: text(r[2]),
        exchange: text(r[3]),
        bseCode: text(r[4]),
        isin: text(r[5]),
        qty: number(r[6]),
        buy: number(r[7]),
        price,
        daily: calculatedDaily,
        weekly: 0,
        dayRef: previousClose > 0 ? previousClose : null,
        weekRef: null
      };
    }).filter(h => h.name);

    const funds = fundRows.filter(row => row.some(cell => text(cell))).map((r, i) => ({
      id: text(r[0]) || `fund-row-${i + 2}`,
      type: "fund",
      name: text(r[1]),
      symbol: [text(r[3]), text(r[4])].filter(Boolean).join(" "),
      schemeCode: text(r[2]),
      qty: number(r[5]),
      buy: number(r[6]),
      price: number(r[7]),
      daily: 0,
      weekly: 0,
      navDate: text(r[8]),
      dayRef: null,
      weekRef: null
    })).filter(h => h.name);

    // Stock quotes and fund NAVs are fetched in parallel. Fund moves need the latest NAV first.
    await Promise.all([
      applyLiveQuotes(stocks),
      applyLiveNavs(funds).then(() => applyNavHistory(funds))
    ]);

    return res.status(200).json({ holdings: [...stocks, ...funds], fetchedAt: new Date().toISOString() });
  } catch (error) {
    console.error("Google Sheets API error:", error);
    return res.status(500).json({ error: "Unable to read the Google Sheet. Check the sheet tabs, headers, and Vercel credentials." });
  }
};
