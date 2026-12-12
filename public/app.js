const state = {
  overview: null,
  activeTab: "xstockPools",
  selectedPoolAddress: null,
  poolDetail: null,
  walletSources: [],
  poolRequest: 0,
  walletRequest: 0,
};

const $ = (id) => document.getElementById(id);

function escapeText(value) {
  const span = document.createElement("span");
  span.textContent = String(value ?? "");
  return span.innerHTML.replaceAll('"', "&quot;").replaceAll("'", "&#39;");
}

function fmtUsd(n, compact = true) {
  const v = Number(n || 0);
  if (!Number.isFinite(v)) return "—";
  if (compact) {
    if (Math.abs(v) >= 1e9) return `$${(v / 1e9).toFixed(2)}B`;
    if (Math.abs(v) >= 1e6) return `$${(v / 1e6).toFixed(2)}M`;
    if (Math.abs(v) >= 1e3) return `$${(v / 1e3).toFixed(1)}K`;
  }
  return `${v < 0 ? "-" : ""}$${Math.abs(v).toLocaleString("en-US", { maximumFractionDigits: 2 })}`;
}

function fmtPrice(p) {
  const v = Number(p || 0);
  if (!Number.isFinite(v) || v === 0) return "$0.00";
  if (v >= 100) return `$${v.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
  if (v >= 1) return `$${v.toFixed(4)}`;
  if (v >= 0.001) return `$${v.toFixed(6)}`;
  return `$${v.toExponential(3)}`;
}

function fmtAge(iso) {
  if (!iso || !Number.isFinite(Date.parse(iso))) return "—";
  const days = Math.max(0, Math.floor((Date.now() - new Date(iso).getTime()) / 86400000));
  if (days >= 365) return `${(days / 365).toFixed(1)}y`;
  if (days >= 30) return `${Math.floor(days / 30)}mo`;
  return `${days}d`;
}

function renderProvenance(items) {
  const list = $("provenanceList");
  list.innerHTML = items
    .map(
      (p) =>
        `<div class="prov-item">${p.endpoint.startsWith("/") ? "GET" : "POST"} ${escapeText(p.endpoint)} <span class="muted">(${p.cached ? "cache" : "live"} · ${escapeText(p.fetchedAt?.slice(0, 19).replace("T", " "))}Z)</span></div>`
    )
    .join("");
}

function renderScreener() {
  const list = $("poolList");
  if (!state.overview) return;
  const pools = state.overview[state.activeTab] || [];
  if (!pools.length) {
    list.innerHTML = `<div class="loading-box">No pools returned for this view.</div>`;
    return;
  }
  list.innerHTML = pools
    .map((p) => {
      const active = p.address === state.selectedPoolAddress ? "active" : "";
      const chgCls = p.change24h >= 0 ? "accent-emerald" : "accent-crimson";
      const chgSign = p.change24h >= 0 ? "+" : "";
      return `
        <button class="pool-row ${active}" aria-pressed="${Boolean(active)}" data-addr="${escapeText(p.address)}" type="button">
          <div>
            <div class="pr-name">${escapeText(p.name)}</div>
            <div class="pr-sub">${escapeText(p.dexName)} · <span class="${chgCls}">${chgSign}${p.change24h.toFixed(1)}%</span></div>
          </div>
          <div class="pr-val">
            <div>${fmtUsd(p.reserveUsd)}</div>
            <div class="muted">${fmtUsd(p.vol24h)}/d</div>
          </div>
          <div class="pr-val">
            <div>${p.impact10k}%</div>
            <span class="tier-badge tier-${p.liquidityTier}">${p.liquidityTier}</span>
          </div>
        </button>
      `;
    })
    .join("");

  list.querySelectorAll(".pool-row").forEach((btn) => {
    btn.addEventListener("click", () => {
      loadPool(btn.dataset.addr);
    });
  });
}

function renderOhlcvChart(bt) {
  const svg = $("ohlcvChart");
  if (!bt || !bt.series?.length) {
    svg.onpointermove = svg.onpointerdown = svg.onkeydown = null;
    svg.replaceChildren();
    $("chartRangeLabel").textContent = "Not enough valid hourly bars for this pool.";
    $("chartReadout").textContent = "";
    return;
  }

  const W = Math.max(302, svg.clientWidth), H = svg.clientHeight || 240;
  const padL = W < 500 ? 68 : 85, padR = 12, padT = 12, padB = 28;
  svg.setAttribute("viewBox", `0 0 ${W} ${H}`);
  const plotW = W - padL - padR;
  const plotH = H - padT - padB;

  const prices = bt.series.map((s) => s.close);
  let yMin = Math.min(...prices, bt.pLow || Infinity);
  let yMax = Math.max(...prices, bt.pHigh && Number.isFinite(bt.pHigh) ? bt.pHigh : -Infinity);
  if (!Number.isFinite(yMin) || !Number.isFinite(yMax) || yMin === yMax) {
    yMin = bt.pStart * 0.9;
    yMax = bt.pStart * 1.1;
  }
  const margin = (yMax - yMin) * 0.08;
  yMin = Math.max(0, yMin - margin);
  yMax += margin;

  const xOf = (i) => padL + (i / Math.max(bt.series.length - 1, 1)) * plotW;
  const yOf = (p) => padT + ((yMax - p) / (yMax - yMin)) * plotH;

  const maxVol = Math.max(...bt.series.map((s) => s.volume), 1);
  let out = "";

  // Horizontal grid + labels
  for (let g = 0; g <= 4; g++) {
    const val = yMin + ((yMax - yMin) * g) / 4;
    const y = yOf(val);
    out += `<line x1="${padL}" y1="${y}" x2="${W - padR}" y2="${y}" stroke="rgba(148,163,184,0.12)" stroke-width="1"/>`;
    out += `<text x="${padL - 8}" y="${y + 4}" text-anchor="end" fill="#8a9bb2" font-size="10.5" font-family="JetBrains Mono">${W < 500 && val >= 1 ? fmtUsd(val) : fmtPrice(val)}</text>`;
  }

  // CLMM Band Shading
  if (bt.pLow != null && bt.pHigh != null) {
    const yHigh = Math.max(padT, yOf(bt.pHigh));
    const yLow = Math.min(padT + plotH, yOf(bt.pLow));
    out += `<rect x="${padL}" y="${yHigh}" width="${plotW}" height="${Math.max(2, yLow - yHigh)}" fill="rgba(16,185,129,0.09)"/>`;
    out += `<line x1="${padL}" y1="${yHigh}" x2="${W - padR}" y2="${yHigh}" stroke="#38bdf8" stroke-dasharray="5,4" stroke-width="1.4"/>`;
    out += `<line x1="${padL}" y1="${yLow}" x2="${W - padR}" y2="${yLow}" stroke="#38bdf8" stroke-dasharray="5,4" stroke-width="1.4"/>`;
    $("chartRangeLabel").textContent = `Band: ${fmtPrice(bt.pLow)} — ${fmtPrice(bt.pHigh)} (Entry ${fmtPrice(bt.pStart)})`;
  } else {
    $("chartRangeLabel").textContent = `Full Range (x·y = k) · Entry ${fmtPrice(bt.pStart)}`;
  }

  // Volume bars along bottom 22% of plot
  const barW = Math.max(1, plotW / bt.series.length - 1);
  bt.series.forEach((s, i) => {
    const vh = (s.volume / maxVol) * (plotH * 0.24);
    const x = xOf(i) - barW / 2;
    const y = padT + plotH - vh;
    const fill = s.inside ? "rgba(16,185,129,0.22)" : "rgba(239,68,68,0.22)";
    out += `<rect x="${x}" y="${y}" width="${barW}" height="${vh}" fill="${fill}"/>`;
  });

  // Price line colored by inside/outside range
  for (let i = 1; i < bt.series.length; i++) {
    const a = bt.series[i - 1];
    const b = bt.series[i];
    const color = b.inside ? "#10b981" : "#ef4444";
    out += `<line x1="${xOf(i - 1)}" y1="${yOf(a.close)}" x2="${xOf(i)}" y2="${yOf(b.close)}" stroke="${color}" stroke-width="2.2" stroke-linecap="round"/>`;
  }

  // Timestamps
  const firstTs = new Date(bt.series[0].ts * 1000).toISOString().slice(5, 16).replace("T", " ");
  const midTs = new Date(bt.series[Math.floor(bt.series.length / 2)].ts * 1000).toISOString().slice(5, 16).replace("T", " ");
  const lastTs = new Date(bt.series[bt.series.length - 1].ts * 1000).toISOString().slice(5, 16).replace("T", " ");
  out += `<text x="${padL}" y="${H - 8}" fill="#8a9bb2" font-size="10.5" font-family="JetBrains Mono">${firstTs}Z</text>`;
  if (W > 480) out += `<text x="${padL + plotW / 2}" y="${H - 8}" text-anchor="middle" fill="#8a9bb2" font-size="10.5" font-family="JetBrains Mono">${midTs}Z</text>`;
  out += `<text x="${W - padR}" y="${H - 8}" text-anchor="end" fill="#8a9bb2" font-size="10.5" font-family="JetBrains Mono">${lastTs}Z</text>`;

  svg.innerHTML = out + '<line id="cursorLine" stroke="#e8eef7" stroke-dasharray="3 4" stroke-opacity=".6"/><circle id="cursorDot" r="4.5" fill="#e8eef7" stroke="#070a0f" stroke-width="2"/>';
  let index = bt.series.length - 1;
  function inspect(i) {
    index = Math.max(0, Math.min(bt.series.length - 1, i));
    const bar = bt.series[index];
    const at = new Date(bar.ts * 1000).toISOString().slice(5,16).replace("T"," ");
    $("chartReadout").textContent = `${at}Z · ${fmtPrice(bar.close)} · Vol ${fmtUsd(bar.volume)} · ${bar.inside ? "In range" : "Out of range"}`;
    const line = $("cursorLine");
    line.setAttribute("x1", xOf(index));
    line.setAttribute("x2", xOf(index));
    line.setAttribute("y1", padT);
    line.setAttribute("y2", H - padB);
    $("cursorDot").setAttribute("cx", xOf(index));
    $("cursorDot").setAttribute("cy", yOf(bar.close));
  }
  svg.onpointermove = svg.onpointerdown = e => {
    const x = e.clientX - svg.getBoundingClientRect().left - padL;
    inspect(Math.round((x / plotW) * (bt.series.length - 1)));
  };
  svg.onkeydown = e => {
    if (["ArrowLeft","ArrowRight"].includes(e.key)) {
      e.preventDefault();
      inspect(index + (e.key === "ArrowLeft" ? -1 : 1));
    }
  };
  inspect(index);
}

function renderPoolDetail(d) {
  state.poolDetail = d;
  const p = d.pool;
  state.selectedPoolAddress = p.address;
  renderScreener();

  $("heroName").textContent = p.name;
  $("heroDex").textContent = p.dexName;
  $("heroTier").textContent = `${p.liquidityTier} LIQUIDITY`;
  $("heroTier").className = `pill tier-${p.liquidityTier}`;
  $("heroAddr").textContent = p.address;
  $("heroPrice").textContent = fmtPrice(p.priceUsd);
  const sign = p.change24h >= 0 ? "+" : "";
  $("heroChange").textContent = `${sign}${p.change24h.toFixed(2)}% (24h)`;
  $("heroChange").className = `hero-chg mono ${p.change24h >= 0 ? "accent-emerald" : "accent-crimson"}`;

  const icon = $("heroImg");
  const fallback = document.querySelector('link[rel="icon"]').href;
  icon.onerror = () => { icon.onerror = null; icon.src = fallback; };
  icon.src = p.baseImage || fallback;
  icon.classList.remove("hidden");
  $("btnJupiter").href = d.jupiterUrl;
  $("btnSolscan").href = d.solscanPoolUrl;

  // Backtest KPIs
  const bt = d.backtest;
  if (bt) {
    $("kpiApr").textContent = `${bt.annualizedFeeAprPct.toLocaleString("en-US", { maximumFractionDigits: 1 })}%`;
    $("kpiFeeSub").textContent = `+${fmtUsd(bt.earnedFeesUsd, false)} (${bt.feeReturnPct}%) over ${bt.periodDays}d · ${bt.realisticActiveBoost}× boost`;
    $("kpiIl").textContent = `${bt.ilPct.toFixed(2)}%`;
    $("kpiIlSub").textContent = `${fmtUsd(bt.ilUsd, false)} vs holding (price ${bt.priceChangePct >= 0 ? "+" : ""}${bt.priceChangePct}%)`;
    const netEl = $("kpiNet");
    netEl.textContent = `${bt.netVsHodlUsd >= 0 ? "+" : ""}${fmtUsd(bt.netVsHodlUsd, false)}`;
    netEl.className = `kpi-v mono ${bt.netVsHodlUsd >= 0 ? "accent-emerald" : "accent-crimson"}`;
    $("kpiNetSub").textContent = `LP End ${fmtUsd(bt.lpTotalEndUsd, false)} vs HODL ${fmtUsd(bt.hodlEndUsd, false)} (${bt.netVsHodlPct >= 0 ? "+" : ""}${bt.netVsHodlPct}%)`;
    $("kpiTir").textContent = `${bt.timeInRangePct}%`;
    $("kpiVolSub").textContent = `Annualized Vol: ${bt.annualizedVolPct}% · ${bt.candleCount} hourly bars`;

    const rb = $("lpRiskBadge");
    rb.textContent = bt.riskFlag.replaceAll("_", " ");
    rb.className = `verdict-pill ${bt.riskFlag === "BALANCED" ? "v-good" : bt.riskFlag === "HIGH_VOLATILITY" ? "v-warn" : "v-bad"}`;
  } else {
    for (const id of ["kpiApr","kpiFeeSub","kpiIl","kpiIlSub","kpiNet","kpiNetSub","kpiTir","kpiVolSub"]) $(id).textContent = "—";
    $("lpRiskBadge").textContent = "INSUFFICIENT DATA";
    $("lpRiskBadge").className = "verdict-pill v-warn";
  }
  renderOhlcvChart(bt);

  // Execution Depth & Order Flow
  $("imp1k").textContent = `${p.impact1k}%`;
  $("imp10k").textContent = `${p.impact10k}%`;
  $("imp10k").className = `impact-v mono ${p.impact10k < 1.5 ? "accent-emerald" : p.impact10k < 5 ? "accent-amber" : "accent-crimson"}`;
  $("imp50k").textContent = `${p.impact50k}%`;
  $("imp50k").className = `impact-v mono ${p.impact50k < 5 ? "accent-emerald" : p.impact50k < 12 ? "accent-amber" : "accent-crimson"}`;
  $("flowLabel").textContent = `${p.buys24h} Buys (${p.buyRatio}%) / ${p.sells24h} Sells`;
  $("flowBuyBar").style.width = `${p.buyRatio}%`;
  $("kvTvl").textContent = fmtUsd(p.reserveUsd);
  $("kvVol").textContent = fmtUsd(p.vol24h);
  $("kvTurn").textContent = `${p.turnover}×`;
  $("kvAge").textContent = fmtAge(p.poolCreatedAt);

  const ev = $("execVerdict");
  ev.textContent = d.securityVerdict.level;
  ev.className = `verdict-pill ${d.securityVerdict.level === "PASS" ? "v-good" : d.securityVerdict.level === "CAUTION" ? "v-warn" : "v-bad"}`;
  $("securityFlags").innerHTML = d.securityVerdict.flags
    .map((f) => `<div class="flag-item ${d.securityVerdict.level === "PASS" ? "ok" : ""}">${escapeText(f)}</div>`)
    .join("");

  // Token Security & Top Holders
  const gt = d.security?.gtScore;
  const gtPill = $("gtScorePill");
  gtPill.textContent = gt != null ? `GT Score ${gt}/100` : "GT Score N/A";
  gtPill.className = `verdict-pill ${gt >= 75 ? "v-good" : gt >= 55 ? "v-warn" : "v-bad"}`;

  const det = d.security?.gtScoreDetails || {};
  $("gtBreakdown").innerHTML = Object.entries(det)
    .filter(([, v]) => v != null && Number.isFinite(Number(v)))
    .map(([k, v]) => `<span class="gt-chip">${escapeText(k)}: ${Number(v).toFixed(0)}</span>`)
    .join("");

  $("top10Pct").textContent = d.topHolders?.length ? `${d.top10Pct}%` : "N/A";
  $("top10Pct").className = `mono ${d.top10Pct >= 70 ? "accent-crimson" : d.top10Pct >= 45 ? "accent-amber" : "accent-emerald"}`;

  if (d.topHolders?.length) {
    $("holdersList").innerHTML = d.topHolders
      .map(
        (h) => `
        <div class="h-row">
          <span class="mono muted">#${escapeText(h.rank)} ${escapeText(h.address?.slice(0, 4))}…${escapeText(h.address?.slice(-4))}</span>
          <div class="h-bar-bg"><div class="h-bar" style="width:${Math.min(100, h.percentage)}%"></div></div>
          <span class="mono num">${h.percentage}%</span>
        </div>`
      )
      .join("");
  } else {
    $("holdersList").innerHTML = `<div class="muted">Top-holder data unavailable for this token mint.</div>`;
  }

  $("blinkPreview").classList.add("hidden");
  $("btnBlink").setAttribute("aria-expanded","false");
  renderProvenance([...(state.overview?.provenance || []), ...(d.provenance || []), ...state.walletSources]);
}

async function loadPool(address) {
  if (!$("ctrlCapital").reportValidity()) return;
  if (!/^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(address)) return;
  const request = ++state.poolRequest;
  $("poolNotice").hidden = true;
  $("heroActions").inert = true;
  $("blinkPreview").classList.add("hidden");
  $("btnBlink").setAttribute("aria-expanded", "false");
  $("btnRunSim").disabled = $("btnBlink").disabled = true;
  const capital = $("ctrlCapital").value || 5000;
  const feeBps = $("ctrlFee").value || 25;
  const rangePct = $("ctrlRange").value ?? 15;
  const hours = $("ctrlHours").value || 168;
  $("heroName").textContent = "Loading live pool & OHLCV…";
  try {
    const res = await fetch(
      `/api/pool?address=${encodeURIComponent(address)}&capital=${capital}&feeBps=${feeBps}&rangePct=${rangePct}&hours=${hours}`
    );
    const data = await res.json();
    if (request !== state.poolRequest) return;
    if (!data.ok) throw new Error(data.error || "Failed to inspect pool");
    renderPoolDetail(data);
  } catch (err) {
    if (request !== state.poolRequest) return;
    $("heroName").textContent = state.poolDetail ? state.poolDetail.pool.name : "No pool selected";
    // A temporary lookup failure must not make a valid form impossible to resubmit.
    $("poolMessage").textContent = state.poolDetail
      ? "Pool refresh failed. The figures below are from the last successful request."
      : "Pool unavailable. Check the pool address or token mint, then try again.";
    $("retryPool").onclick = () => loadPool(address);
    $("poolNotice").hidden = false;
    $("poolNotice").scrollIntoView({ block: "nearest" });
  } finally {
    if (request === state.poolRequest) {
      $("heroActions").hidden = !state.poolDetail || !$("poolNotice").hidden;
      $("heroActions").inert = false;
      $("btnRunSim").disabled = $("btnBlink").disabled = !state.poolDetail;
    }
  }
}

async function loadOverview() {
  $("sumUpdated").textContent = "Loading…";
  $("poolList").innerHTML = '<div class="loading-box">Fetching Solana pools…</div>';
  try {
    const res = await fetch("/api/overview");
    const data = await res.json();
    if (!data.ok) throw new Error(data.error || "Failed to load overview");
    state.overview = data;

    $("sumXCount").textContent = String(data.summary.xstockCount);
    $("sumXTvl").textContent = fmtUsd(data.summary.xstockTotalTvl);
    $("sumXVol").textContent = fmtUsd(data.summary.xstockTotalVol24h);
    $("sumTopTvl").textContent = fmtUsd(data.summary.topSolanaTotalTvl);
    $("sumTopVol").textContent = fmtUsd(data.summary.topSolanaTotalVol24h);
    $("sumUpdated").textContent = data.generatedAt.slice(11, 19) + " UTC";

    renderScreener();
    const qsPool = new URLSearchParams(location.search).get("pool");
    const initial = (/^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(qsPool) && qsPool) || data.xstockPools?.[0]?.address || data.topPools?.[0]?.address;
    if (initial && state.poolRequest === 0) loadPool(initial);
  } catch (err) {
    $("sumUpdated").textContent = "Unavailable";
    $("poolList").innerHTML = '<div class="loading-box" role="alert"><p>Pool list unavailable.</p><br><button id="retryOverview" type="button" class="btn-outline">Reload pools</button></div>';
    $("retryOverview").onclick = loadOverview;
  }
}

async function scanWallet(address) {
  const request = ++state.walletRequest;
  const out = $("walletOutput");
  out.innerHTML = `<div class="muted">Querying Solana Mainnet RPC + CoinGecko Pro token prices…</div>`;
  try {
    const res = await fetch(`/api/wallet?address=${encodeURIComponent(address)}`);
    const d = await res.json();
    if (request !== state.walletRequest) return;
    if (!d.ok) throw new Error(d.error || "Wallet scan failed");
    state.walletSources = d.provenance || [];
    out.innerHTML = `
      <div class="wallet-total mono accent-emerald">Total Valued: ${fmtUsd(d.totalValueUsd, false)} <span class="muted" style="font-size:11.5px;font-weight:500">(${d.holdingsCount} assets)</span></div>
      ${d.holdings
        .slice(0, 8)
        .map(
          (h) => `
        <div class="w-row">
          <span>${escapeText(h.symbol)} <span class="muted">(${h.amount})</span></span>
          <span>${fmtUsd(h.valueUsd, false)}</span>
        </div>`
        )
        .join("")}
    `;
    renderProvenance([...(state.overview?.provenance || []), ...(state.poolDetail?.provenance || []), ...(d.provenance || [])]);
  } catch (err) {
    if (request !== state.walletRequest) return;
    out.innerHTML = `<div class="accent-crimson">${escapeText(err.message)}</div>`;
  }
}

// Event wiring
new ResizeObserver(() => {
  if (state.poolDetail?.backtest) renderOhlcvChart(state.poolDetail.backtest);
}).observe($("ohlcvChart"));
$("screenerTabs").querySelectorAll(".tab").forEach((t) => {
  t.addEventListener("click", () => {
    $("screenerTabs").querySelectorAll(".tab").forEach((x) => x.classList.remove("active"));
    t.classList.add("active");
    document.querySelectorAll("#screenerTabs .tab").forEach(x => x.setAttribute("aria-pressed", String(x === t)));
    state.activeTab = t.dataset.tab;
    $("poolList").scrollTop = 0;
    renderScreener();
  });
});

$("btnRunSim").addEventListener("click", () => {
  if (state.selectedPoolAddress) loadPool(state.selectedPoolAddress);
});

$("jumpForm").addEventListener("submit", (e) => {
  e.preventDefault();
  const val = $("jumpInput").value.trim();
  if (val) loadPool(val);
});

$("walletForm").addEventListener("submit", (e) => {
  e.preventDefault();
  const val = $("walletInput").value.trim();
  if (val) scanWallet(val);
});

$("btnSampleWallet").addEventListener("click", () => {
  // Public sample address.
  const sample = "vines1vzrYbzLMRdu58ou5XTby4qAqVRLmqo36NKPTg";
  $("walletInput").value = sample;
  scanWallet(sample);
});

$("connectWalletBtn").addEventListener("click", async () => {
  const provider = window.solana || window.phantom?.solana || window.solflare;
  if (!provider) {
    $("walletOutput").textContent = "Open in Phantom or Solflare, paste a public address or try the sample wallet.";
    $("walletInput").focus();
    return;
  }
  try {
    const resp = await provider.connect();
    const pubkey = resp?.publicKey?.toString() || provider.publicKey?.toString();
    if (pubkey) {
      $("connectWalletBtn").textContent = `${pubkey.slice(0, 4)}…${pubkey.slice(-4)}`;
      $("walletInput").value = pubkey;
      scanWallet(pubkey);
    }
  } catch (err) {
    console.warn("Wallet connection cancelled", err);
  }
});

$("btnBlink").addEventListener("click", async () => {
  if (!state.poolDetail?.blinkUrl) return;
  const pre = $("blinkPreview");
  const request = state.poolRequest;
  const opened = pre.classList.toggle("hidden") === false;
  $("btnBlink").setAttribute("aria-expanded",String(opened));
  if (!opened) return;
  pre.textContent = "Fetching Solana Action / Blink JSON…";
  try {
    const res = await fetch(state.poolDetail.blinkUrl);
    const json = await res.json();
    if (!res.ok || json.type !== "action") throw new Error("Action unavailable");
    if (request === state.poolRequest) pre.textContent = JSON.stringify(json, null, 2);
  } catch (err) {
    if (request === state.poolRequest) pre.textContent = "Preview unavailable. Close and reopen to retry.";
  }
});

loadOverview();
