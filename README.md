# SolTail Terminal

**Would a tighter liquidity range have earned enough fees to offset impermanent loss?** Pick a Solana pool, replay its hourly prices and compare the modeled position with holding the original assets.

[Open the terminal](https://soltail-terminal.vercel.app) · [View the pool feed](https://soltail-terminal.vercel.app/api/overview) · [Action manifest](https://soltail-terminal.vercel.app/actions.json) · [Powered by CoinGecko API](https://www.coingecko.com/en/api)

Long Tail Hackathon · Superteam × CoinGecko · Trading & Financial Markets

![xStocks screener with a concentrated liquidity backtest](docs/01_screener_clmm.png)

## A quick comparison

1. Start in **xStocks**. Compare two venues using TVL, 24-hour volume and estimated impact for a $10,000 order. The summary totals cover the displayed samples.
2. Select a pool or paste a pool address or mint. Set capital, an assumed fee tier, a band and a window. Run **Recalculate**.
3. Inspect each hour with a pointer, tap or the arrow keys. Switch to **Full Range** and rerun with the other inputs unchanged. Compare time in range and net dollars against holding.
4. Check depth at three trade sizes, GT score, top holders and the source log. The sample wallet works without an extension. **Solana Blink JSON** shows a read-only risk card with links to the simulator and Jupiter.

## Data path

The browser sends parameters to Node handlers. The server adds the CoinGecko Pro key, caches responses by endpoint and includes fetch times with the results.

| Route | Inputs and output |
| --- | --- |
| `/api/overview` | CoinGecko `/onchain/search/pools` for xStocks plus Solana `/pools` and `/trending_pools` for comparison |
| `/api/pool?address=…` or `?mint=…` | Solana pool details, `/ohlcv/hour`, token `/info` and `/top_holders`. A mint resolves through the token pools route. |
| `/api/wallet?address=…` | Solana mainnet `getBalance` and `getTokenAccountsByOwner`, valued with `/onchain/simple/networks/solana/token_price/{mints}` |
| `/api/actions/pool?address=…` | GET returns a Solana Action card. POST returns an external link to review the pair. |

## Reading the results

The model in [lib/lp-math.js](lib/lp-math.js) starts at the first valid open and ends at the last close. Full range uses a constant-product position. The concentrated model uses square-root price bounds and compares the same starting token quantities. The quote side is treated as USD, which limits accuracy for volatile pairs.

Fee estimates count volume on in-range closes. They use the selected fee, the deposit’s share of current liquidity and an assumed concentration multiplier capped at 3.5×. Fees cannot exceed the pool’s total for those hours. Annualization extrapolates the observed period. Order impact assumes equal reserves. Neither model reconstructs historical ticks, intrahour crossings, rebalancing, gas or executable quotes.

Wallet scans are read-only. Jupiter and Solscan open separately. Treat risk flags as screening signals and verify the pool address independently.

## Reproduce locally

Node.js 20+ is sufficient. The math tests run offline.

```sh
git clone https://github.com/webinstudio-plugins/soltail-terminal.git
cd soltail-terminal
npm test
cp .env.example .env.local
# Supply your own CoinGecko Pro key in the ignored file or server environment.
npm start
```

Open [localhost:3099](http://127.0.0.1:3099). Configure `COINGECKO_PRO_API_KEY` on the server and optionally set `SOLANA_RPC_URL`. Vercel uses the routes in `vercel.json`. Keep credentials out of client code and Git.

## Production views

![Full range with the same capital and fee tier](docs/02_fullrange_compare.png)
![Trade-size impact and token holder concentration](docs/03_execution_security.png)
![Wallet holdings and source paths](docs/04_wallet_blink_provenance.png)
<details>
<summary>Mobile terminal</summary>

<img src="docs/05_mobile.png" width="390" alt="SolTail Terminal at a 390 pixel viewport">

</details>
