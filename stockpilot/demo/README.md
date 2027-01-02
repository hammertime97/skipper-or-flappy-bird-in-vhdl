![StockPilot: tells online sellers what to reorder, and when](docs/cover.png)

# StockPilot

StockPilot is an Android app that tells small online sellers **what to reorder, how many, and the last day to order it**. It works from the sales file they already have.

This repository holds a **small working version of its core** that runs in the browser: about 500 lines of JavaScript plus tests, no dependencies. The full app isn't included. It's a working test build, being prepared for Google Play.

**Try it:** open the website link at the top right of this page, or run `npm start`. It opens with a made-up shop, and you can load your own CSV. Files are read on your device and never uploaded.

![The demo: what to order, and how the forecast for one product was made](docs/demo.png)

## The problem

Many small sellers on eBay, Amazon or Shopify guess what to reorder. They sell out of the products that earn money, and their cash sits in the ones that don't.

## How the code works

| File | What it does |
|---|---|
| [`src/csv.js`](src/csv.js) | Reads a sales export from eBay, Amazon, Shopify, Etsy, TikTok Shop or a seller's own sheet. Finds the separator and the columns, works out whether 03/04 is March or April from the rest of the column, and reports what it left out. |
| [`src/forecast.js`](src/forecast.js) | Forecasts each product. Five methods (moving average, exponential smoothing, damped trend, Theta, Croston) are backtested on the product's own history. The best three are blended by inverse error. |
| [`src/stock.js`](src/stock.js) | Turns the forecast, its uncertainty, the stock count and the delivery time into a run-out date, an order-by date and an order size. |
| [`app.js`](app.js) | The page itself, including the chart. |

```mermaid
flowchart LR
  A[Sales file] --> B[csv.js]
  B --> C[forecast.js]
  C --> D[stock.js]
  E[Stock and delivery times] --> D
  D --> F[What to order, and when]
```

## Does the forecast help?

`npm run benchmark` simulates 300 products of five kinds, hides the last 4 weeks and asks each method to predict them. Error is the total miss as a share of sales (WAPE); lower is better.

| | All products | Steady | Growing | Fading | Sudden change | Lumpy |
|---|---|---|---|---|---|---|
| **Blend** | **27.2%** | 20.7% | 15.9% | 33.5% | 15.8% | 136.4% |
| Same as last week | 32.9% | 29.5% | 19.2% | 37.6% | 19.9% | 154.8% |
| Best single method (Theta) | 26.9% | 20.2% | 15.5% | 33.4% | 16.0% | 135.9% |

- The blend makes about 17% less error than "same as last week". It's level with the best single method, without having to know in advance which one that is.
- None of these methods can predict week by week what sells only now and then. That's why the demo shows a range and adds spare stock.
- The ranges are on the careful side: they held the real number 91% of the time, where the aim was 80%.
- These are simulated products, not real shops.

## Run it

Needs [Node](https://nodejs.org) 20 or newer. There is nothing to install.

```
npm start            # http://localhost:8080
npm test             # 19 tests
npm run benchmark
```

## The full app

![Home, supplier orders and forecast](docs/screens-1.png)
![Questions, profit leaks and import](docs/screens-2.png)

*All screens show a made-up store.*

About 20,000 lines of code: 13,400 TypeScript, 5,500 Python and 1,100 JavaScript.

| Part | Technology |
|---|---|
| Mobile app (40 screens) | TypeScript, React Native, React, Expo; works offline, no account needed |
| Forecasting and import engine | Written in Python and ported to JavaScript to run on the phone; an automatic comparison of 559 product forecasts found no differences |
| Optional server | Python, FastAPI, SQL: 41 REST endpoints |
| Shop connections | Shopify (GraphQL), WooCommerce (REST) and Google Sheets, tested against simulated shops |
| Questions in plain words | Rule-based language understanding on the phone, no cloud AI |
| Testing and release | pytest, 67 sales-file layouts, and GitHub Actions that run through the app on an Android emulator before every release |

Built with AI-assisted development (Claude Code).

---

© 2027. All rights reserved. You're welcome to read the code and try the demo. Please ask before reusing any of it.
