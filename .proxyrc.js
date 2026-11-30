// Parcel dev server: serve the built Nexus article at /nexus.
// Parcel answers any extension-less URL (like /nexus/) with the home page, so without this the
// case study never loads under `npm start`. GitHub Pages serves dist/nexus/index.html on its own.
const fs = require('fs');
const path = require('path');

const root = path.join(__dirname, 'dist', 'nexus');
const types = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript',
  '.css': 'text/css',
  '.svg': 'image/svg+xml',
  '.woff': 'font/woff',
  '.woff2': 'font/woff2',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.json': 'application/json',
};

module.exports = function (app) {
  app.use((req, res, next) => {
    const url = new URL(req.url, 'http://localhost');
    if (!/^\/nexus(\/|$)/.test(url.pathname)) return next();
    // Like GitHub Pages: /nexus -> /nexus/, so the article's relative asset URLs resolve.
    if (url.pathname === '/nexus') {
      res.statusCode = 301;
      res.setHeader('location', '/nexus/' + url.search + url.hash);
      res.end();
      return;
    }
    let rel = decodeURIComponent(url.pathname.slice('/nexus'.length)) || '/';
    if (rel.endsWith('/')) rel += 'index.html';
    const file = path.normalize(path.join(root, rel));
    if (!file.startsWith(root)) return next();
    fs.readFile(file, (err, body) => {
      if (err) {
        if (rel === '/index.html') {
          res.statusCode = 404;
          res.setHeader('content-type', 'text/plain');
          res.end('The Nexus case study is not built. Run: npm --prefix case-studies/nexus run build');
          return;
        }
        return next();
      }
      res.setHeader('content-type', types[path.extname(file)] || 'application/octet-stream');
      res.setHeader('cache-control', 'no-store');
      res.end(body);
    });
  });
};
