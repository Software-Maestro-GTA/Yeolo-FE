/**
 * @file locations.bench.cjs
 * @description Run from Yeolo-FE root after a Next production build. Provide Playwright via NODE_PATH.
 */
const { chromium } = require('playwright');
const assert = require('node:assert/strict');
const { spawn } = require('node:child_process');
const path = require('node:path');
const base = 'http://127.0.0.1:37857';
const cwd = path.resolve('packages/web');
const delay = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
async function run(browser, width) {
  const context = await browser.newContext({
    viewport: { width, height: 900 },
    locale: 'ko-KR',
    reducedMotion: 'reduce',
    serviceWorkers: 'block',
  });
  const requests = [],
    errors = [];
  let hydrated = false;
  try {
    await context.route('**/*', async (route) => {
      const url = new URL(route.request().url());
      if (url.origin !== base) return route.abort();
      const p = url.pathname;
      if (p === '/api/session') {
        hydrated = true;
        return route.fulfill({
          json: { user: null, providers: [], doOnboarding: false },
        });
      }
      if (p.startsWith('/api/locations/')) {
        const country = url.searchParams.get('countryName');
        const countries = p.endsWith('/countries');
        requests.push(countries ? 'countries' : country);
        const data = countries
          ? {
              countries: Array.from({ length: 200 }, (_, i) => ({
                countryName: ['가국', '나국'][i] || '다국' + i,
              })),
            }
          : {
              cities: Array.from({ length: 100 }, (_, i) => ({
                cityName: country + '도시' + String(i).padStart(3, '0'),
              })),
            };
        await delay(200);
        return route.fulfill({
          json: { status: 200, message: '조회 성공', data },
        });
      }
      if (p.startsWith('/api/')) return route.abort();
      return route.continue();
    });
    const pg = await context.newPage();
    pg.on('pageerror', (e) => errors.push(e.message));
    await pg.goto(base, { waitUntil: 'domcontentloaded' });
    for (let i = 0; !hydrated && i < 100; i++) await delay(20);
    assert(hydrated);
    await pg.waitForTimeout(500);
    const result = await pg.evaluate(async () => {
      const frame = () =>
        new Promise((resolve) => requestAnimationFrame(resolve));
      const select = (q) => document.querySelector(q);
      const opener = '.trip-field',
        closer = 'dialog button[aria-label="닫기"]';
      const row = (i) => '.place-countries button:nth-child(' + i + ')';
      const ready = (selector, prefix) =>
        select(selector)?.textContent.includes(prefix) &&
        select(selector).getBoundingClientRect().height > 0;
      async function step(target, isReady) {
        const el = select(target);
        if (!el) throw Error('Missing element ' + target);
        const t = performance.now();
        el.click();
        do {
          await frame();
          if (performance.now() - t > 3000)
            throw Error(
              'Timeout ' + target + ' ' + document.body.innerText.slice(0, 130),
            );
        } while (!isReady());
        return +(performance.now() - t).toFixed(1);
      }
      const open = () =>
        step(
          opener,
          () =>
            ready(row(2), '가국') &&
            select('.place-countries').childElementCount === 201,
        );
      const close = () => step(closer, () => !select('dialog'));
      const city = (i) =>
        step(
          row(i),
          () =>
            ready(
              '.place-cities button',
              i === 2 ? '가국도시000' : '나국도시000',
            ) && select('.place-cities').childElementCount === 100,
        );
      const first = await open();
      const cityA = await city(2);
      const cityB = await city(3);
      const repeatA = await city(2);
      await close();
      const reopen = await open();
      const reopenA = await city(2);
      await close();
      const clock = Date.now.bind(Date);
      Date.now = () => clock() + 360000;
      const later = await open();
      const laterA = await city(2);
      await new Promise((resolve) => setTimeout(resolve, 300));
      return { first, cityA, cityB, repeatA, reopen, reopenA, later, laterA };
    });
    assert.deepEqual(errors, []);
    return { ...result, requests };
  } finally {
    await context.close();
  }
}
async function main() {
  const proc = spawn(
    process.execPath,
    [
      require.resolve('next/dist/bin/next', { paths: [cwd] }),
      'start',
      '-H',
      '127.0.0.1',
      '-p',
      '37857',
    ],
    { cwd, stdio: ['ignore', 'ignore', 'inherit'] },
  );
  let browser;
  try {
    let ready = false;
    for (let i = 0; i < 100; i++) {
      await delay(100);
      if (proc.exitCode !== null) throw Error('Next start failed');
      try {
        if ((await fetch(base)).ok) {
          ready = true;
          break;
        }
      } catch {}
    }
    assert(
      ready && proc.exitCode === null,
      'Production build required and port 37857 must be free',
    );
    browser = await chromium.launch({ headless: true });
    const output = {
      chromium: browser.version(),
      node: process.version,
      series: [],
    };
    for (const width of [1440, 390]) {
      const warmup = await run(browser, width);
      const runs = [];
      for (let i = 0; i < 7; i++) runs.push(await run(browser, width));
      const median = {};
      for (const key of Object.keys(warmup).filter((k) => k !== 'requests'))
        median[key] = runs.map((v) => v[key]).sort((a, b) => a - b)[3];
      const allSame = runs.every(
        (v) => JSON.stringify(v.requests) === JSON.stringify(runs[0].requests),
      );
      output.series.push({ width, median, allSame, runs });
      console.error({ width, median, allSame, requests: runs[0].requests });
    }
    console.log(JSON.stringify(output, null, 2));
  } finally {
    if (browser) await browser.close();
    proc.kill('SIGTERM');
  }
}
main().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
