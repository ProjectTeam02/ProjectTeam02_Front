const { defineConfig } = require('@playwright/test');
const os = require('node:os');
const path = require('node:path');

// 설치된 Chrome과 Playwright의 WebKit을 새 프로필로 실행합니다.
// WebKit은 실제 Safari나 iOS 기기에서의 테스트를 대신하지 않습니다.
module.exports = defineConfig({
  testMatch: 'browser.spec.cjs',
  outputDir: path.join(os.tmpdir(), 'leren-download-web-test-results'),
  reporter: 'list',
  workers: 2,
  timeout: 30000,
  expect: { timeout: 3500 },
  use: {
    headless: true, serviceWorkers: 'block', actionTimeout: 4500,
    locale: 'ko-KR', reducedMotion: 'reduce', screenshot: 'only-on-failure'
  },
  projects: [
    { name: 'Chrome', use: { browserName: 'chromium', channel: 'chrome' } },
    { name: 'WebKit', use: { browserName: 'webkit' } }
  ]
});
