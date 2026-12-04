# SolTail Terminal

**Solana CLMM LP Risk Planner, Tokenized Stock (xStocks) Liquidity Screener & Pre-Trade Security Terminal**

Built for **Long Tail: A CoinGecko API × Superteam Solana Hackathon** (*Trading & Financial Markets* track, Dec 2026).

- **Live Production App:** https://soltail-terminal.vercel.app
- **Solana Blink Manifest:** https://soltail-terminal.vercel.app/actions.json
- **Live Sample Risk Card Blink API:** https://soltail-terminal.vercel.app/api/actions/pool?address=GYqHjuDzTiw7i52Xv1qohDE6eJr6eSZpsrBVikGZyaFV

![SolTail Terminal Live Screenshot](docs/screenshot.png)

---

## Why SolTail Terminal?

Liquidity providers and traders on Solana face two hidden traps — especially in **tokenized stocks (`xStocks` like `CRCLx`, `NVDAx`, `TSLAx`, `SPCXx`, `QQQx`, `SPYx`)** and long-tail DEX pools:

1. **Headline Fee APR hides Impermanent Loss & Out-of-Range time.** A pool showing 120% fee APR can still lose money vs. 50/50 HODL once real hourly price excursions push a concentrated range out of bounds.
2. **Shallow pools & whale concentration hide real execution cost.** Checking a price chart alone doesn't reveal that a `$10K` or `$50K` swap incurs 8% price impact or that top-10 holders own 80%+ of supply.

**SolTail Terminal** puts **verified CoinGecko Pro onchain data** and **transparent risk math** in one zero-bloat terminal:

- **Live Solana Pool Screener:** Instant side-by-side screening across **Solana Tokenized Stocks (`xStocks`)**, **Top 24h Volume Pools**, and **Trending Solana Pools** — displaying real TVL, 24h volume, `Vol/TVL` turnover, constant-product price impact (`$1K` / `$10K` / `$50K`), and liquidity tier (`DEEP` / `MODERATE` / `THIN`).
- **CLMM & Full-Range LP Backtester (Real Hourly OHLCV):** Runs deterministic Uniswap v3 / constant-product math directly on live CoinGecko hourly OHLCV candles (`48h` / `72h` / `168h`), reporting **Estimated Annualized Fee APR**, **Realized Impermanent Loss ($ and %)**, **Net LP Return vs. 50/50 HODL**, **Time-In-Range (%)**, **Annualized Volatility**, and an interactive price + LP range band SVG chart.
- **Pre-Trade Token Security & Whale Concentration X-Ray:** Displays CoinGecko **GT Security Score** + sub-score breakdown, **Top-10 Holder Concentration**, and automated risk verdict flags (`PASS` / `CAUTION` / `HIGH_RISK`).
- **Solana Integration:**
  - Direct **Phantom / Solflare** browser wallet connect + live **Solana Mainnet RPC** SOL & SPL holdings priced in USD via CoinGecko Pro API.
  - Paste any Solana **pool address** OR **token mint address** for instant inspection.
  - Live **Solana Actions / Blinks** metadata endpoint (`/actions.json` + `/api/actions/pool?address=...`) to unfurl real-time pool risk cards.
  - 1-click **Execute on Jupiter** & **Solscan** links.
- **Full Data Provenance:** Every live CoinGecko Pro API endpoint path, cache state, and UTC timestamp is visible right inside the UI — **zero mocked or fabricated numbers**.

---

## CoinGecko Pro API Endpoints Used

All CoinGecko calls execute strictly **server-side** (`api/*.js` / `lib/coingecko.js`) so `COINGECKO_PRO_API_KEY` is never exposed to browser clients or git repositories.

| Feature | CoinGecko Pro Endpoint |
| :--- | :--- |
| Top Solana Pools | `GET /onchain/networks/solana/pools?page=1&sort=h24_volume_usd_desc&include=base_token,quote_token,dex` |
| Trending Solana Pools | `GET /onchain/networks/solana/trending_pools?include=base_token,quote_token,dex` |
| Solana Tokenized Stocks (`xStocks`) | `GET /onchain/search/pools?query=xStock&network=solana&include=base_token,quote_token,dex` |
| Pool Lookup / Token-to-Pool Fallback | `GET /onchain/networks/solana/pools/{address}` & `GET /onchain/networks/solana/tokens/{mint}/pools` |
| Historical Hourly OHLCV Backtest | `GET /onchain/networks/solana/pools/{address}/ohlcv/hour?aggregate=1&limit={hours}` |
| Token Security & GT Score | `GET /onchain/networks/solana/tokens/{mint}/info` |
| Whale / Top-10 Holder Concentration | `GET /onchain/networks/solana/tokens/{mint}/top_holders` |
| Connected Wallet Portfolio Pricing | `GET /onchain/simple/networks/solana/token_price/{mints}?include_24hr_price_change=true` |

---

## Run Locally in 15 Seconds (Zero External Dependencies)

Requires **Node.js 20+** and a CoinGecko Pro / Analyst API key.

```bash
git clone https://github.com/webinstudio-plugins/soltail-terminal.git
cd soltail-terminal

# 1. Copy example env and add your own CoinGecko Pro API key
cp .env.example .env.local
# Edit .env.local -> set COINGECKO_PRO_API_KEY=CG-...

# 2. Run unit tests (LP math verification)
npm test

# 3. Start the server (no npm install required!)
npm start
# Open http://127.0.0.1:3099
```

---

## Deploy Free on Vercel

This repository includes `vercel.json` and standard serverless handlers in `api/`:

1. Import this repository in Vercel.
2. Add Environment Variable: `COINGECKO_PRO_API_KEY` = your CoinGecko Pro API key.
3. Deploy — both the web UI and all `/api/*` + `/actions.json` endpoints go live automatically.

---

## Risk & Disclaimer

SolTail Terminal is an analytical backtesting and execution-risk tool. Historical fee income and impermanent loss simulations do not guarantee future LP returns. Providing liquidity on DEX pools carries smart contract, volatility, and impermanent loss risk.

Market & onchain data powered by [CoinGecko API](https://www.coingecko.com/en/api).
