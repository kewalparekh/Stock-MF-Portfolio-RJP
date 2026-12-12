# My Investment Tracker — PWA starter

A mobile-first, installable Progressive Web App for tracking Indian shares and mutual funds in INR.

## Included in this starter

- Responsive dashboard for phones and desktops
- Sample Indian stock and mutual fund holdings
- Stock portfolio today's and 7-day estimated movement
- Top daily gainer and loser based on entered daily percentages
- Quantity, average buy price, current price/NAV, invested value, current value and gain/loss
- Add, edit and delete holdings
- JSON export/import backup
- Local browser storage
- PWA manifest and service worker for install/offline app shell

## Run locally

You need a local web server (service workers do not work from `file://`).

With Python installed:
```bash
python -m http.server 8080
```
Then open http://localhost:8080

Or use VS Code Live Server.

## Deploy

This is a static site. Import the project into a new GitHub repository and deploy that repository with Vercel. No build command is needed; set the output directory to `.` if prompted. PWA installation requires HTTPS, which Vercel provides.

## Important limitations in Version 1

- Prices and daily/weekly percentage changes are manual demo inputs, not live market quotes.
- Data is saved in the current browser's local storage. It does not sync between devices and can be lost if browser data is cleared.
- There is no login or cloud database yet. Do not store sensitive account credentials or broker passwords here.
- AMFI NAV and NSE/BSE quote integrations need a suitable data source and server-side integration. Do not expose API secrets in browser JavaScript.
- The app uses sample quantities and prices. Replace them with the actual portfolio before relying on the totals.

## Next implementation phase

1. Create a private GitHub repository and deploy to Vercel.
2. Add Supabase authentication and database so parent and family access the same portfolio securely.
3. Connect licensed/reliable Indian equity quote data and AMFI NAV data.
4. Add quote timestamps, stale-data handling and historical price snapshots for accurate 7-day performance.


## Single-user password login (Vercel)

This version adds a password gate backed by Vercel serverless functions. The password is never embedded in browser JavaScript and the session cookie is HttpOnly, Secure, and SameSite=Strict. Sessions expire after 7 days.

Add these environment variables in Vercel → Project → Settings → Environment Variables:

- `APP_PASSWORD`: choose a long, unique password (prefer 16+ characters).
- `SESSION_SECRET`: a random secret of at least 32 bytes. Generate one locally with `openssl rand -base64 48`.
- Keep the existing `GOOGLE_SERVICE_ACCOUNT_JSON` and `GOOGLE_SHEET_ID` variables.

Apply them to Production (and Preview/Development only if needed), save, then redeploy. Do not put secrets in GitHub or in frontend files.

Important: this change adds the login screen and authentication endpoints only. The Google Sheets read/write API is a separate next step; every future data endpoint must call `requireAuth` from `api/_auth.js` before accessing Google credentials or spreadsheet data. The current portfolio data still uses browser localStorage until that integration is completed.


## Google Sheets read connection (Version 1.1)

The authenticated dashboard now reads holdings from the `Stocks` and `MF` tabs using the Google Sheets API. The spreadsheet remains the source of truth for this read-only stage. App edits are not yet written back to the spreadsheet.

Required Vercel environment variables (Production):
- `GOOGLE_SHEET_ID`
- `GOOGLE_SERVICE_ACCOUNT_JSON` (the full service-account JSON key as one environment-variable value)
- `APP_PASSWORD`
- `SESSION_SECRET`

The spreadsheet tabs must be named exactly `Stocks` and `MF`, with the column headers in row 1 matching the setup instructions. Deploy after adding/replacing these files.

Current price/NAV and previous close values may be left blank; blank values are displayed as zero until a market-data feed is added. Weekly change is not calculated in this stage.


## Google Sheets two-way sync (Version 1.2)
The authenticated `/api/holdings` endpoint accepts `PUT` to save app holdings back to the `Stocks` and `MF` tabs. The service account must retain Editor access to the spreadsheet. Existing market-data columns are preserved for matching IDs. This sync manages one row per holding, not a transaction ledger.


## Live stock prices via Yahoo Finance (Version 1.3)
`GET /api/holdings` now fetches live NSE prices for stock rows through `api/_market.js`. The symbol (column C) is used as `<SYMBOL>.NS`. If a row has exchange `BSE` and a 6-digit scrip code, `<CODE>.BO` is used. Quotes are cached for 5 minutes. If Yahoo is unavailable, the sheet value is shown instead. This uses an unofficial Yahoo endpoint, which may change or rate-limit requests without notice. Mutual fund NAVs are not yet live.

NASDAQ and NYSE stocks: set the exchange column to `NASDAQ` or `NYSE` and the symbol to the plain ticker (for example `NVDA`). Prices are returned in USD.

BSE-only stocks: put the 6-digit BSE scrip code in column E of the `Stocks` tab (leave the symbol blank). The app requests `<code>.BO` from Yahoo.

## Sheet columns and end-of-day close
The `Stocks` tab uses columns A to J: ID, Company Name, Symbol, Exchange, BSE Scrip Code, ISIN, Quantity, Average Buy Price, Current Price, Previous Close. The old "Change %" and "Price Updated At" columns are no longer used and can be deleted.

`api/eod-close.js` runs at 4:15 PM IST on weekdays (vercel.json cron) and writes each stock's closing price from Yahoo into Previous Close. During the session, if Yahoo fails, the dashboard uses Previous Close and Current Price from the sheet to calculate today's move.

Set a `CRON_SECRET` environment variable in Vercel. Vercel sends it automatically with cron requests. The Hobby plan allows only one cron run per day; if deployment fails on a weekday-only schedule, change the schedule to `45 10 * * *`.

## 7-day move
For stocks with a Yahoo quote, the 7-day move compares the current price with the last daily close on or before 7 days ago. It is calculated on the server and cached for an hour. Mutual funds still show 0.

BSE stocks with a text symbol: put the BSE symbol (for example `MKTCREAT`) in column C and `BSE` in column D. The app requests `MKTCREAT.BO`.

## Mutual fund NAVs
Mutual fund rows use the AMFI scheme code in column C of the `MF` tab. The app downloads AMFI's daily NAV file (portal.amfiindia.com/spages/NAVAll.txt), caches it for an hour, and sets the NAV and NAV date from it. AMFI publishes NAVs once per business day, usually in the evening, so the value is the latest official NAV, not an intraday price. Today's move and 7-day move for funds still show 0; they need stored previous NAVs.

## Mutual fund daily and 7-day moves (experiment branch)
The Market Snapshot now has All / Stocks / Mutual funds views. Fund moves use NAV history from mfapi.in (`api/_navHistory.js`), looked up by the AMFI scheme code in column C of the `MF` tab and cached for an hour. Today's change for a fund is its latest published NAV against the previous NAV; the 7-day move compares the latest NAV with the last NAV on or before 7 days earlier. If mfapi.in is unavailable, fund moves show 0 and everything else still works. No new environment variables are needed.
