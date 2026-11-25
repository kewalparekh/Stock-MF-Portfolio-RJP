const { google } = require("googleapis");
const { yahooTicker, fetchQuote } = require("./_market");

// Runs once per trading day (see vercel.json). Writes the day's closing price
// from Yahoo into column J (Previous Close) of the Stocks tab. Rows without a
// quote keep their existing value.
module.exports = async function handler(req, res) {
  if (req.headers.authorization !== `Bearer ${process.env.CRON_SECRET}`) {
    return res.status(401).json({ error: "Unauthorized" });
  }
  try {
    const sheetId = process.env.GOOGLE_SHEET_ID;
    const credentials = JSON.parse(process.env.GOOGLE_SERVICE_ACCOUNT_JSON || "null");
    if (!sheetId || !credentials) return res.status(500).json({ error: "Missing Google Sheets variables." });

    const auth = new google.auth.GoogleAuth({ credentials, scopes: ["https://www.googleapis.com/auth/spreadsheets"] });
    const sheets = google.sheets({ version: "v4", auth });
    const read = await sheets.spreadsheets.values.get({ spreadsheetId: sheetId, range: "Stocks!A2:J" });
    const rows = read.data.values || [];

    let updated = 0;
    const closes = [];
    for (const r of rows) {
      const holding = { symbol: String(r[2] || "").trim(), exchange: String(r[3] || "").trim(), bseCode: String(r[4] || "").trim() };
      const ticker = yahooTicker(holding);
      const quote = ticker ? await fetchQuote(ticker) : null;
      if (quote && quote.price > 0) { closes.push([quote.price]); updated++; }
      else closes.push([r[9] ?? ""]);
    }

    if (rows.length) {
      await sheets.spreadsheets.values.update({
        spreadsheetId: sheetId,
        range: `Stocks!J2:J${rows.length + 1}`,
        valueInputOption: "USER_ENTERED",
        requestBody: { values: closes }
      });
    }
    return res.status(200).json({ ok: true, rows: rows.length, updated });
  } catch (error) {
    console.error("End-of-day close job failed:", error);
    return res.status(500).json({ error: "End-of-day job failed." });
  }
};
