import { cgFetch, buildIncludedMap, normalizePool } from "../lib/coingecko.js";

import { actionHeaders } from "../lib/action-headers.js";

// A Blink can open this pool or hand off to Jupiter. It never submits a trade.
export default async function handler(req, res) {
  actionHeaders(res);
  if (req.method === "OPTIONS") {
    res.statusCode = 204;
    res.end();
    return;
  }

  try {
    const urlObj = new URL(req.url, "http://localhost");
    const addr = (urlObj.searchParams.get("address") || "49iMatQtoyabsYAQc8GafVq6aeBFVDxSRH44oiatyyw6").trim();
    if (!/^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(addr)) {
      res.statusCode = 400;
      return res.end(JSON.stringify({ message: "Invalid Solana pool." }));
    }
    const host = req.headers?.host || "";
    const origin = /^(localhost|127\.0\.0\.1)(:\d+)?$/.test(host)
      ? "http://" + host : "https://soltail-terminal.vercel.app";
    const endpoint = origin + "/api/actions/pool?address=" + addr;
    const poolRes = await cgFetch(`/onchain/networks/solana/pools/${addr}?include=base_token,quote_token,dex`, 45_000);
    const pool = normalizePool(poolRes.data.data, buildIncludedMap(poolRes.data.included), "blink");

    if (req.method === "POST") {
      const externalLink = urlObj.searchParams.get("view") === "swap"
        ? `https://jup.ag/swap/${pool.quoteMint}-${pool.baseMint}`
        : origin + "/?pool=" + addr;
      return res.end(JSON.stringify({ type: "external-link", externalLink }));
    }
    const payload = {
      type: "action",
      icon: pool.baseImage || "https://assets.coingecko.com/coins/images/4128/large/solana.png",
      title: `SolTail Risk Card · ${pool.name}`,
      description: `Live Price $${pool.priceUsd.toFixed(4)} | TVL $${Math.round(pool.reserveUsd).toLocaleString()} | 24h Vol $${Math.round(pool.vol24h).toLocaleString()} | $10k Impact ${pool.impact10k}% | Est. fee APR at 25 bps ${pool.rawFeeApr}% (${pool.liquidityTier}) — Powered by CoinGecko Pro API`,
      label: "Inspect on SolTail",
      links: {
        actions: [
          {
            type: "external-link",
            label: `Open LP Simulator (${pool.liquidityTier})`,
            href: endpoint + "&view=pool",
          },
          {
            type: "external-link",
            label: "Trade on Jupiter",
            href: endpoint + "&view=swap",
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
    res.end(JSON.stringify({ message: "Could not load the pool card." }));
  }
}
