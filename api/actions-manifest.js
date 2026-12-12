import { actionHeaders } from "../lib/action-headers.js";

export default function handler(req, res) {
  actionHeaders(res);
  if (req.method === "OPTIONS") {
    res.statusCode = 204;
    return res.end();
  }
  res.statusCode = 200;
  res.end(
    JSON.stringify({
      rules: [
        { pathPattern: "/api/actions/pool", apiPath: "/api/actions/pool" },
      ],
    })
  );
}
