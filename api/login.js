
const crypto = require("node:crypto");
const { issueToken, cookieHeader, TTL_SECONDS } = require("./_auth");

module.exports = async function handler(req, res) {
  if (req.method !== "POST") return res.status(405).json({ error: "Method not allowed" });
  const { APP_PASSWORD, SESSION_SECRET } = process.env;
  if (!APP_PASSWORD || !SESSION_SECRET) return res.status(500).json({ error: "Login is not configured. Check Vercel environment variables." });
  const password = typeof req.body?.password === "string" ? req.body.password : "";
  const a = Buffer.from(password);
  const b = Buffer.from(APP_PASSWORD);
  const match = a.length === b.length && crypto.timingSafeEqual(a, b);
  if (!match) return res.status(401).json({ error: "Incorrect password. Please try again." });
  res.setHeader("Set-Cookie", cookieHeader(issueToken(SESSION_SECRET), TTL_SECONDS));
  res.setHeader("Cache-Control", "no-store");
  return res.status(200).json({ ok: true });
};
