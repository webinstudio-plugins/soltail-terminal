import http from "node:http";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));

// Load .env.local or .env without external dependencies
for (const envName of [".env.local", ".env"]) {
  const envPath = path.join(__dirname, envName);
  if (fs.existsSync(envPath)) {
    const lines = fs.readFileSync(envPath, "utf8").split(/\r?\n/);
    for (const line of lines) {
      const trimmed = line.trim();
      if (!trimmed || trimmed.startsWith("#")) continue;
      const eq = trimmed.indexOf("=");
      if (eq === -1) continue;
      const k = trimmed.slice(0, eq).trim();
      const v = trimmed.slice(eq + 1).trim().replace(/^["']|["']$/g, "");
      if (!process.env[k]) process.env[k] = v;
    }
  }
}

const { default: overviewHandler } = await import("./api/overview.js");
const { default: poolHandler } = await import("./api/pool.js");
const { default: walletHandler } = await import("./api/wallet.js");
const { default: actionsManifestHandler } = await import("./api/actions-manifest.js");
const { default: actionsPoolHandler } = await import("./api/actions-pool.js");

const MIME = {
  ".html": "text/html; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".js": "application/javascript; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".ico": "image/x-icon",
};

const PORT = Number(process.env.PORT || 3099);
const PUBLIC_DIR = path.join(__dirname, "public");

const server = http.createServer(async (req, res) => {
  const urlObj = new URL(req.url || "/", `http://127.0.0.1:${PORT}`);
  const p = urlObj.pathname;

  if (p === "/api/overview") return overviewHandler(req, res);
  if (p === "/api/pool") return poolHandler(req, res);
  if (p === "/api/wallet") return walletHandler(req, res);
  if (p === "/actions.json" || p === "/api/actions-manifest") return actionsManifestHandler(req, res);
  if (p === "/api/actions/pool" || p === "/api/actions-pool") return actionsPoolHandler(req, res);

  // Static files
  let relPath = p === "/" ? "index.html" : p.replace(/^\/+/, "");
  const fullPath = path.resolve(PUBLIC_DIR, relPath);
  if (!fullPath.startsWith(PUBLIC_DIR) || !fs.existsSync(fullPath) || fs.statSync(fullPath).isDirectory()) {
    const fallback = path.join(PUBLIC_DIR, "index.html");
    res.statusCode = 200;
    res.setHeader("Content-Type", "text/html; charset=utf-8");
    fs.createReadStream(fallback).pipe(res);
    return;
  }

  const ext = path.extname(fullPath).toLowerCase();
  res.statusCode = 200;
  res.setHeader("Content-Type", MIME[ext] || "application/octet-stream");
  fs.createReadStream(fullPath).pipe(res);
});

server.listen(PORT, "127.0.0.1", () => {
  console.log(`SolTail Terminal running at http://127.0.0.1:${PORT}`);
});
