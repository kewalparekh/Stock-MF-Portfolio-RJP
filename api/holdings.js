const { google } = require("googleapis");
const { requireAuth } = require("./_auth");

function number(value) {
  if (value === undefined || value === null || value === "") return 0;
  const parsed = Number(String(value).replace(/,/g, "").replace(/%$/, ""));
  return Number.isFinite(parsed) ? parsed : 0;
}
function text(value) { return value === undefined || value === null ? "" : String(value).trim(); }

module.exports = async function handler(req, res) {
  if (req.method !== "GET") return res.status(405).json({ error: "Method not allowed" });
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
      scopes: ["https://www.googleapis.com/auth/spreadsheets.readonly"]
    });
    const sheets = google.sheets({ version: "v4", auth });
    const result = await sheets.spreadsheets.values.batchGet({
      spreadsheetId: sheetId,
      ranges: ["Stocks!A1:L", "MF!A1:I"],
      valueRenderOption: "UNFORMATTED_VALUE"
    });
    const ranges = result.data.valueRanges || [];
    const stockRows = (ranges[0] && ranges[0].values || []).slice(1);
    const fundRows = (ranges[1] && ranges[1].values || []).slice(1);

    const stocks = stockRows.filter(row => row.some(cell => text(cell))).map((r, i) => {
      const previousClose = number(r[9]);
      const price = number(r[8]);
      const calculatedDaily = previousClose > 0 ? (price - previousClose) / previousClose * 100 : number(r[10]);
      return {
        id: text(r[0]) || `stock-row-${i + 2}`,
        type: "stock",
        name: text(r[1]),
        symbol: text(r[2]),
        exchange: text(r[3]),
        isin: text(r[5]),
        qty: number(r[6]),
        buy: number(r[7]),
        price,
        daily: calculatedDaily,
        weekly: 0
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
      navDate: text(r[8])
    })).filter(h => h.name);

    return res.status(200).json({ holdings: [...stocks, ...funds], fetchedAt: new Date().toISOString() });
  } catch (error) {
    console.error("Google Sheets API error:", error);
    return res.status(500).json({ error: "Unable to read the Google Sheet. Check the sheet tabs, headers, and Vercel credentials." });
  }
};
