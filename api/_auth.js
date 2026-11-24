
const crypto = require("node:crypto");

const COOKIE = "portfolio_session";
const TTL_SECONDS = 60 * 60 * 24 * 7;

function sign(value, secret) {
  return crypto.createHmac("sha256", secret).update(value).digest("base64url");
}
function parseCookies(header = "") {
  return Object.fromEntries(header.split(";").map(v => v.trim()).filter(Boolean).map(v => {
    const i = v.indexOf("=");
    return i < 0 ? [v, ""] : [v.slice(0, i), decodeURIComponent(v.slice(i + 1))];
  }));
}
function issueToken(secret) {
  const payload = Buffer.from(JSON.stringify({ exp: Math.floor(Date.now()/1000) + TTL_SECONDS })).toString("base64url");
  return `${payload}.${sign(payload, secret)}`;
}
function validToken(token, secret) {
  if (!token || !secret) return false;
  const parts = token.split(".");
  if (parts.length !== 2) return false;
  const expected = Buffer.from(sign(parts[0], secret));
  const actual = Buffer.from(parts[1]);
  if (expected.length !== actual.length || !crypto.timingSafeEqual(expected, actual)) return false;
  try { return JSON.parse(Buffer.from(parts[0], "base64url").toString()).exp > Math.floor(Date.now()/1000); }
  catch { return false; }
}
function cookieHeader(value, maxAge) {
  return `${COOKIE}=${encodeURIComponent(value)}; Path=/; HttpOnly; Secure; SameSite=Strict; Max-Age=${maxAge}`;
}
function isAuthenticated(req) {
  const secret = process.env.SESSION_SECRET;
  const token = parseCookies(req.headers.cookie)[COOKIE];
  return Boolean(secret && validToken(token, secret));
}
function requireAuth(req, res) {
  if (isAuthenticated(req)) return true;
  res.status(401).json({ error: "Not authenticated" });
  return false;
}
module.exports = { COOKIE, TTL_SECONDS, issueToken, cookieHeader, requireAuth, isAuthenticated };
