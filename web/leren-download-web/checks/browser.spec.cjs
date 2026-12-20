const { test, expect } = require('./local.cjs');
const { PNG } = require('pngjs');
const jsQR = require('jsqr');
const path = require('node:path');

const apk = 'https://expo.dev/artifacts/eas/snv4tSbr8Ep214RDIueSvlFbT8XCNDBC9c_tEmtsxcU.apk';

// Playwright의 visible 판정은 화면 밖 요소에도 참입니다. 스크롤한 뒤 실제 위치와
// 제목의 위·아래를 덮는 요소까지 검사합니다. 여기서는 자동 스크롤을 시키지 않습니다.
async function checkView(locator) {
  await expect.poll(() => locator.evaluate(el => {
    const box = el.getBoundingClientRect();
    const header = document.querySelector('header').getBoundingClientRect();
    if (box.top < header.bottom - 1) return '헤더에 가림 ' + box.top;
    if (box.bottom > innerHeight + 1) return '화면 아래 ' + box.bottom;
    const x = box.left + box.width / 2;
    for (const y of [box.top + 2, box.bottom - 2]) {
      const covering = document.elementFromPoint(x, y);
      if (!el.contains(covering)) return '가리는 요소 ' + covering?.tagName + '.' + covering?.className;
    }
    return 'ok';
  }), { message: String(locator) }).toBe('ok');
}

async function follow(page, link, hash) {
  await expect(link).toHaveAttribute('href', hash);
  await link.click();
  await expect.poll(() => new URL(page.url()).hash).toBe(hash);
  // 모바일 탐험 지도는 카드 제목보다 지도의 첫 줄이 먼저 보입니다.
  const target = hash === '#explore' && page.viewportSize().width <= 760
    ? page.locator('.landmark').nth(4)
    : page.locator(hash).getByRole('heading').first();
  await checkView(target);
}

for (const [width, height] of [[1366, 768], [320, 568]]) {
  test.describe(width + '×' + height, () => {
    const mobile = width < 761;
    test.use({ viewport: { width, height }, isMobile: mobile, hasTouch: mobile });

    test('메뉴·상단·바로가기·맨 위로 링크 이동', async ({ page }) => {
      const menu = page.locator('.menu');
      const nav = page.locator('#nav');
      if (mobile) {
        await menu.tap();
        await expect(menu).toHaveAttribute('aria-expanded', 'true');
        await expect(nav).toBeVisible();
        await page.keyboard.press('Escape');
        await expect(nav).toBeHidden();
        await expect(menu).toBeFocused();
      } else {
        await expect(menu).toBeHidden();
        await expect(nav).toBeVisible();
      }
      const links = mobile ? ['#explore', '#quiz', '#tutor', '#install', '#intro'] : ['#explore', '#install', '#intro'];
      for (const hash of links) {
        if (mobile) await menu.tap();
        await follow(page, nav.locator('a[href="' + hash + '"]'), hash);
        if (mobile) {
          await expect(menu).toHaveAttribute('aria-expanded', 'false');
          await expect(nav).toBeHidden();
        }
      }
      for (const hash of ['#explore', '#quiz', '#tutor']) {
        await follow(page, page.locator('.shortcuts a[href="' + hash + '"]'), hash);
        await follow(page, page.locator('header .brand'), '#intro');
      }
      await follow(page, page.locator('header .nav-download'), '#download');
      await follow(page, page.locator('footer a[href="#intro"]'), '#intro');
      await expect.poll(() => page.evaluate(() => scrollY)).toBe(0);
      await follow(page, page.locator('.actions .primary'), '#download');
    });

    test('지도 9개 지역과 이전·다음 순환', async ({ page }) => {
      await follow(page, page.locator('.shortcuts a[href="#explore"]'), '#explore');
      const regions = await page.evaluate(() => window.LEREN_REGIONS);
      expect(regions).toHaveLength(9);
      const markers = page.locator('.landmark');
      await expect(markers).toHaveCount(9);
      for (const [i, region] of regions.entries()) {
        const marker = markers.nth(i);
        if (mobile) await marker.tap();
        else await marker.click();
        await expect(marker).toHaveAttribute('aria-pressed', 'true');
        await expect(page.locator('.landmark[aria-pressed=true]')).toHaveCount(1);
        await expect(marker.locator('span')).toHaveText(region.name);
        await expect(page.locator('#region-number')).toHaveText(String(i + 1).padStart(2, '0'));
        for (const key of ['name', 'subject', 'teaser', 'lesson']) {
          await expect(page.locator(key === 'name' ? '#region-name' : '#' + key)).toHaveText(region[key]);
        }
        expect(await marker.evaluate(el => {
          const player = document.querySelector('.player').style;
          return player.left === el.style.getPropertyValue('--x') && player.top === el.style.getPropertyValue('--y');
        })).toBe(true);
      }
      await page.locator('.region-card .forward').click();
      await expect(page.locator('#region-number')).toHaveText('01');
      await page.locator('.region-card .back').click();
      await expect(page.locator('#region-number')).toHaveText('09');
    });

    test('모험가 선택, 오답·정답 해설과 다시 풀기', async ({ page }) => {
      await follow(page, page.locator('.shortcuts a[href="#quiz"]'), '#quiz');
      const heroes = page.locator('.party button');
      await expect(heroes).toHaveCount(3);
      for (const hero of await heroes.all()) {
        await hero.click();
        await expect(hero).toHaveAttribute('aria-pressed', 'true');
        await expect(page.locator('#fighter')).toHaveAttribute('alt', await hero.innerText());
        await expect(page.locator('#fighter')).toHaveJSProperty('src', await hero.locator('img').evaluate(img => img.src));
      }
      const answers = page.locator('.answers button');
      const replay = page.locator('#replay');
      for (const index of [0, 1]) {
        await answers.nth(index).click();
        await expect(page.locator('.response')).toContainText(index ? '정답' : '다시');
        await expect(page.locator('#hp')).toHaveText(index ? 'HP 0 / 1' : 'HP 1 / 1');
        await expect(page.locator('.answers button:disabled')).toHaveCount(2);
        await checkView(page.locator('.response'));
        await checkView(replay);
        await replay.click();
        await expect(page.locator('#hp')).toHaveText('HP 1 / 1');
        await expect(page.locator('.answers button:enabled')).toHaveCount(2);
        await expect(replay).toBeHidden();
      }
    });

    test('AI 튜터 주제 전환과 학습 자료 열기', async ({ page }) => {
      await follow(page, page.locator('.shortcuts a[href="#tutor"]'), '#tutor');
      const topics = page.locator('.topics button');
      await expect(topics).toHaveCount(2);
      for (const [i, keyword] of ['기회비용', '화폐'].entries()) {
        await topics.nth(i).click();
        await expect(topics.nth(i)).toHaveAttribute('aria-pressed', 'true');
        await expect(page.locator('#ask')).toContainText(keyword);
        await expect(page.locator('#source')).toContainText(keyword);
        await expect(page.locator('#reply')).toContainText(i ? '교환의 매개' : '포기');
        await expect(page.locator('#excerpt')).toBeHidden();
        await page.locator('.reply summary').click();
        await expect(page.locator('#excerpt')).toBeVisible();
        await expect(page.locator('#excerpt')).toContainText(i ? '화폐' : '대안');
        await checkView(page.locator('#excerpt'));
      }
    });

    test('갤러리 네 장과 키보드 순환', async ({ page }) => {
      await page.locator('.phone').click();
      const gallery = page.locator('#gallery');
      await expect(gallery).toBeInViewport({ ratio: 0.99 });
      for (const title of ['홈', '경제 탐험', '퀴즈 전투', 'AI 튜터']) {
        const image = gallery.locator('.screens img:visible');
        await expect(image).toHaveCount(1);
        await expect(image).toHaveAttribute('alt', title);
        await gallery.locator('.forward').click();
      }
      await page.keyboard.press('ArrowLeft');
      await expect(gallery.locator('.pager span')).toContainText('4 / 4');
      await page.keyboard.press('ArrowRight');
      await expect(gallery.locator('.pager span')).toContainText('1 / 4');
      await gallery.locator('.dismiss').click();
      await expect(gallery).toBeHidden();
    });

    test('빌드 6 APK와 QR 주소 일치, 복사 버튼 제거 및 QR 창 닫기', async ({ page }) => {
      await expect(page.locator('.latest .build-data')).toContainText('빌드 6');
      const download = page.locator('#download');
      const link = download.locator('.release-buttons #latest-apk');
      await expect(link).toBeVisible();
      await expect(link).toHaveAttribute('href', apk);
      await page.locator('.actions .qr-open').click();
      const qr = page.locator('#qr');
      await expect(qr).toBeInViewport({ ratio: 0.99 });
      for (const area of [download, qr]) {
        await expect(area.locator('.copy-link, .link-fallback, [aria-label*="복사"]')).toHaveCount(0);
        await expect(area.locator('button, a').filter({ hasText: '복사' })).toHaveCount(0);
      }
      // 원본 파일명에만 의존하지 않고 실제 표시된 QR을 해독합니다.
      const image = qr.locator('img');
      await expect(image).toBeInViewport({ ratio: 0.99 });
      const pixels = PNG.sync.read(await image.screenshot());
      expect(jsQR(pixels.data, pixels.width, pixels.height)?.data).toBe(await link.getAttribute('href'));
      await page.keyboard.press('Escape');
      await expect(qr).toBeHidden();
      await follow(page, page.locator('.actions .primary'), '#download');
      if (!mobile) {
        await expect(page.locator('.qr-tile img')).toHaveAttribute('src', await image.getAttribute('src'));
        await page.locator('.qr-tile').click();
      } else {
        await page.locator('.actions .qr-open').tap();
      }
      await expect(qr).toBeVisible();
      await qr.locator('.dismiss').click();
      await expect(qr).toBeHidden();
    });

    test('이전 빌드 5~2 변경 내용과 APK 주소', async ({ page }) => {
      await follow(page, page.locator('.nav-download'), '#download');
      const list = page.locator('.release-list');
      await expect(list.locator('.count')).toHaveText('4');
      await expect(list.locator('.get-build:visible')).toHaveCount(0);
      await list.locator(':scope > summary').click();
      await expect(list.locator('.get-build:visible')).toHaveCount(4);
      const ids = [
        '5oZaVrx81tn7W6GVGfAR6K59Nb5s0F-1bOAlwR9zmJI',
        'z7uGNnZrzFU-DrBBL2wJhwmCRe0Irh62UUluvwTY_ok',
        'l2PhQZz2-05emcoA_b9AdcD7WLU7zoe_5Jwt6fonF3U',
        'iAhSrTGZxWN-j8oQOqmDcBi-mW3oX6E9lJTMx_ujtpU'
      ];
      for (const [i, id] of ids.entries()) {
        const row = list.locator('.build-row').nth(i);
        await expect(row.locator('summary')).toContainText('빌드 ' + (5 - i));
        await expect(row.locator('.get-build')).toHaveAttribute('href', 'https://expo.dev/artifacts/eas/' + id + '.apk');
        await row.locator('summary').click();
        await expect(row.locator('.build-log p')).toBeVisible();
        await expect(list.locator('.build-log p:visible')).toHaveCount(1);
      }
      await list.locator(':scope > summary').click();
      await expect(list.locator('.get-build:visible')).toHaveCount(0);
    });

    test('FAQ 전체 닫힘으로 시작하고 질문 펼치기와 본문 링크 이동', async ({ page }) => {
      const faq = page.locator('footer a[href="#faq"]');
      await expect(page.locator('#faq details[open]')).toHaveCount(0);
      await follow(page, faq, '#faq');
      const questions = page.locator('#faq details');
      await expect(questions).toHaveCount(5);
      for (const question of await questions.all()) {
        const summary = question.locator('summary');
        const answer = question.locator('p');
        await expect(answer).toBeHidden();
        await summary.click();
        await expect(answer).toBeVisible();
        await expect(answer).not.toBeEmpty();
        await checkView(answer);
        for (const link of await answer.locator('a[href^="#"]').all()) {
          await follow(page, link, await link.getAttribute('href'));
          await follow(page, faq, '#faq');
        }
        await summary.click();
        await expect(answer).toBeHidden();
      }
    });

    test('개인정보처리방침과 이용약관 열기·닫기', async ({ page }) => {
      const dialog = page.locator('dialog#policy');
      for (const key of ['privacy', 'terms']) {
        const button = page.locator('footer [data-policy="' + key + '"]');
        await button.click();
        await expect(dialog).toBeInViewport({ ratio: 0.98 });
        await expect(dialog.locator('#policy-title')).toHaveText(await button.innerText());
        const content = dialog.locator('#' + key + '-content');
        await expect(content).toBeVisible();
        const item = content.locator('details').last();
        if (!await item.locator('p').first().isVisible()) await item.locator('summary').click();
        await expect(item.locator('p').first()).toBeVisible();
        const scroll = dialog.locator('.policy-scroll');
        await scroll.evaluate(el => { el.scrollTop = el.scrollHeight; });
        await expect(dialog.locator('.policy-date')).toBeInViewport();
        const other = key === 'privacy' ? 'terms' : 'privacy';
        await dialog.locator('[aria-controls="' + other + '-content"]').click();
        await expect(content).toBeHidden();
        await expect(dialog.locator('#' + other + '-content')).toBeVisible();
        await expect.poll(() => scroll.evaluate(el => el.scrollTop)).toBe(0);
        expect(await dialog.evaluate(el => el.scrollWidth - el.clientWidth)).toBeLessThanOrEqual(1);
        await dialog.locator('.dismiss').click();
        await expect(dialog).toBeHidden();
      }
    });
  });
}

test.describe('모바일 기본 애니메이션', () => {
  test.use({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, reducedMotion: 'no-preference' });
  test('부드러운 이동과 브라우저 뒤로·앞으로 가기', async ({ page }) => {
    // 화면마다 속도가 달라 고정 시간 대신 실제 섹션 도착 및 복원 위치를 기다립니다.
    await page.evaluate(() => {
      window.positions = new Set();
      addEventListener('scroll', () => window.positions.add(scrollY), { passive: true });
    });
    // WebKit에서 locator.tap()이 고정 바 버튼을 누르기 전에 스크롤을 조정할 수 있어
    // 화면에 보이는 버튼 위치를 그대로 터치합니다.
    const tapVisible = async selector => {
      const link = page.locator(selector);
      await expect(link).toBeInViewport({ ratio: 0.98 });
      const box = await link.boundingBox();
      await page.touchscreen.tap(box.x + box.width / 2, box.y + box.height / 2);
    };
    const arrived = async hash => {
      await expect.poll(() => new URL(page.url()).hash).toBe(hash);
      await expect.poll(() => page.locator(hash).evaluate(el => {
        const top = document.querySelector('header').getBoundingClientRect().bottom;
        return Math.abs(el.getBoundingClientRect().top - top);
      })).toBeLessThan(2);
      await checkView(page.locator(hash).getByRole('heading').first());
    };
    await tapVisible('.shortcuts a[href="#quiz"]');
    await arrived('#quiz');
    expect(await page.evaluate(() => window.positions.size)).toBeGreaterThan(1);
    await tapVisible('header .nav-download');
    await arrived('#download');
    await page.goBack();
    await arrived('#quiz');
    await page.goForward();
    await arrived('#download');
    await tapVisible('footer a[href="#intro"]');
    await arrived('#intro');
  });
});

test('20가지 화면 크기에서 잘림·겹침·가로 넘침 검사', async ({ page }) => {
  const sizes = [
    [320,568], [360,640], [365,720], [375,812], [390,844], [414,896], [480,760],
    [568,320], [600,960], [760,1024], [761,1024], [768,1024], [820,1180],
    [930,700], [1024,768], [1100,800], [1280,720], [1366,768], [1440,900], [1920,1080]
  ];
  await page.locator('.release-list > summary').click();
  await page.locator('#faq details').evaluateAll(items => items.forEach(el => { el.open = true; }));
  for (const [width, height] of sizes) {
    await page.setViewportSize({ width, height });
    const problems = await page.evaluate(async () => {
      await document.fonts.ready;
      const issues = [];
      const rect = sel => document.querySelector(sel).getBoundingClientRect();
      const overlaps = (a, b) => a.left < b.right && a.right > b.left && a.top < b.bottom && a.bottom > b.top;
      if (document.documentElement.scrollWidth > innerWidth + 1) issues.push('가로 스크롤');
      if (overlaps(rect('.actions'), rect('.phone'))) issues.push('소개·휴대폰');
      if (overlaps(rect('.copy .platform'), rect('.hero-knight'))) issues.push('소개·전사');
      if (overlaps(rect('#release-title'), rect('.expedition'))) issues.push('다운로드 제목·캐릭터');
      const map = rect('#explore');
      const labels = Array.from(document.querySelectorAll('.landmark span'), el => el.getBoundingClientRect());
      for (const [i, label] of labels.entries()) {
        if (label.left < 0 || label.right > innerWidth || label.top < map.top || label.bottom > map.bottom)
          issues.push('지역 잘림 ' + i);
        if (labels.slice(0, i).some(other => overlaps(label, other))) issues.push('지역 겹침 ' + i);
      }
      // 메뉴 버튼의 음수 여백은 헤더의 안쪽 여백을 사용합니다. 헤더 전체 경계에서 검사합니다.
      for (const sel of ['header', 'header .menu', 'footer .wide', '.release-panel', '.release-buttons',
        '.get-build', '.build-log summary', '#latest-apk', '.game', '.chat', '#faq details']) {
        for (const el of document.querySelectorAll(sel)) {
          const box = el.getBoundingClientRect();
          if (box.left < -1 || box.right > innerWidth + 1 || el.scrollWidth > el.clientWidth + 2) issues.push(sel);
        }
      }
      return issues;
    });
    expect.soft(problems, width + '×' + height).toEqual([]);
  }
  expect(await page.evaluate(() => Array.from(document.images).filter(img => !img.complete || !img.naturalWidth)
    .map(img => img.getAttribute('src')))).toEqual([]);
});

// 실제 첫 화면, 페이지 맨 아래, 안내 창의 시각 확인용 스크린샷입니다.
if (process.env.LEREN_SCREENSHOTS === '1') {
  for (const [width, height] of [[1440, 900], [390, 844]]) {
    test.describe('스크린샷 ' + width, () => {
      test.use({ viewport: { width, height }, isMobile: width < 761, hasTouch: width < 761 });
      test('첫 화면·FAQ·개인정보처리방침', async ({ page }, info) => {
        const capture = async name => {
          await page.evaluate(async () => { await document.fonts.ready; });
          await page.mouse.move(0, 0);
          await page.screenshot({
            path: path.join(__dirname, 'results', info.project.name + '-' + width + '-' + name + '.png'),
            animations: 'disabled'
          });
        };
        await capture('intro');
        await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
        await expect(page.locator('footer')).toBeInViewport({ ratio: 0.99 });
        await capture('faq');
        await page.locator('footer [data-policy="privacy"]').click();
        await expect(page.locator('dialog#policy')).toBeVisible();
        await capture('privacy');
      });
    });
  }
}
