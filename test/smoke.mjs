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

console.log("All LP math unit checks passed:", {
  il2xPct: Number((il2x * 100).toFixed(3)),
  sampleFeeUsd: bt.earnedFeesUsd,
  sampleAprPct: bt.annualizedFeeAprPct,
});
