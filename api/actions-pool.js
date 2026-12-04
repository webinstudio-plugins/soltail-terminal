import { cgFetch, buildIncludedMap, normalizePool } from "../lib/coingecko.js";

// Solana Action / Blink metadata endpoint for instant shareable pool risk cards
export default async function handler(req, res) {
  res.setHeader("Access-Control-Allow-Origin", "*");
  res.setHeader("Access-Control-Allow-Methods", "GET,POST,OPTIONS");
  res.setHeader("Access-Control-Allow-Headers", "Content-Type, Authorization, Content-Encoding, Accept-Encoding");
  if (req.method === "OPTIONS") {
    res.statusCode = 204;
    res.end();
    return;
  }

  try {
    const urlObj = new URL(req.url, "http://localhost");
    const addr = (urlObj.searchParams.get("address") || "49iMatQtoyabsYAQc8GafVq6aeBFVDxSRH44oiatyyw6").trim();
    const poolRes = await cgFetch(`/onchain/networks/solana/pools/${addr}?include=base_token,quote_token,dex`, 45_000);
    const pool = normalizePool(poolRes.data.data, buildIncludedMap(poolRes.data.included), "blink");

    const payload = {
      type: "action",
      icon: pool.baseImage || "https://assets.coingecko.com/coins/images/4128/large/solana.png",
      title: `SolTail Risk Card · ${pool.name}`,
      description: `Live Price $${pool.priceUsd.toFixed(4)} | TVL $${Math.round(pool.reserveUsd).toLocaleString()} | 24h Vol $${Math.round(pool.vol24h).toLocaleString()} | $10k Impact ${pool.impact10k}% | Est. Fee APR ${pool.rawFeeApr}% (${pool.liquidityTier}) — Powered by CoinGecko Pro API`,
      label: "Inspect on SolTail",
      links: {
        actions: [
          {
            type: "external-link",
            label: `Open LP Simulator (${pool.liquidityTier})`,
            href: `/?pool=${pool.address}`,
          },
          {
            type: "external-link",
            label: "Trade on Jupiter",
            href: `https://jup.ag/swap/USDC-${pool.baseMint}`,
          },
        ],
      },
    };

    res.statusCode = 200;
    res.setHeader("Content-Type", "application/json; charset=utf-8");
    res.end(JSON.stringify(payload));
  } catch (err) {
    res.statusCode = 500;
    res.setHeader("Content-Type", "application/json; charset=utf-8");
    res.end(JSON.stringify({ message: err.message }));
  }
}
