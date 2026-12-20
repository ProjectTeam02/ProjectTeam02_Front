const { test: base, expect } = require('@playwright/test');
const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const { once } = require('node:events');

const root = path.resolve(__dirname, '../public');
const types = {
  '.html': 'text/html; charset=utf-8', '.css': 'text/css', '.js': 'text/javascript',
  '.svg': 'image/svg+xml', '.webp': 'image/webp', '.png': 'image/png', '.woff': 'font/woff'
};

// 각 작업자가 로컬 임의 포트를 빌려 public/의 정적 파일만 읽습니다.
const test = base.extend({
  origin: [async ({}, use) => {
    const files = new Map();
    for (const file of fs.readdirSync(root, { recursive: true })) {
      const type = types[path.extname(file)];
      if (type) files.set('/' + file.split(path.sep).join('/'), {
        type, data: fs.readFileSync(path.join(root, file))
      });
    }
    const server = http.createServer((req, res) => {
      const url = req.url.split('?')[0];
      const file = files.get(url === '/' ? '/index.html' : url);
      if (!file) return res.writeHead(404).end();
      res.writeHead(200, { 'Content-Type': file.type }).end(file.data);
    });
    server.listen(0, '127.0.0.1');
    await once(server, 'listening');
    try {
      await use('http://127.0.0.1:' + server.address().port);
    } finally {
      server.close();
      server.closeAllConnections();
    }
  }, { scope: 'worker' }],

  // 외부 요청은 차단하고 페이지 오류와 함께 기록합니다.
  page: async ({ page, context, origin }, use) => {
    const errors = [];
    await context.route('**/*', route => {
      const url = new URL(route.request().url());
      if (url.origin === origin) return route.continue();
      errors.push('외부 요청 ' + url.href);
      return route.abort();
    });
    page.on('pageerror', error => errors.push(error.message));
    page.on('response', r => { if (r.status() >= 400) errors.push(r.status() + ' ' + r.url()); });
    await page.goto(origin);
    await page.evaluate(async () => { await document.fonts.ready; });
    await use(page);
    expect(errors).toEqual([]);
  }
});

module.exports = { test, expect };
