import { cgFetch } from "../lib/coingecko.js";

const SOL_MINT = "So11111111111111111111111111111111111111112";
const KNOWN_SYMBOLS = {
  EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v: "USDC",
  Es9vMFrzaCERmJfrF4H2FYD4KCoNkY11McCe8BenwNYB: "USDT",
  JUPyiwrYJFskUPiHa7hkeR8VUtAeFoSYbKedZNsDvCN: "JUP",
  DezXAZ8z7PnrnRJjz3wXBoRgixCa6xjnB7YaB1pPB263: "BONK",
  EKpQGSJtjMFqKZ9KQanSqYXRcF8fBopzLHYxdM65zcjm: "WIF",
  mSoLzYCxHdYgdzU16g5QSh3i5K3z3KZK7ytfqcJm7So: "mSOL",
  J1toso1uCk3RLmjorhTtrVwY9HJ7X8V9yYac6Y7kGCPn: "JitoSOL",
  HZ1JovNiVvGrGNiiYvEozEVgZ58xaU3RKwX8eACQBCt3: "PYTH",
  "4k3Dyjzvzp8eMZWUXbBCjEvwSkkk59S5iCNLY3QrkX6R": "RAY",
};
const RPC_URL = process.env.SOLANA_RPC_URL || "https://api.mainnet-beta.solana.com";

function isValidSolanaAddr(s) {
  return typeof s === "string" && /^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(s);
}

async function rpcCall(method, params) {
  const res = await fetch(RPC_URL, {
    method: "POST",
    signal: AbortSignal.timeout(12000),
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }),
  });
  const json = await res.json();
  if (json.error) throw new Error(json.error.message || "Solana RPC error");
  return json.result;
}

export default async function handler(req, res) {
  try {
    const urlObj = new URL(req.url, "http://localhost");
    const address = (urlObj.searchParams.get("address") || "").trim();
    if (!isValidSolanaAddr(address)) {
      res.statusCode = 400;
      res.setHeader("Content-Type", "application/json; charset=utf-8");
      res.end(JSON.stringify({ ok: false, error: "Invalid Solana wallet address." }));
      return;
    }

    // 1. Live Solana mainnet SOL balance + SPL token accounts
    const [balRes, tokRes, solPriceRes] = await Promise.all([
      rpcCall("getBalance", [address, { commitment: "confirmed" }]),
      rpcCall("getTokenAccountsByOwner", [
        address,
        { programId: "TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA" },
        { encoding: "jsonParsed" },
      ]),
      cgFetch(`/onchain/simple/networks/solana/token_price/${SOL_MINT}?include_24hr_price_change=true`, 30_000),
    ]);

    const solBalance = Number(balRes?.value || 0) / 1e9;
    const solPriceUsd = Number(solPriceRes.data?.data?.attributes?.token_prices?.[SOL_MINT] || 0);
    const solChange24h = Number(solPriceRes.data?.data?.attributes?.h24_price_change_percentage?.[SOL_MINT] || 0);

    const splRaw = (tokRes?.value || [])
      .map((item) => {
        const info = item.account?.data?.parsed?.info;
        const amount = Number(info?.tokenAmount?.uiAmount || 0);
        return { mint: info?.mint, amount };
      })
      .filter((x) => x.mint && x.amount > 0)
      .slice(0, 25);

    const provenance = [
      { endpoint: "Solana Mainnet RPC (getBalance + getTokenAccountsByOwner)", cached: false, fetchedAt: new Date().toISOString() },
      { endpoint: solPriceRes.endpoint, cached: solPriceRes.cached, fetchedAt: solPriceRes.fetchedAt },
    ];

    let priceMap = {};
    if (splRaw.length > 0) {
      const mints = splRaw.map((x) => x.mint).join(",");
      try {
        const pRes = await cgFetch(`/onchain/simple/networks/solana/token_price/${mints}?include_24hr_price_change=true`, 30_000);
        provenance.push({ endpoint: pRes.endpoint, cached: pRes.cached, fetchedAt: pRes.fetchedAt });
        priceMap = pRes.data?.data?.attributes?.token_prices || {};
      } catch {
        // Ignore if mints unpriced
      }
    }

    const holdings = [
      {
        mint: SOL_MINT,
        symbol: "SOL",
        amount: Number(solBalance.toFixed(6)),
        priceUsd: Number(solPriceUsd.toFixed(4)),
        valueUsd: Number((solBalance * solPriceUsd).toFixed(2)),
        change24h: Number(solChange24h.toFixed(2)),
      },
      ...splRaw
        .map((t) => {
          const p = Number(priceMap[t.mint] || 0);
          return {
            mint: t.mint,
            symbol: KNOWN_SYMBOLS[t.mint] || t.mint.slice(0, 4) + "…" + t.mint.slice(-4),
            amount: Number(t.amount.toFixed(6)),
            priceUsd: Number(p.toFixed(6)),
            valueUsd: Number((t.amount * p).toFixed(2)),
            change24h: null,
          };
        })
        .sort((a, b) => b.valueUsd - a.valueUsd),
    ];

    const totalValueUsd = Number(holdings.reduce((s, h) => s + h.valueUsd, 0).toFixed(2));

    res.statusCode = 200;
    res.setHeader("Content-Type", "application/json; charset=utf-8");
    res.end(
      JSON.stringify({
        ok: true,
        address,
        totalValueUsd,
        holdingsCount: holdings.length,
        holdings,
        provenance,
      })
    );
  } catch (err) {
    res.statusCode = 500;
    res.setHeader("Content-Type", "application/json; charset=utf-8");
    res.end(JSON.stringify({ ok: false, error: "Could not load this wallet. Please retry." }));
  }
}
