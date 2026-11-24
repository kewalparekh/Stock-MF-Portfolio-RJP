
const { isAuthenticated } = require("./_auth");
module.exports = function handler(req, res) {
  res.setHeader("Cache-Control", "no-store");
  return res.status(200).json({ authenticated: isAuthenticated(req) });
};
