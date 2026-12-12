// Server-side CoinGecko Pro API client with TTL cache.
// Never exposes COINGECKO_PRO_API_KEY to the browser or git.

const DEFAULT_BASE = "https://pro-api.coingecko.com/api/v3";
const cache = new Map();

export function getApiKey() {
  const key = process.env.COINGECKO_PRO_API_KEY || "";
  if (!key) {
    throw new Error("Missing COINGECKO_PRO_API_KEY environment variable. Add it to .env.local or Vercel Environment Variables.");
  }
  return key.trim();
}

export async function cgFetch(path, ttlMs = 45_000) {
  const now = Date.now();
  const cached = cache.get(path);
  if (cached && now - cached.ts < ttlMs) {
    return { data: cached.data, cached: true, endpoint: path, fetchedAt: new Date(cached.ts).toISOString() };
  }

  const key = getApiKey();
  const url = `${DEFAULT_BASE}${path}`;
  const res = await fetch(url, {
    signal: AbortSignal.timeout(12000),
    headers: {
      "x-cg-pro-api-key": key,
      accept: "application/json",
    },
  });

  if (!res.ok) {
    const error = new Error("CoinGecko could not return the requested data.");
    error.status = res.status;
    throw error;
  }

  const data = await res.json();
  if (cache.size >= 320) cache.delete(cache.keys().next().value);
  cache.set(path, { ts: now, data });
  return { data, cached: false, endpoint: path, fetchedAt: new Date(now).toISOString() };
}

export function extractTokenId(relObj) {
  const raw = relObj?.data?.id || "";
  return raw.startsWith("solana_") ? raw.slice("solana_".length) : raw;
}

export function normalizePool(pool, includedMap = new Map(), category = "crypto") {
  const a = pool?.attributes || {};
  const rel = pool?.relationships || {};
  const baseMint = extractTokenId(rel.base_token);
  const quoteMint = extractTokenId(rel.quote_token);
  const dexId = rel.dex?.data?.id || "solana-dex";
  const baseMeta = includedMap.get(rel.base_token?.data?.id) || {};
  const dexMeta = includedMap.get(`dex:${dexId}`) || {};

  const reserveUsd = Number(a.reserve_in_usd || 0);
  const vol24h = Number(a.volume_usd?.h24 || 0);
  const vol6h = Number(a.volume_usd?.h6 || 0);
  const vol1h = Number(a.volume_usd?.h1 || 0);
  const priceUsd = Number(a.base_token_price_usd || a.token_price_usd || 0);
  const change24h = Number(a.price_change_percentage?.h24 || 0);
  const change1h = Number(a.price_change_percentage?.h1 || 0);
  const buys24h = Number(a.transactions?.h24?.buys || 0);
  const sells24h = Number(a.transactions?.h24?.sells || 0);
  const totalTx24h = buys24h + sells24h;
  const buyRatio = totalTx24h > 0 ? (buys24h / totalTx24h) * 100 : 50;

  // Constant-product approx price impact for a trade of size S against half-pool reserve R = reserveUsd / 2:
  // impact ≈ S / (R + S)
  const halfReserve = Math.max(reserveUsd / 2, 1);
  const impact1k = (1000 / (halfReserve + 1000)) * 100;
  const impact10k = (10000 / (halfReserve + 10000)) * 100;
  const impact50k = (50000 / (halfReserve + 50000)) * 100;

  // Model input for the screener. The backtest accepts a user-selected fee tier.
  const defaultFeeBps = 25;
  const turnover = reserveUsd > 0 ? vol24h / reserveUsd : 0;
  const rawFeeApr = reserveUsd > 0 ? ((vol24h * (defaultFeeBps / 10000)) / reserveUsd) * 365 * 100 : 0;

  let liquidityTier = "THIN";
  if (reserveUsd >= 1_000_000 && impact10k < 1.5) liquidityTier = "DEEP";
  else if (reserveUsd >= 150_000 && impact10k < 6) liquidityTier = "MODERATE";

  return {
    id: pool.id,
    address: a.address,
    name: a.name || "Unknown Pool",
    category,
    dexId,
    dexName: dexMeta.name || dexId,
    baseMint,
    quoteMint,
    baseSymbol: baseMeta.symbol || (a.name || "").split("/")[0]?.trim() || "",
    baseImage: /^https:\/\/(?:coin-images|assets)\.coingecko\.com\//.test(baseMeta.image_url) ? baseMeta.image_url : null,
    poolCreatedAt: a.pool_created_at || null,
    priceUsd,
    fdvUsd: Number(a.fdv_usd || 0),
    marketCapUsd: Number(a.market_cap_usd || 0),
    reserveUsd,
    vol24h,
    vol6h,
    vol1h,
    change24h,
    change1h,
    buys24h,
    sells24h,
    buyRatio: Number(buyRatio.toFixed(1)),
    turnover: Number(turnover.toFixed(2)),
    rawFeeApr: Number(Math.min(rawFeeApr, 9999).toFixed(1)),
    defaultFeeBps,
    impact1k: Number(impact1k.toFixed(3)),
    impact10k: Number(impact10k.toFixed(2)),
    impact50k: Number(impact50k.toFixed(2)),
    liquidityTier,
  };
}

export function buildIncludedMap(included = []) {
  const map = new Map();
  for (const item of included) {
    if (item.type === "token") map.set(item.id, item.attributes || {});
    if (item.type === "dex") map.set(`dex:${item.id}`, item.attributes || {});
  }
  return map;
}
