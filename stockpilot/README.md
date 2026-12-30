# StockPilot

An AI co-pilot for e-commerce and dropshipping sellers, built as an Android app for Google Play with a Pro subscription.

**It runs without a server.** By default the app runs entirely on the phone: imports, forecasts, reorder dates, the weekly plan, supplier orders, trends, Product Check, instant answers and listing drafts. Running cost is about $0 a month apart from Google Play's cut of subscriptions. The server (`backend/`) is optional and adds accounts and the AI features (live web research, AI second opinions); see [Running costs](#running-costs).

| Dashboard | Weekly forecast | Product + stock plan | AI Weekly Plan |
|---|---|---|---|
| ![](docs/screenshots/dashboard.png) | ![](docs/screenshots/forecast.png) | ![](docs/screenshots/product.png) | ![](docs/screenshots/weekly-plan.png) |

*(Screenshots use the built-in demo store. The Weekly Plan text in the last one is a hand-written sample, because no AI key was available when the screenshots were taken.)*

## What it does

**1. Bring in sales from anywhere, without technical knowledge**
- Any CSV or Excel file with sales or stock can be picked, opened with StockPilot or shared to it. Sellers who don't have a file yet pick where they sell and get numbered, one-line steps showing where to click to download it.
- **Connections** (`mobile/src/lib/connect/`, on the phone only, no server): Shopify (their own Dev Dashboard app, GraphQL Admin API), WooCommerce (a Read key) and a linked Google Sheet or file URL update when the app opens. Keys stay in the phone's secure storage. Checked against simulated shops in `npm run test:import`, not yet against live ones.
- A seller's own data replaces the demo store, and every column can be changed before importing.
- Upload CSV, Amazon's tab-separated .txt, or Excel (every tab is read, so one workbook can hold both sales and stock).
- The app recognises the platform from the column names and works out which column is which. If a sheet is unfamiliar, Claude reads the column names; if that still isn't enough, the seller picks columns from plain questions ("Which column is the quantity sold?").
- Before anything is saved, it shows what it read in plain words ("We found 2,236 items sold across 7 products from 28 Apr to 26 Oct in your eBay file. 62 cancelled orders will be left out.").
- Cancelled and refunded orders are left out. Uploading the same file again doesn't double-count.
- Messy files are handled: Windows Excel CSVs, UTF-16 text exports, semicolons and decimal commas, column names in German, French, Spanish, Italian or Dutch, dates like "03-Oct-2026" or spreadsheet date numbers. Rows with a date in the future, a negative quantity (refunds) or an impossible quantity or price are left out and counted. Anything unusable (a photo, an empty file, headings with no rows, more than 250,000 rows) gets a plain-English message instead of an error.
- Uploads that are never confirmed are deleted after a day.
- Sales files don't contain stock, so afterwards the app asks for stock counts and cost per item on one simple screen.
- **Dummy files** for every platform live in [`docs/sample-data`](docs/sample-data); the app also has "Try a sample file" buttons.

**2. Inventory dashboard (no AI needed)**
- Revenue, **profit after selling fees**, orders and units for 7 and 30 days, with change vs the period before.
- Fees per platform start from typical rates and can be edited.
- Daily revenue chart, revenue by channel, stock value, and out-of-stock, running-low and not-selling lists. A to-do card appears when stock counts or costs are missing.

**3. Weekly demand forecast**
- For each product, several proven forecasting methods are fitted: smoothed average, damped trend, Theta, and "same weeks last year" when there's more than a year of history. Slow sellers use methods made for lumpy demand (Croston, TSB).
- Each method is **tested on that product's own past weeks**. The best three are blended, weighted by accuracy, and the seller sees the accuracy score and which methods were used.
- The likely range accounts for normal sales randomness. In testing, the real figure landed inside the range about 77% of the time (it aims for 80%).
- A sold-out week isn't treated as "no demand", so best sellers aren't under-forecast.
- Stock plan per product: run-out date, reorder now or not, and how many units to order (supplier lead time + 2 weeks + safety stock, minus stock already on order).
- **Restock budget**: the cash needed for the suggested orders.
- **Shopping calendar**: Black Friday, Christmas, Mother's Day and so on, worked out for each year.

How accurate is it? On 200+ simulated products, the forecasts were about 70% accurate week to week. That is close to the limit, because a lot of week-to-week variation in small-shop sales is pure chance. The blend's advantages are reliability across very different products, honest ranges, use of last year, and telling the seller how much to trust each number.

**4. Works without AI, for everyone**

Every screen works instantly with no AI request, on every plan. AI adds a second opinion where it helps.

| Feature | What the seller gets |
|---|---|
| **Ask StockPilot** (on the phone, no cloud AI) | Understands everyday questions about any product, family of similar products ("water bottles"), category, supplier, sales channel or period ("last month", "in October", "this week vs last week"), even with typos, and follows up ("and in September?"). Answers sales, profit, rankings, comparisons, *why* sales changed (which products, sell-outs, price changes, fewer vs smaller orders, seasonality), reorder and run-out dates, forecasts, and what-if pricing ("raise it 10%: +$89 a month; you could lose 13% of sales and still earn the same"). It also helps with decisions (what to advertise and how much to pay for ads, whether another channel would keep more per sale, the biggest costs) and explains the app itself ("how do I move to a new phone?"). Every answer says how it was worked out. Code: `mobile/src/local/brain/`; checked by `npm run test:brain` on every build. |
| **Profit leak finder** | Where money quietly slips away, in money per month: selling below cost after fees, thin margins, discounts left running, missed sales from sell-outs or stock that runs out before new stock can arrive, a channel that keeps less per sale, cash stuck in slow or excess stock, and products with no cost price. Each with the fix and a suggested price. Free shows the top 3; Pro shows them all. |
| **First-import reveal** | Right after the first sales are in: 3 to 5 facts from the seller's own numbers, one at a time (what they really kept, money leaking, what runs out next, what to advertise, next week). Facts that need costs or stock counts are left out until those are known. `mobile/src/local/brain/findings.ts`. |
| **Smart alerts** | What needs the seller today (sold out, order today, sudden drops or spikes in a product's sales, big shopping days coming), on Home and in Alerts. Optional phone notifications scheduled on the phone itself, with no server: a Monday digest and a reminder on the morning each supplier order is due. |
| **Weekly Plan** | A prioritised to-do list from the numbers: what to reorder and the **last day to order** so stock arrives before it runs out, what to push, what to clear (with a bundle partner and the lowest price that still covers cost and fees), and which big shopping event to prepare for. Shareable in one tap. |
| **Supplier orders** | Everything that needs reordering, grouped by supplier, with the order message written ("I'd like to place an order: 62 × …") and sent through the phone's share sheet (WhatsApp, email, text). Quantities can be changed. "I've ordered this" moves the order to **On the way** (no more reorder reminders for it, late deliveries are flagged), and "It arrived" adds it to the stock. |
| **Money report** | What's really left each month: sales minus platform fees, products, and the ads, shipping and other costs the seller types in. By channel, with a month-by-month chart. Free shows 2 months, Pro a year. |
| **Stock that updates itself** | Sales imported after a stock count come off that count, so nobody has to recount. A sale recorded by mistake can be undone. |
| **Try another price** | On every product: what a new price leaves per sale after cost and the product's real fee rate, and how many sales could be lost before earning less. |
| **Backup and restore** | One file with the whole store, saved through the share sheet, and restored on any phone. |
| **Your money makers** | 80/20 view: the few products that make most of the profit (after cost and fees), and any product that loses money. |
| **Bought together** | Pairs of products customers buy in the same order, more often than chance. Use them for bundles and cross-selling. |
| **Profit calculator** | Profit per sale after product cost, shipping and the platform's fee; the most you can spend on ads per sale; break-even ROAS; and the price for a 30% margin. |
| **Trends library** | Researched trending products for 9 niches (pets, kitchen, beauty, fitness, tech, jewelry, home decor, baby, car & outdoor) with momentum, competition, what the data shows, what to search for on supplier sites, and a source link. The seller's niche is matched automatically. "Add to my store" works here too. |

Seasonal entries (and the "next big season" card) carry an `until` date and disappear by themselves; the Coming up list of selling days is worked out on the phone. The trends library was researched on 27 Oct 2026 (`backend/app/trend_library.py`) and needs refreshing every month or two. Sales figures in it come from third-party trackers, which estimate, so the app presents them as signals to check.

**On-phone mode (the default).** A build without `EXPO_PUBLIC_API_URL` opens straight into on-phone mode: every screen above runs on the device, offline, with the data stored only on the phone. It uses the same engine as the web preview, which gives the same results as the server. With a server configured, sellers can choose "Start on this phone" or create an account.

Without a server, these also work on the phone, with no AI:
- **Product Check:** profit per sale after the platform's fee, shipping and ads; a go / test small / skip verdict; whether the product is in the trends list; rule and shipping red flags (batteries, cosmetics, children's products, trademarks…); a cheap test plan.
- **Ask StockPilot:** instant answers from the store's own numbers (what to reorder and by when, profit and best sellers, losing products, slow stock, this week vs last, the last 30 days, next week's forecast, fees, stock value, channels, bought together, any product by name).
- **Listing Writer:** a ready-to-edit draft built only from the seller's details, within the platform's title limit.
- **Trends updates:** the app downloads the latest list from `trends/trend-library.json` (the URL is set with `EXPO_PUBLIC_TRENDS_URL`), at most once a day, and keeps it for offline use. To update trends, edit `backend/app/trend_library.py` (with sources), run `python preview/build_preview.py` and push. No app release or server is needed.
- **Pro without a server:** the app asks Google Play (through RevenueCat) whether the phone's Google account has Pro. Plans are described under Free vs Pro below. Without a RevenueCat key (test builds), a Free/Pro switch replaces the payment buttons.

When a server is configured, the AI features appear as optional extras on the same screens.

**5. AI features (Claude)**

AI runs on StockPilot's own servers with StockPilot's API key, so sellers never need a Claude account.

| Feature | What the seller gets |
|---|---|
| **Weekly Plan: AI second opinion** | Claude searches the web for upcoming events, news and viral moments around the seller's products. It suggests bounded forecast adjustments (each with a reason and a source), then writes a prioritised to-do list: what to reorder and how many, what to promote, what to clear. The statistical forecast is always shown next to the adjusted one. |
| **Trends tab: live Trend Scout** | For the seller's exact niche, searches TikTok Shop, Amazon best-sellers, Google Trends and competitor stores for the seller's niche. Recommends 4–8 products with evidence, momentum, competition, prices, what to search for on supplier sites, and sources. **"Add to my store"** saves a product to an ideas list; "Start selling" moves it into the inventory. |
| **Product Check** | "Should I sell this?" Returns go / test small / skip, with demand, competition and margin scores, red flags and a cheap test plan. |
| **Ask StockPilot** | A chat that answers questions by looking up the seller's live data. |
| **Listing Writer** | Title, bullets, description, keywords and hashtags for Shopify, TikTok Shop, Amazon, eBay, Etsy or WooCommerce. |

**Models:**
- **Research and planning** (Weekly Plan, Trend Scout, Product Check) use `claude-fable-5-1`, Anthropic's most capable model. Set it with `CLAUDE_RESEARCH_MODEL`.
- **Everyday work** (chat, listings, reading spreadsheets) uses `claude-opus-5-5`. Set it with `CLAUDE_MODEL`.
- The research model costs about 2.5× as much per token, so check that the Pro AI cap fits the subscription price.
- All requests turn on Anthropic's server-side fallback (`fallbacks: "default"`), so a request a safety filter declines is retried on another model.

**Free vs Pro**
| | Free | Pro |
|---|---|---|
| Products tracked: forecasts, reorder dates, weekly plan, supplier orders (best sellers first) | 200 | 600 |
| Profit leak finder | Top 3 | All |
| Money report | 2 months | 1 year |
| Your money makers and Bought together | – | ✓ |
| Export orders, forecasts and stock to a spreadsheet | – | ✓ |
| Ask StockPilot, smart alerts, Monday digest, order tracking, backups | ✓ | ✓ |
| Imports, dashboard, trends, calculator, Product Check, listing drafts | ✓ | ✓ |
| AI requests a month (only with the server) | 3 | 400 |

- Products beyond the limit still import and show sales and stock; they just aren't forecast. Limits apply in the app (`mobile/src/local/api.ts`), the web preview and the server (`FREE_FORECAST_PRODUCTS`, `PRO_FORECAST_PRODUCTS`).
- Set the free AI allowance with `FREE_AI_CALLS_PER_MONTH`. The Pro AI cap is `PRO_AI_CALLS_PER_MONTH` in `backend/app/billing.py`.
- Launch paperwork (privacy policy, Play listing text, Data safety and content rating answers, subscription setup): [`docs/launch/`](docs/launch).

## How it's built

```
stockpilot/
├── backend/   Python FastAPI API
│   ├── app/importer.py         reads platform files; app/services_import.py saves them
│   ├── app/samples.py          dummy store generator (same layouts as real downloads)
│   ├── app/guides.py           step-by-step download instructions per platform
│   ├── app/forecasting.py      tested forecast blend, stock planning, shopping calendar
│   ├── app/fees.py             selling fees per channel
│   ├── app/insights.py         money makers (80/20), bought together, weekly to-do plan, profit calculator
│   ├── app/trend_library.py    researched trending products per niche (no AI)
│   ├── app/ai/                 weekly_brief, trend_scout, product_check, assistant, listing, column_mapper
│   └── tests/                  73 tests (importer on every sample file and on messy real-world files, forecasting, API, AI flows with Claude faked)
├── mobile/    Expo / React Native app (Android), Expo Router
│   ├── src/local/              on-phone mode: the shared engine answering the same API calls on the device
│   └── scripts/smoke-test.sh   taps through the installed APK on an emulator (used by CI)
├── preview/   self-contained web preview: the same importer and forecasting ported to JavaScript
└── docs/      screenshots, sample (dummy) files
```

`python preview/build_preview.py` also copies the engine and its tables into `mobile/src/local/generated/` for on-phone mode.

**The web preview** (`preview/`) runs the import, dashboard, forecasting, insights and trends library entirely in the browser, with no account and no AI needed. Its optional "Check with AI" buttons work when the page is opened inside Claude. It reuses the backend's tables, and `parity-check.js` confirms `engine.js` gives the same results as the Python code on every sample file and on the money makers, bundles and calculator:
```bash
python preview/build_preview.py && (cd preview && npm i xlsx@0.18.5 && node parity-check.js)
```

**Subscriptions** use Google Play Billing through RevenueCat. RevenueCat's webhook tells the backend when Pro starts or ends, so the server decides who has Pro.

## Run it locally

**Backend**
```bash
cd backend
python -m venv .venv && . .venv/bin/activate
pip install -r requirements-dev.txt
cp .env.example .env   # fill in ANTHROPIC_API_KEY and JWT_SECRET
set -a && . ./.env && set +a
uvicorn app.main:app --reload --port 8000
pytest                 # 73 tests, no API key needed
```

**App**
```bash
cd mobile
cp .env.example .env.local     # EXPO_PUBLIC_API_URL=http://10.0.2.2:8000 for the Android emulator
npm install
npx expo start
```
Sign up (or tap **Start on this phone**), tap **Import my sales**, pick a platform and **Try a sample file**.

**Android test build (APK).** `.github/workflows/stockpilot-android.yml` builds an APK on every push to the app, installs it on an Android 14 emulator, taps through the app (demo store, forecast, trends, supplier orders, weekly plan, Product Check, Ask, Listing Writer, sample import, a file picked through Android's file picker, reopening the app), and publishes it as a GitHub release (`stockpilot-test-N`) that can be downloaded straight to a phone. The test APK is signed with a debug key, so it is for testing only. The same workflow also builds the bundle for Google Play (`play-bundle` job) and checks the app against Google Play's rules (`mobile/scripts/play-check.sh`); see `docs/launch/play-store-listing.md`.

## Running costs

| Setup | What sellers get | Monthly cost |
|---|---|---|
| **No server** (default) | Everything except accounts and AI | About $0. Google Play keeps 15% of subscriptions, and RevenueCat is free up to about $2,500 a month in revenue. |
| **With the server** | Adds accounts, sync and the AI features | Hosting about $10–45 a month, plus AI per use: about $0.50–1.00 per research run (web search included) and $0.02–0.08 per chat or listing, at Anthropic's published prices. Lower the Pro AI cap (`PRO_AI_CALLS_PER_MONTH`, 400 today) and the free allowance before launch, so one heavy user can't cost more than they pay. |

## Web demo and iPhone

- **Web demo** for showing sellers: every build publishes the whole app to GitHub Pages (`gh-pages` branch), opening on the 554-product sample store with Pro unlocked: https://hammertime97.github.io/skipper-or-flappy-bird-in-vhdl/. Turn on once in Settings → Pages (Branch: gh-pages). Built with `EXPO_PUBLIC_DEMO=1`; it runs in the browser, so nothing is uploaded.
- **iPhone**: the same app. The "ios" job compiles it for the simulator and opens it on every build. Store steps and listing text: [`docs/launch/app-store-listing.md`](docs/launch/app-store-listing.md).

## Launching on Google Play: checklist

The server is optional: to launch without it, skip step 1 and leave `EXPO_PUBLIC_API_URL` empty in step 4.

1. **Deploy the backend** (optional) to any host that runs Docker (Railway, Render, Fly.io, Cloud Run…) using `backend/Dockerfile`. Set:
   - `ANTHROPIC_API_KEY`
   - `JWT_SECRET`: a long random string
   - `DATABASE_URL`: Postgres (also add `psycopg[binary]` to `requirements.txt`)
   - `REVENUECAT_WEBHOOK_SECRET`
   - `CLAUDE_MODEL` / `CLAUDE_RESEARCH_MODEL`: optional
2. **Google Play Console** ($25 one-time): create the app (package `com.stockpilot.app`, or change it in `mobile/app.json`), then create a subscription under *Monetize → Subscriptions*.
3. **RevenueCat**: connect the Play app, create an entitlement named **`pro`**, attach the subscription products, and put them in the current offering. With a server, also point the webhook to `https://YOUR-API/billing/revenuecat-webhook` with your secret as the Authorization header.
4. **Build:** set `EXPO_PUBLIC_REVENUECAT_ANDROID_KEY`, `EXPO_PUBLIC_TRENDS_URL` (the raw URL of `trends/trend-library.json` on your main branch) and, with a server, `EXPO_PUBLIC_API_URL`. Then run `npx eas-cli@latest build --platform android --profile production` and `npx eas-cli@latest submit --platform android --profile production`.
5. **Store listing:** privacy policy URL (required), the Data safety form, screenshots and content rating. Test purchases with a licence-tester account on the internal track.

## Worth knowing
- **Download steps:** the platform steps were written from each platform's help pages and are kept short. Platforms move menus around, so check them against your own seller accounts before launch.
- **Column names:** the importer matches many name variants, with AI and the seller's own choice as fallbacks. TikTok Shop's and WooCommerce's exact export headers couldn't be confirmed from public documentation, so test those two with a real export.
- **Fees:** the default fee rates are typical published rates and differ by category, country and plan. Sellers can edit them.

## What to build next
- Direct eBay / Amazon / Etsy / TikTok Shop connections. Each needs an approved developer account and a server to hold the keys
- A Monday push notification: "Your plan is ready: 2 products need reordering"
- Automatic weekly Trend Scout runs for Pro users, with alerts when a new product starts trending
- An optional on-phone AI (Google's built-in model on phones that have one) that rewrites the instant answers more naturally; the numbers stay the app's own
- Ad-spend import, so profit includes marketing cost
