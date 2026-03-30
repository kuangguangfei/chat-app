const path = require('path');

/** SPA 邀请短链：/join/:code → index.html（仅 6 位大写字母数字） */
function registerStaticPagesRoutes(app, deps) {
  const { publicDir } = deps;

  app.get('/join/:code', (req, res, next) => {
    const code = req.params.code;
    if (/^[A-Z0-9]{6}$/.test(code)) {
      res.sendFile(path.join(publicDir, 'index.html'));
    } else {
      next();
    }
  });
}

module.exports = { registerStaticPagesRoutes };
