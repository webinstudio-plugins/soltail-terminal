import { cgFetch, buildIncludedMap, normalizePool } from "../lib/coingecko.js";

export default async function handler(req, res) {
  try {
    const [topRes, trendRes, xstockRes] = await Promise.all([
      cgFetch("/onchain/networks/solana/pools?page=1&sort=h24_volume_usd_desc&include=base_token,quote_token,dex", 45_000),
      cgFetch("/onchain/networks/solana/trending_pools?include=base_token,quote_token,dex", 45_000),
      cgFetch("/onchain/search/pools?query=xStock&network=solana&include=base_token,quote_token,dex", 60_000),
    ]);

    const topMap = buildIncludedMap(topRes.data.included);
    const trendMap = buildIncludedMap(trendRes.data.included);
    const xMap = buildIncludedMap(xstockRes.data.included);

    const topPools = (topRes.data.data || [])
      .map((p) => normalizePool(p, topMap, "solana-top"))
      .filter((p) => p.reserveUsd >= 10_000)
      .slice(0, 15);

    const trendingPools = (trendRes.data.data || [])
      .map((p) => normalizePool(p, trendMap, "trending"))
      .slice(0, 12);

    // Deduplicate xStocks by pool address and sort by 24h volume
    const seenX = new Set();
    const xstockPools = (xstockRes.data.data || [])
      .map((p) => normalizePool(p, xMap, "xstocks-rwa"))
      .filter((p) => {
        if (!p.address || seenX.has(p.address)) return false;
        seenX.add(p.address);
        return p.reserveUsd >= 10_000;
      })
      .sort((a, b) => b.vol24h - a.vol24h)
      .slice(0, 12);

    const payload = {
      ok: true,
      generatedAt: new Date().toISOString(),
      summary: {
        xstockCount: xstockPools.length,
        xstockTotalTvl: Number(xstockPools.reduce((s, p) => s + p.reserveUsd, 0).toFixed(2)),
        xstockTotalVol24h: Number(xstockPools.reduce((s, p) => s + p.vol24h, 0).toFixed(2)),
        topSolanaTotalTvl: Number(topPools.reduce((s, p) => s + p.reserveUsd, 0).toFixed(2)),
        topSolanaTotalVol24h: Number(topPools.reduce((s, p) => s + p.vol24h, 0).toFixed(2)),
      },
      xstockPools,
      topPools,
      trendingPools,
      provenance: [
        { endpoint: topRes.endpoint, cached: topRes.cached, fetchedAt: topRes.fetchedAt },
        { endpoint: trendRes.endpoint, cached: trendRes.cached, fetchedAt: trendRes.fetchedAt },
        { endpoint: xstockRes.endpoint, cached: xstockRes.cached, fetchedAt: xstockRes.fetchedAt },
      ],
    };

    res.statusCode = 200;
    res.setHeader("Content-Type", "application/json; charset=utf-8");
    res.end(JSON.stringify(payload));
  } catch (err) {
    res.statusCode = 500;
    res.setHeader("Content-Type", "application/json; charset=utf-8");
    res.end(JSON.stringify({ ok: false, error: "Live pools are unavailable. Refresh to retry." }));
  }
}
