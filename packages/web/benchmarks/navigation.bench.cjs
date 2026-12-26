/**
 * @file navigation.bench.cjs
 * @description 웹 운영 빌드의 화면 전환·요청 수를 모의 API와 격리된 Chromium에서 비교합니다.
 * 루트에서 Playwright를 NODE_PATH로 제공한 뒤 node packages/web/benchmarks/navigation.bench.cjs 실행.
 */
const { chromium } = require('playwright');
const { spawn } = require('node:child_process');
const { gzipSync } = require('node:zlib');
const path = require('node:path');
const assert = require('node:assert/strict');

const cwd = path.resolve('packages/web');
const base = 'http://127.0.0.1:37856';
const delay = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const repeats = Number(process.env.BENCH_RUNS || 5);
const course = {
  ...require('../src/components/Planner/examples/jeju.json'),
  title: '측정용 제주 일정',
  userId: 'demo',
  courseId: 'fa108156-0cf9-41d9-bef9-594aa13a3bda',
};
const profile = {
  intro: '측정용 취향',
  hashtags: ['카페'],
  types: [
    {
      typeCode: 'CAFE',
      typeName: '카페',
      score: 75,
      lowName: '약함',
      highName: '강함',
    },
  ],
  recommendCity: { countryName: '', cityName: '', imageUrl: '', reason: '' },
};

async function measure(browser, width) {
  const ctx = await browser.newContext({
    viewport: { width, height: 900 },
    locale: 'ko-KR',
    reducedMotion: 'reduce',
    serviceWorkers: 'block',
  });
  const counts = {
    session: 0,
    courses: 0,
    detail: 0,
    taste: 0,
    airports: 0,
    links: 0,
  };
  const errors = [];
  try {
    await ctx.route('**/*', async (route) => {
      const url = new URL(route.request().url());
      if (url.origin !== base) return route.abort();
      const p = url.pathname;
      if (!p.startsWith('/api/')) return route.continue();
      const ok = (data) =>
        route.fulfill({ json: { status: 200, message: '성공', data } });
      if (p === '/api/session') {
        counts.session++;
        await delay(300);
        return route.fulfill({
          json: {
            user: { userId: 'demo', displayName: '여름' },
            providers: ['google'],
            doOnboarding: false,
          },
        });
      }
      if (p === '/api/locations/countries') return ok({ countries: [] });
      if (p === '/api/myrealtrip/flights/link') {
        counts.links++;
        const body = route.request().postDataJSON();
        assert.equal(body.depAirportCd, 'ICN');
        assert.equal(body.arrAirportCd, 'CJU');
        // 링크 생성 요청 시점까지만 측정하고 외부 예약 사이트로의 이동은 막습니다.
        return route.fulfill({
          status: 400,
          json: { status: 400, message: '벤치마크 종료', data: null },
        });
      }
      await delay(200);
      if (p === '/api/courses') {
        counts.courses++;
        return ok({ courses: [course] });
      }
      if (p === '/api/courses/' + course.courseId) {
        counts.detail++;
        return ok({ course });
      }
      if (p === '/api/users/me/taste-profile') {
        counts.taste++;
        return ok(profile);
      }
      if (p === '/api/myrealtrip/airports') {
        counts.airports++;
        const keyword = url.searchParams.get('keyword');
        return ok({
          airports: [
            {
              airport: {
                code: keyword === '인천' ? 'ICN' : 'CJU',
                koName: keyword,
              },
            },
          ],
        });
      }
      errors.push(p);
      return route.abort();
    });
    const page = await ctx.newPage();
    page.setDefaultTimeout(6000);
    page.on('pageerror', (err) => errors.push(err.message));
    await page.goto(base, { waitUntil: 'domcontentloaded' });
    const mine = page.getByRole('button', { name: '내 계정', exact: true });
    const card = page.getByRole('button', { name: /측정용 제주 일정.*출발/ });
    const dateButton = page.getByRole('button', { name: /여행 날짜/ });
    await page.waitForFunction(() =>
      performance
        .getEntriesByType('resource')
        .some((r) => r.name.endsWith('/api/locations/countries')),
    );
    await dateButton.click();
    await page.locator('dialog[open]').waitFor();
    await mine.waitFor();
    await card.waitFor();
    const calendarKept = await page.locator('dialog[open]').count();
    if (calendarKept) await page.keyboard.press('Escape');
    const timings = {},
      flashes = {};
    // 클릭 이벤트부터 대상 콘텐츠가 표시 가능한 첫 프레임까지 측정. 메뉴 펼치기 시간은 제외합니다.
    async function step(key, locator, selector, text) {
      await page.evaluate(
        ({ selector, text }) => {
          window.finishedStep = new Promise((resolve, reject) => {
            document.addEventListener(
              'click',
              () => {
                const start = performance.now();
                let login = 0;
                function sample() {
                  const now = performance.now();
                  if (now - start > 5000)
                    return reject(new Error('화면 전환 시간 초과 ' + selector));
                  const header = document
                    .querySelector('.header-account')
                    ?.textContent?.trim();
                  if (header === '로그인') login++;
                  const ready = Array.from(
                    document.querySelectorAll(selector),
                  ).some(
                    (el) =>
                      el.getClientRects().length &&
                      el.textContent.includes(text),
                  );
                  if (ready && header === '내 계정')
                    return resolve({ time: Math.round(now - start), login });
                  requestAnimationFrame(sample);
                }
                requestAnimationFrame(sample);
              },
              { capture: true, once: true },
            );
          });
        },
        { selector, text },
      );
      await locator.click();
      const result = await page.evaluate(() => window.finishedStep);
      timings[key] = result.time;
      flashes[key] = result.login;
    }
    async function nav(key, name, selector, text) {
      if (width < 700)
        await page.getByRole('button', { name: '메뉴 열기/닫기' }).click();
      const link = page.getByRole('link', { name, exact: true });
      await step(key, link, selector, text);
    }
    const library = (key) =>
      nav(key, '내 코스', '.plan-saved .saved-item', course.title);
    await nav('tasteFirst', '내 취향', 'main h2', profile.intro);
    await library('library');
    await step('detailFirst', card, 'main h1', course.title);
    await library('libraryBack');
    await step('detailAgain', card, 'main h1', course.title);
    await nav('tasteAgain', '내 취향', 'main h2', profile.intro);
    await nav('booking', '여행 예약', '.reserve-submit:enabled', '항공권 검색');
    await nav('home', '코스 만들기', '.plan-saved .saved-item', course.title);
    const navigation = { ...counts };
    // 예약 직접 진입은 화면 전환 측정에서 제외합니다.
    await page.goto(
      base + '/booking?type=flight&city=제주&start=2099-03-01&end=2099-03-04',
    );
    await mine.waitFor();
    for (const key of ['flightFirst', 'flightAgain']) {
      const submit = page.locator('.reserve-submit:enabled');
      await submit.waitFor();
      const request = page.waitForRequest((r) =>
        r.url().endsWith('/flights/link'),
      );
      await page.evaluate(() =>
        document.addEventListener(
          'click',
          () => (window.flightStart = performance.now()),
          { capture: true, once: true },
        ),
      );
      await submit.click();
      await request;
      timings[key] = await page.evaluate(() =>
        Math.round(performance.now() - window.flightStart),
      );
      await page.locator('.reserve-error').waitFor();
    }
    assert.equal(counts.links, 2);
    assert.deepEqual(errors, []);
    return {
      timings,
      navigation,
      airports: counts.airports,
      flashingSteps: Object.values(flashes).filter(Boolean).length,
      calendarKept,
    };
  } finally {
    await ctx.close();
  }
}

async function scripts(html) {
  const sources = new Set(
    [...html.matchAll(/<script[^>]* src="(\/_next\/static\/[^"]+\.js)"/g)].map(
      (m) => m[1],
    ),
  );
  assert(sources.size);
  let raw = 0,
    gzip = 0;
  for (const src of sources) {
    const response = await fetch(base + src);
    assert(response.ok);
    const data = Buffer.from(await response.arrayBuffer());
    raw += data.length;
    gzip += gzipSync(data).length;
  }
  return { files: sources.size, raw, gzip };
}
async function main() {
  const server = spawn(
    process.execPath,
    [
      require.resolve('next/dist/bin/next', { paths: [cwd] }),
      'start',
      '-H',
      '127.0.0.1',
      '-p',
      '37856',
    ],
    { cwd, stdio: ['ignore', 'ignore', 'inherit'] },
  );
  let browser;
  try {
    let html;
    for (let i = 0; i < 80 && !html; i++) {
      await delay(100);
      assert.equal(server.exitCode, null);
      try {
        const res = await fetch(base);
        if (res.ok) html = await res.text();
      } catch {}
    }
    assert(html);
    browser = await chromium.launch({ headless: true });
    const result = {
      chromium: browser.version(),
      node: process.version,
      homeJs: await scripts(html),
      series: [],
    };
    for (const width of [1440, 390]) {
      await measure(browser, width);
      const runs = [];
      for (let i = 0; i < repeats; i++)
        runs.push(await measure(browser, width));
      const median = {};
      for (const key of Object.keys(runs[0].timings))
        median[key] = runs.map((x) => x.timings[key]).sort((a, b) => a - b)[
          Math.floor(repeats / 2)
        ];
      const summary = {
        width,
        median,
        counts: runs[0].navigation,
        airports: runs[0].airports,
        flashingSteps: runs.map((x) => x.flashingSteps),
        calendarKept: runs.map((x) => x.calendarKept),
      };
      assert(
        runs.every(
          (r) =>
            JSON.stringify(r.navigation) === JSON.stringify(summary.counts) &&
            r.airports === summary.airports,
        ),
      );
      console.error(JSON.stringify(summary));
      result.series.push({ ...summary, runs });
    }
    console.log(JSON.stringify(result));
  } finally {
    await browser?.close();
    server.kill('SIGTERM');
  }
}
main().catch((err) => {
  console.error(err);
  process.exitCode = 1;
});
