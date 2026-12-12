import assert from "node:assert/strict";
import { fullRangeIL, clmmPositionVsHodl, runLpBacktest } from "../lib/lp-math.js";

// 1. Verify full-range IL at 2x price move == 2*sqrt(2)/3 - 1 ≈ -5.719%
const il2x = fullRangeIL(2);
assert(Math.abs(il2x - -0.057190958) < 1e-5, `Expected ~-0.05719, got ${il2x}`);

// 2. Verify CLMM IL is strictly deeper than full-range for a 20% move inside a +-25% band
const clmm = clmmPositionVsHodl(100, 120, 75, 125);
assert(clmm.ilRatio < fullRangeIL(1.2), "CLMM IL should exceed full-range IL for same price move");
assert(clmm.concentrationFactor > 1, "Concentration factor must exceed 1");

// 3. Verify historical backtest output shape
const candles = Array.from({ length: 48 }, (_, i) => [
  1796000000 + i * 3600,
  100 + Math.sin(i / 4) * 5,
  102 + Math.sin(i / 4) * 5,
  98 + Math.sin(i / 4) * 5,
  100 + Math.sin((i + 1) / 4) * 5,
  120000,
]);
const bt = runLpBacktest({ candles, capitalUsd: 5000, reserveUsd: 1_000_000, feeBps: 25, rangePct: 15 });
assert.equal(bt.candleCount, 48);
assert.equal(bt.timeInRangePct, 100);
assert(bt.earnedFeesUsd > 0, "Earned fees should be positive");
assert.equal(bt.periodDays, 2, "48 hourly bars include the last hour");
const large = runLpBacktest({candles, capitalUsd: 1_000_000, reserveUsd: 1000, feeBps: 25, rangePct: 15});
assert(large.earnedFeesUsd <= large.inRangeVolumeUsd * .0025, "fees cannot exceed total pool fees");
const full = runLpBacktest({candles, rangePct:0});
assert.equal(full.timeInRangePct, 100);
assert.equal(full.realisticActiveBoost, 1);
assert.equal(full.pHigh, null);
assert.ok(Math.abs(full.lpTotalEndUsd - full.hodlEndUsd - full.netVsHodlUsd) <= .02);
assert.equal(runLpBacktest({candles: [candles[0], [1,2,3,4,null,0]]}), null);
assert.equal(runLpBacktest({candles, capitalUsd:NaN}), null);
assert.equal(runLpBacktest({candles, reserveUsd:0}), null);

console.log("All LP math unit checks passed:", {
  il2xPct: Number((il2x * 100).toFixed(3)),
  sampleFeeUsd: bt.earnedFeesUsd,
  sampleAprPct: bt.annualizedFeeAprPct,
});
