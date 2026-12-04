// Solana Actions / Blinks manifest (actions.json)
export default function handler(req, res) {
  res.statusCode = 200;
  res.setHeader("Access-Control-Allow-Origin", "*");
  res.setHeader("Content-Type", "application/json; charset=utf-8");
  res.end(
    JSON.stringify({
      rules: [
        { pathPattern: "/api/actions/pool*", apiPath: "/api/actions/pool*" },
      ],
    })
  );
}
