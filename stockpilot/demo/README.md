# StockPilot demo

**Turns an online shop's sales file into weekly forecasts and reorder dates.** Small sellers usually guess what to reorder, so they sell out of what works and sit on what doesn't. This tells them how many to order, and the last day to do it.

**[Try it in your browser](https://hammertime97.github.io/stockpilot-demo/)** with a made-up shop, or with your own CSV. Files are read on your device and never uploaded.

![The demo: what to order, and how the forecast for one product was made](docs/screenshot.png)

## How it works

1. **Read any sales file** (`src/csv.js`). Finds the separator, the headings and which column is which, in exports from eBay, Amazon, Shopify, Etsy and TikTok Shop or a seller's own sheet. Works out whether 03/04 is March or April from the rest of the column, and reports what it left out.
2. **Forecast each product** (`src/forecast.js`). Five methods (moving average, exponential smoothing, damped trend, Theta, Croston) are tested on the product's own past weeks, each time using only what was known then. The best three are blended, weighted by how well they did.
3. **Decide** (`src/stock.js`). Combines the forecast, its uncertainty, the stock count and the delivery time into a run-out date, an order-by date and an order size.

## Does the forecast help?

`npm run benchmark` simulates 300 products of five kinds, hides the last 4 weeks and asks each method to predict them. Error is the total miss as a share of sales; lower is better.

| | All products | Steady | Growing | Fading | Sudden change | Lumpy |
|---|---|---|---|---|---|---|
| **Blend** | **27.2%** | 20.7% | 15.9% | 33.5% | 15.8% | 136.4% |
| Same as last week | 32.9% | 29.5% | 19.2% | 37.6% | 19.9% | 154.8% |
| Best single method (Theta) | 26.9% | 20.2% | 15.5% | 33.4% | 16.0% | 135.9% |

What I take from it: blending cuts the error by about a sixth against the usual "same as last week", and is level with the best single method, without having to know in advance which one that is. Products that sell only now and then can't be predicted week by week by any of these, so the app shows a range and sizes the order on that. The ranges are on the careful side: they held the real number 91% of the time, where I aimed for 80%. These are simulated products, not real shops.

## Run it

Needs Node 20 or newer. There is nothing to install.

```
npm start            # http://localhost:8080
npm test
npm run benchmark
```

## About

This is a small, standalone version of one part of StockPilot, an Android app I'm preparing for Google Play. The full app is built with React Native and TypeScript and runs on the phone without a server. It adds profit after fees, supplier orders, alerts, questions in plain English, and Shopify, WooCommerce and Google Sheets connections.

Built with AI-assisted development (Claude Code).
