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
