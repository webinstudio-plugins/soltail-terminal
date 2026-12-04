# SolTail Terminal

**Solana CLMM LP Risk Planner, Tokenized Stock (xStocks) Liquidity Screener & Pre-Trade Security Terminal**

Built from scratch during **Long Tail: A CoinGecko API × Superteam Solana Hackathon** (*Trading & Financial Markets* track, Dec 2026).

- **Live Production App:** https://soltail-terminal.vercel.app
- **Solana Blink Manifest (`/actions.json`):** https://soltail-terminal.vercel.app/actions.json
- **Live Pool Risk Card Blink API:** https://soltail-terminal.vercel.app/api/actions/pool?address=GYqHjuDzTiw7i52Xv1qohDE6eJr6eSZpsrBVikGZyaFV

---

## Why SolTail Terminal?

Liquidity providers and traders on Solana face two hidden traps — especially in **tokenized stocks (`xStocks` like `CRCLx`, `NVDAx`, `TSLAx`, `GLDx`, `SPYx`, `SPCXx`, `MSTRx`)** and long-tail DEX pools:

1. **Headline Fee APR hides Impermanent Loss & Out-of-Range time.** A pool showing high fee APR can still underperform 50/50 HODL once real hourly price excursions push a concentrated CLMM range out of bounds.
2. **Shallow pools & whale concentration hide real execution cost.** Checking a price chart alone does not reveal that a `$10K` or `$50K` swap incurs 8–14% price impact or that top-10 holders control 60–90% of supply.

**SolTail Terminal** puts **verified live CoinGecko Pro onchain data** and **transparent risk math** in one zero-dependency terminal — **zero mocked or fabricated numbers**.

---

## Screenshots (Live Production)

### 1. Live xStocks (RWA) Screener & CLMM LP Backtester (`±15%` Range on Real Hourly OHLCV)
![Live xStocks Screener and CLMM Backtester](docs/01_screener_clmm.png)

### 2. Instant CLMM vs. Full-Range (`x·y = k`) Strategy Comparison (`$25,000` Deposit)
![Full-Range Comparison](docs/02_fullrange_compare.png)

### 3. Execution Depth (`$1K/$10K/$50K` Price Impact), 24h Order Flow, GT Security Score & Top-10 Whales
![Execution Depth and Token Security](docs/03_execution_security.png)

### 4. Live Solana Mainnet RPC Wallet X-Ray, Solana Blink JSON & Full Data Provenance
![Solana Wallet X-Ray and Blink Provenance](docs/04_wallet_blink_provenance.png)

---

## How CoinGecko API is used

All CoinGecko Pro API requests run strictly **server-side** (`api/*.js` and `lib/coingecko.js`) using `COINGECKO_PRO_API_KEY` from environment variables (never committed to git and never exposed to browser clients). Every API path, cache state, and UTC timestamp is displayed in the **Live Data Provenance** panel inside the UI.

| Product Module | CoinGecko Pro API Endpoint |
| :--- | :--- |
| Top Solana Volume Pools | `GET /onchain/networks/solana/pools?page=1&sort=h24_volume_usd_desc&include=base_token,quote_token,dex` |
| Trending Solana Pools | `GET /onchain/networks/solana/trending_pools?include=base_token,quote_token,dex` |
| Solana Tokenized Stocks (`xStocks`) Screener | `GET /onchain/search/pools?query=xStock&network=solana&include=base_token,quote_token,dex` |
| Arbitrary Pool or Token Mint Inspector | `GET /onchain/networks/solana/pools/{address}` & `GET /onchain/networks/solana/tokens/{mint}/pools` |
| Real Hourly OHLCV LP Backtester (`48h` / `72h` / `168h`) | `GET /onchain/networks/solana/pools/{address}/ohlcv/hour?aggregate=1&limit={hours}` |
| Token Security & GT Score Breakdown | `GET /onchain/networks/solana/tokens/{mint}/info` |
| Whale / Top-10 Holder Concentration | `GET /onchain/networks/solana/tokens/{mint}/top_holders` |
| Connected Solana Wallet USD Portfolio Pricing | `GET /onchain/simple/networks/solana/token_price/{mints}?include_24hr_price_change=true` |

---

## How Solana is used

1. **Solana Onchain Market Microstructure:** Screens live Raydium CLMM, Orca, and Meteora pools across Solana tokenized stocks (`xStocks`) and top crypto pairs, computing exact constant-product swap impact (`$1K` / `$10K` / `$50K`), 24h onchain buy/sell order flow, and Uniswap v3 / CLMM impermanent loss vs. real hourly Solana pool OHLCV.
2. **Live Solana Mainnet RPC Wallet X-Ray (`api/wallet.js`):** Connects directly to **Phantom / Solflare** browser extensions (`window.solana`) or inspects any pasted Solana public address via Solana Mainnet RPC (`getBalance` + `getTokenAccountsByOwner`), pricing live SOL and SPL token balances in USD via CoinGecko Pro API.
3. **Solana Actions / Blinks (`/actions.json` + `/api/actions/pool`):** Exposes CORS-compliant Solana Actions metadata so any Solana pool risk card (`Price`, `TVL`, `24h Vol`, `$10k Impact`, `Est. Fee APR`) can be unfurled directly by Blink-compatible clients.
4. **Direct Execution Handoffs:** 1-click links to execute swaps on **Jupiter** (`jup.ag`) and inspect pools/contracts on **Solscan**.

---

## Run Locally in 15 Seconds (Zero External Dependencies)

Requires **Node.js 20+** and a CoinGecko Pro / Analyst API key (no `npm install` needed).

```bash
git clone https://github.com/webinstudio-plugins/soltail-terminal.git
cd soltail-terminal

# 1. Copy example env and add your own CoinGecko Pro API key
cp .env.example .env.local
# Edit .env.local -> set COINGECKO_PRO_API_KEY=CG-...

# 2. Run deterministic LP math unit tests
npm test

# 3. Start the local server
npm start
# Open http://127.0.0.1:3099
```

---

## Deploy Free on Vercel

This repository includes `vercel.json` and standard Node.js serverless handlers in `api/`:

1. Import `webinstudio-plugins/soltail-terminal` in Vercel.
2. Add Environment Variable `COINGECKO_PRO_API_KEY` (stored as Secret).
3. Deploy — the web UI, `/api/*` handlers, and `/actions.json` Solana Blink manifest go live automatically.

---

## Risk & Data Attribution

SolTail Terminal is an analytical backtesting and pre-trade execution-risk tool. Historical fee income and impermanent loss simulations do not guarantee future LP returns. Providing liquidity on DEX pools carries smart contract, volatility, and impermanent loss risk.

Market & onchain data powered by [CoinGecko API](https://www.coingecko.com/en/api).
