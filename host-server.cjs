const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');

const root = __dirname;
const types = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.ico': 'image/x-icon',
};

const requestHandler = (req, res) => {
  const url = new URL(req.url, `http://${req.headers.host || 'localhost'}`);
  if (url.pathname === '/api/health') {
    res.writeHead(200, { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' });
    return res.end(JSON.stringify({ ok: true, app: 'dub-together-host' }));
  }
  let pathname = url.pathname;
  if (pathname === '/' || !path.extname(pathname)) pathname = '/index.html';
  let requested;
  try { requested = path.resolve(root, `.${decodeURIComponent(pathname)}`); } catch { res.writeHead(400); return res.end(); }
  if (!requested.startsWith(root + path.sep)) { res.writeHead(403); return res.end(); }
  fs.readFile(requested, (error, content) => {
    if (error) { res.writeHead(404); return res.end('Not found'); }
    res.writeHead(200, { 'content-type': types[path.extname(requested)] || 'application/octet-stream', 'cache-control': 'no-store' });
    res.end(content);
  });
};

function startHostServer(port = 0, host = '127.0.0.1') {
  return new Promise((resolve, reject) => {
    const server = http.createServer(requestHandler);
    server.once('error', reject);
    server.listen(port, host, () => {
      server.removeListener('error', reject);
      resolve(server);
    });
  });
}

module.exports = { startHostServer };

if (require.main === module) {
  const port = Number(process.env.PORT || 4178);
  startHostServer(port)
    .then(server => process.stdout.write(`DUB_HOST_READY ${server.address().port}\n`))
    .catch(error => { console.error(error); process.exit(1); });
}
