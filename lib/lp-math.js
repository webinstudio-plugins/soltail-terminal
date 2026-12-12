// Scenario model over observed hourly candles. Fees use estimated active liquidity.

/**
 * Compute full-range (x*y=k) impermanent loss given price ratio r = P_end / P_start.
 * Returns negative decimal (e.g. -0.0572 means -5.72% vs 50/50 HODL).
 */
export function fullRangeIL(priceRatio) {
  if (!Number.isFinite(priceRatio) || priceRatio <= 0) return 0;
  return (2 * Math.sqrt(priceRatio)) / (1 + priceRatio) - 1;
}

/**
 * Compute concentrated liquidity (CLMM) value vs the same starting tokens held for range [Pa, Pb]
 * entered at P0 and evaluated at P1.
 * Standard Uniswap v3 formula for an entry around P0 (Pa < P0 < Pb).
 */
export function clmmPositionVsHodl(p0, p1, pa, pb) {
  if (!(p0 > 0 && p1 > 0 && pa > 0 && pb > pa && pa < p0 && p0 < pb)) {
    return { ilRatio: fullRangeIL(p1 / p0), concentrationFactor: 1 };
  }
  const sp0 = Math.sqrt(p0);
  const sp1 = Math.sqrt(p1);
  const spa = Math.sqrt(pa);
  const spb = Math.sqrt(pb);

  // Initial token amounts x0 (base) and y0 (quote) for liquidity L = 1
  const x0 = (spb - sp0) / (sp0 * spb);
  const y0 = sp0 - spa;
  const v0 = x0 * p0 + y0;

  // HODL value of the exact initial deposit at price p1
  const vHodl = x0 * p1 + y0;

  // LP value at p1
  let x1 = 0;
  let y1 = 0;
  if (p1 <= pa) {
    x1 = (spb - spa) / (spa * spb);
    y1 = 0;
  } else if (p1 >= pb) {
    x1 = 0;
    y1 = spb - spa;
  } else {
    x1 = (spb - sp1) / (sp1 * spb);
    y1 = sp1 - spa;
  }
  const vLp = x1 * p1 + y1;

  // Capital efficiency multiplier relative to full-range around P0:
  // ~ 1 / (1 - sqrt(Pa/P0)) for symmetric geometric range, capped realistically at 12x
  const eff = 1 / Math.max(1 - Math.sqrt(pa / p0), 0.08);
  const concentrationFactor = Math.min(eff, 12);

  return {
    ilRatio: vHodl > 0 ? vLp / vHodl - 1 : 0,
    hodlReturn: v0 > 0 ? vHodl / v0 - 1 : 0,
    lpPriceReturn: v0 > 0 ? vLp / v0 - 1 : 0,
    concentrationFactor,
  };
}

/**
 * Run a deterministic historical backtest over real OHLCV candles:
 * candles: Array of [timestampSec, open, high, low, close, volumeUsd] sorted ascending
 */
export function runLpBacktest({
  candles,
  capitalUsd = 5000,
  reserveUsd = 500000,
  feeBps = 25,
  rangePct = 15, // 0 => full range, e.g. 15 => [P0 * 0.85, P0 * 1.15]
}) {
  if (!Array.isArray(candles) || candles.length < 2) {
    return null;
  }
  if (![capitalUsd, reserveUsd, feeBps, rangePct].every(Number.isFinite) ||
      capitalUsd <= 0 || reserveUsd <= 0 || feeBps < 0 || rangePct < 0 || rangePct >= 100) return null;
  const sorted = candles.filter(c => Array.isArray(c) && c.length >= 6 &&
    c.slice(0,6).every(n => n != null && Number.isFinite(Number(n))) &&
    c[1] > 0 && c[4] > 0 && c[5] >= 0).sort((a,b) => a[0] - b[0]);
  if (sorted.length < 2) return null;
  const pStart = Number(sorted[0][1] || sorted[0][4]);
  const pEnd = Number(sorted[sorted.length - 1][4]);
  const isFullRange = !rangePct || rangePct <= 0;

  const pLow = isFullRange ? 0 : pStart * (1 - rangePct / 100);
  const pHigh = isFullRange ? Infinity : pStart * (1 + rangePct / 100);

  let inRangeCandles = 0;
  let totalVolumeUsd = 0;
  let inRangeVolumeUsd = 0;
  let minObserved = Infinity;
  let maxObserved = -Infinity;

  const series = [];
  for (const c of sorted) {
    const [ts, o, h, l, cl, vol] = c.map(Number);
    minObserved = Math.min(minObserved, l);
    maxObserved = Math.max(maxObserved, h);
    totalVolumeUsd += vol;

    const inside = isFullRange || (cl >= pLow && cl <= pHigh);
    if (inside) {
      inRangeCandles += 1;
      inRangeVolumeUsd += vol;
    }
    series.push({ ts, open: o, high: h, low: l, close: cl, volume: vol, inside });
  }

  const timeInRangePct = (inRangeCandles / sorted.length) * 100;
  const priceChangePct = ((pEnd - pStart) / pStart) * 100;

  // Realized volatility (annualized from hourly log returns)
  const logReturns = [];
  for (let i = 1; i < sorted.length; i++) {
    const prev = Number(sorted[i - 1][4]);
    const curr = Number(sorted[i][4]);
    if (prev > 0 && curr > 0) logReturns.push(Math.log(curr / prev));
  }
  const mean = logReturns.reduce((s, x) => s + x, 0) / Math.max(logReturns.length, 1);
  const variance = logReturns.reduce((s, x) => s + (x - mean) ** 2, 0) / Math.max(logReturns.length - 1, 1);
  const hourlyVol = Math.sqrt(variance);
  // Timestamps label the starts of bars. Include the last observed hour.
  const periodDays = (sorted.at(-1)[0] - sorted[0][0] + 3600) / 86400;
  const barsPerYear = (sorted.length / periodDays) * 365;
  const annualizedVolPct = hourlyVol * Math.sqrt(barsPerYear) * 100;

  let ilRatio, hodlReturn, lpPriceReturn, concentrationFactor;
  if (isFullRange) {
    const r = pEnd / pStart;
    ilRatio = fullRangeIL(r);
    hodlReturn = 0.5 * (r - 1);
    lpPriceReturn = Math.sqrt(r) - 1;
    concentrationFactor = 1;
  } else {
    const res = clmmPositionVsHodl(pStart, pEnd, pLow, pHigh);
    ilRatio = res.ilRatio;
    hodlReturn = res.hodlReturn;
    lpPriceReturn = res.lpPriceReturn;
    concentrationFactor = res.concentrationFactor;
  }

  // Fee revenue over observed candles:
  // User share of active pool liquidity ≈ capitalUsd / (reserveUsd + capitalUsd)
  // Concentration is a scenario assumption. A position cannot earn more than all pool fees.
  // (since other LPs also concentrate liquidity around spot).
  const realisticActiveBoost = isFullRange ? 1 : Math.min(Math.sqrt(concentrationFactor), 3.5);
  const poolShare = capitalUsd / Math.max(reserveUsd + capitalUsd, 1);
  const earnedFeesUsd = inRangeVolumeUsd * (feeBps / 10000) * Math.min(1, poolShare * realisticActiveBoost);
  const feeReturnPct = (earnedFeesUsd / capitalUsd) * 100;
  const annualizedFeeAprPct = feeReturnPct * (365 / periodDays);

  const hodlEndUsd = capitalUsd * (1 + hodlReturn);
  const lpPriceEndUsd = capitalUsd * (1 + lpPriceReturn);
  const lpTotalEndUsd = lpPriceEndUsd + earnedFeesUsd;
  const ilUsd = lpPriceEndUsd - hodlEndUsd;
  const netVsHodlUsd = lpTotalEndUsd - hodlEndUsd;
  const netVsHodlPct = (netVsHodlUsd / capitalUsd) * 100;

  let riskFlag = "BALANCED";
  if (timeInRangePct < 45) riskFlag = "HIGH_OUT_OF_RANGE_RISK";
  else if (Math.abs(ilRatio * 100) > feeReturnPct * 1.5 && netVsHodlUsd < 0) riskFlag = "IL_EXCEEDS_FEES";
  else if (annualizedVolPct > 120) riskFlag = "HIGH_VOLATILITY";

  return {
    periodDays: Number(periodDays.toFixed(1)),
    candleCount: sorted.length,
    pStart,
    pEnd,
    pLow: isFullRange ? null : pLow,
    pHigh: isFullRange ? null : pHigh,
    minObserved,
    maxObserved,
    priceChangePct: Number(priceChangePct.toFixed(2)),
    annualizedVolPct: Number(annualizedVolPct.toFixed(1)),
    timeInRangePct: Number(timeInRangePct.toFixed(1)),
    totalVolumeUsd: Number(totalVolumeUsd.toFixed(2)),
    inRangeVolumeUsd: Number(inRangeVolumeUsd.toFixed(2)),
    realisticActiveBoost: Number(realisticActiveBoost.toFixed(2)),
    earnedFeesUsd: Number(earnedFeesUsd.toFixed(2)),
    feeReturnPct: Number(feeReturnPct.toFixed(2)),
    annualizedFeeAprPct: Number(annualizedFeeAprPct.toFixed(1)),
    ilPct: Number((ilRatio * 100).toFixed(2)),
    ilUsd: Number(ilUsd.toFixed(2)),
    hodlEndUsd: Number(hodlEndUsd.toFixed(2)),
    lpTotalEndUsd: Number(lpTotalEndUsd.toFixed(2)),
    netVsHodlUsd: Number(netVsHodlUsd.toFixed(2)),
    netVsHodlPct: Number(netVsHodlPct.toFixed(2)),
    riskFlag,
    series,
  };
}
