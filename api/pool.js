import { cgFetch, buildIncludedMap, normalizePool } from "../lib/coingecko.js";
import { runLpBacktest } from "../lib/lp-math.js";

function isValidSolanaAddr(s) {
  return typeof s === "string" && /^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(s);
}

export default async function handler(req, res) {
  try {
    const urlObj = new URL(req.url, "http://localhost");
    const address = (urlObj.searchParams.get("address") || "").trim();
    const tokenMintParam = (urlObj.searchParams.get("mint") || "").trim();
    const capitalUsd = Math.max(100, Math.min(10_000_000, Number(urlObj.searchParams.get("capital") || 5000)));
    const feeBps = Math.max(1, Math.min(200, Number(urlObj.searchParams.get("feeBps") || 25)));
    const rangePct = Math.max(0, Math.min(95, Number(urlObj.searchParams.get("rangePct") ?? 15)));
    const limitHours = Math.max(24, Math.min(168, Number(urlObj.searchParams.get("hours") || 168)));

    if (![capitalUsd, feeBps, rangePct, limitHours].every(Number.isFinite) || !Number.isInteger(limitHours)) {
      res.statusCode = 400;
      res.setHeader("Content-Type", "application/json; charset=utf-8");
      return res.end(JSON.stringify({ ok: false, error: "Check your simulation inputs." }));
    }
    let poolAddress = address;
    let provenance = [];

    // Allow users to paste EITHER a Solana pool address OR a Solana token mint address!
    if (!isValidSolanaAddr(poolAddress) && isValidSolanaAddr(tokenMintParam)) {
      const tpRes = await cgFetch(`/onchain/networks/solana/tokens/${tokenMintParam}/pools?include=base_token,quote_token,dex`, 45_000);
      provenance.push({ endpoint: tpRes.endpoint, cached: tpRes.cached, fetchedAt: tpRes.fetchedAt });
      const first = (tpRes.data.data || [])[0];
      if (!first) throw new Error("No Solana DEX pools found for that token mint.");
      poolAddress = first.attributes?.address;
    }

    if (!isValidSolanaAddr(poolAddress)) {
      res.statusCode = 400;
      res.setHeader("Content-Type", "application/json; charset=utf-8");
      res.end(JSON.stringify({ ok: false, error: "Provide a valid Solana pool address (?address=...) or token mint (?mint=...)." }));
      return;
    }

    // Fetch pool detail + OHLCV candles
    let poolRes;
    try {
      poolRes = await cgFetch(`/onchain/networks/solana/pools/${poolAddress}?include=base_token,quote_token,dex`, 30_000);
    } catch (error) {
      if (![400,404,422].includes(error.status)) throw error;
      // Fallback: maybe user pasted a token mint into the address field!
      const tpRes = await cgFetch(`/onchain/networks/solana/tokens/${poolAddress}/pools?include=base_token,quote_token,dex`, 45_000);
      provenance.push({ endpoint: tpRes.endpoint, cached: tpRes.cached, fetchedAt: tpRes.fetchedAt });
      const first = (tpRes.data.data || [])[0];
      if (!first) throw new Error("Address is neither a known Solana pool nor a token mint with active pools.");
      poolAddress = first.attributes.address;
      poolRes = await cgFetch(`/onchain/networks/solana/pools/${poolAddress}?include=base_token,quote_token,dex`, 30_000);
    }

    provenance.push({ endpoint: poolRes.endpoint, cached: poolRes.cached, fetchedAt: poolRes.fetchedAt });
    const incMap = buildIncludedMap(poolRes.data.included);
    const pool = normalizePool(poolRes.data.data, incMap, "inspected");

    const ohlcvRes = await cgFetch(
      `/onchain/networks/solana/pools/${poolAddress}/ohlcv/hour?aggregate=1&limit=${limitHours}`,
      45_000
    );
    provenance.push({ endpoint: ohlcvRes.endpoint, cached: ohlcvRes.cached, fetchedAt: ohlcvRes.fetchedAt });
    const candles = ohlcvRes.data?.data?.attributes?.ohlcv_list || [];

    const backtest = runLpBacktest({
      candles,
      capitalUsd,
      reserveUsd: pool.reserveUsd,
      feeBps,
      rangePct,
    });

    // Fetch Token Security Info + Top Holders for base token
    let security = null;
    let topHolders = [];
    if (isValidSolanaAddr(pool.baseMint)) {
      const [infoR, holdR] = await Promise.allSettled([
        cgFetch(`/onchain/networks/solana/tokens/${pool.baseMint}/info`, 120_000),
        cgFetch(`/onchain/networks/solana/tokens/${pool.baseMint}/top_holders`, 120_000),
      ]);

      if (infoR.status === "fulfilled") {
        provenance.push({ endpoint: infoR.value.endpoint, cached: infoR.value.cached, fetchedAt: infoR.value.fetchedAt });
        const ia = infoR.value.data?.data?.attributes || {};
        security = {
          name: ia.name || pool.baseSymbol,
          symbol: ia.symbol || pool.baseSymbol,
          coingeckoCoinId: ia.coingecko_coin_id || null,
          gtScore: ia.gt_score != null ? Number(Number(ia.gt_score).toFixed(1)) : null,
          gtScoreDetails: ia.gt_score_details || null,
          mintAuthority: ia.mint_authority ?? null,
          freezeAuthority: ia.freeze_authority ?? null,
          isHoneypot: ia.is_honeypot ?? null,
          twitter: ia.twitter_handle || null,
          websites: ia.websites || [],
          description: (ia.description || "").trim().slice(0, 320),
        };
      }

      if (holdR.status === "fulfilled") {
        provenance.push({ endpoint: holdR.value.endpoint, cached: holdR.value.cached, fetchedAt: holdR.value.fetchedAt });
        const rawHolders = holdR.value.data?.data?.attributes?.holders || [];
        topHolders = rawHolders.slice(0, 10).map((h) => ({
          rank: h.rank,
          address: h.address,
          label: h.label || null,
          percentage: Number(Number(h.percentage || 0).toFixed(2)),
          valueUsd: Number(Number(h.value || 0).toFixed(2)),
        }));
      }
    }

    const top10Pct = Number(topHolders.reduce((s, h) => s + h.percentage, 0).toFixed(2));
    const securityVerdict = (() => {
      const flags = [];
      if (security?.gtScore == null) flags.push("GT score unavailable");
      if (!topHolders.length) flags.push("Holder concentration unavailable");
      if (security?.isHoneypot === true) flags.push("Honeypot warning");
      if (security?.gtScore != null && security.gtScore < 55) flags.push("Low GT Security Score (<55)");
      if (top10Pct >= 70) flags.push(`High Top-10 Holder Concentration (${top10Pct}%)`);
      if (pool.reserveUsd < 100_000) flags.push(`Thin Pool Liquidity ($${Math.round(pool.reserveUsd).toLocaleString()})`);
      if (pool.impact10k >= 5) flags.push(`High $10k Swap Price Impact (${pool.impact10k}%)`);
      if (flags.length === 0) return { level: "PASS", flags: ["No major liquidity or concentration flags detected"] };
      if (security?.isHoneypot === true) return { level: "HIGH_RISK", flags };
      if (flags.every(f => f.endsWith("unavailable"))) return { level: "INCOMPLETE", flags };
      if (flags.length === 1) return { level: "CAUTION", flags };
      return { level: "HIGH_RISK", flags };
    })();

    res.statusCode = 200;
    res.setHeader("Content-Type", "application/json; charset=utf-8");
    res.end(
      JSON.stringify({
        ok: true,
        generatedAt: new Date().toISOString(),
        pool,
        backtest,
        security,
        topHolders,
        top10Pct,
        securityVerdict,
        jupiterUrl: `https://jup.ag/swap/${pool.quoteMint}-${pool.baseMint}`,
        solscanPoolUrl: `https://solscan.io/account/${pool.address}`,
        blinkUrl: `/api/actions/pool?address=${pool.address}`,
        provenance,
      })
    );
  } catch (err) {
    res.statusCode = 500;
    res.setHeader("Content-Type", "application/json; charset=utf-8");
    res.end(JSON.stringify({ ok: false, error: "Check the pool or mint address and try again." }));
  }
}
