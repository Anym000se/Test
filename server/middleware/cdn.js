const crypto = require('crypto');
const fs = require('fs');
const path = require('path');

// Serve widget files with CDN-friendly headers.
// Versioned path /widget/v1/filename.js gets long-lived cache.
// Unversioned /widget/filename.js gets short cache + ETag for dev.
function cdnWidget(widgetDir) {
  return (req, res, next) => {
    // Strip version segment: /widget/v1/foo.js → foo.js
    const versioned = /^\/v\d+\/(.+)$/.test(req.path);
    const filename = versioned ? req.path.replace(/^\/v\d+\//, '') : req.path.replace(/^\//, '');

    if (!filename || path.extname(filename) !== '.js') return next();

    const filePath = path.join(widgetDir, filename);
    if (!fs.existsSync(filePath)) return next();

    const content = fs.readFileSync(filePath);
    const etag = `"${crypto.createHash('md5').update(content).digest('hex')}"`;

    if (req.headers['if-none-match'] === etag) {
      return res.status(304).end();
    }

    if (versioned) {
      // Immutable — safe to cache forever because URL contains version
      res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
    } else {
      // Short cache for unversioned (dev / dashboard embed snippets)
      res.setHeader('Cache-Control', 'public, max-age=300, must-revalidate');
    }

    res.setHeader('ETag', etag);
    res.setHeader('Content-Type', 'application/javascript; charset=utf-8');
    res.setHeader('Vary', 'Accept-Encoding');
    res.setHeader('Access-Control-Allow-Origin', '*');
    res.send(content);
  };
}

module.exports = { cdnWidget };
