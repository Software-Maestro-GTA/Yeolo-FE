/**
 * @file locations.bench.tsx
 * @description Opt-in RNTL benchmark for the course screen. Measures JS tree readiness, excluding native layout and paint.
 * @jest-environment-options {"customExportConditions":["node","node-addons"]}
 */
// yarn workspace @yeolo/app test --runInBand --watchman=false --testMatch '**/benchmarks/locations.bench.tsx'
import React from 'react';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import {
  act,
  fireEvent,
  render,
  screen,
  waitFor,
} from '@testing-library/react-native';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { delay, http, HttpResponse } from 'msw';
import { server } from '../__tests__/mocks/server';
import { CourseCreateScreen } from '../src/screens/CourseCreateScreen';
import { APP_CONFIG } from '../src/constants/config';

const now = () => Number(process.hrtime.bigint()) / 1e6;
const rounded = (ms: number) => Number(ms.toFixed(1));
const countries = Array.from({ length: 200 }, (_, index) => ({
  countryName: '국가' + String(index).padStart(3, '0'),
}));
const first = countries[0].countryName;
const second = countries[1].countryName;
const hidden = { includeHiddenElements: true };
const nativeLayout = {
  nativeEvent: { layout: { x: 0, y: 0, width: 150, height: 58 } },
};
const countryId = 'destination-country-' + first;
const measurePattern = /^destination-country-measure-/;
const polling = { interval: 5, timeout: 3000 };

beforeAll(() => server.listen({ onUnhandledRequest: 'error' }));
afterAll(() => server.close());
afterEach(() => server.resetHandlers());

async function openCountries() {
  const button = screen.getByTestId('open-destination-sheet');
  const start = now();
  await fireEvent.press(button);
  const column = screen.getByTestId('destination-country-pane');
  if (column.props.onLayout) {
    await act(() => column.props.onLayout(nativeLayout));
  }
  // Baseline waits for every hidden row. Batch layout events because Jest has no native layout pass.
  await waitFor(() => {
    if (
      !screen.queryByTestId(countryId) &&
      !screen.queryAllByTestId(measurePattern, hidden).length
    )
      throw new Error('Waiting for countries');
  }, polling);
  const rows = screen.queryAllByTestId(measurePattern, hidden);
  if (rows.length) {
    await act(() => {
      for (const row of rows) row.props.onLayout(nativeLayout);
    });
  }
  await screen.findByTestId(countryId, {}, polling);
  return { elapsed: rounded(now() - start), measured: rows.length };
}

async function selectCountry(country: string) {
  const button = screen.getByTestId('destination-country-' + country);
  const start = now();
  await fireEvent.press(button);
  await screen.findByTestId(
    'destination-city-' + country + '도시00',
    {},
    polling,
  );
  return rounded(now() - start);
}

async function sample() {
  const client = new QueryClient({
    defaultOptions: {
      queries: { retry: false, staleTime: APP_CONFIG.QUERY_STALE_TIME },
    },
  });
  let countriesRequested = 0;
  let citiesRequested = 0;
  server.use(
    http.get('*/api/locations/countries', async () => {
      countriesRequested++;
      await delay(200);
      return HttpResponse.json({
        status: 200,
        message: '국가 목록 조회 성공',
        data: { countries },
      });
    }),
    http.get('*/api/locations/cities', async ({ request }) => {
      citiesRequested++;
      const country = new URL(request.url).searchParams.get('countryName');
      const cities = Array.from({ length: 100 }, (_, index) => ({
        cityName: country + '도시' + String(index).padStart(2, '0'),
      }));
      await delay(200);
      return HttpResponse.json({
        status: 200,
        message: '도시 목록 조회 성공',
        data: { cities },
      });
    }),
  );
  const ui = await render(
    <QueryClientProvider client={client}>
      <SafeAreaProvider
        initialMetrics={{
          frame: { x: 0, y: 0, width: 360, height: 780 },
          insets: { top: 0, left: 0, right: 0, bottom: 0 },
        }}>
        <CourseCreateScreen />
      </SafeAreaProvider>
    </QueryClientProvider>,
  );
  try {
    await act(async () => {
      await delay(500);
    });
    const prefetch = countriesRequested;
    const open = await openCountries();
    const firstCity = await selectCountry(first);
    await selectCountry(second);
    const again = await selectCountry(first);
    const close = async () =>
      fireEvent.press(screen.getByTestId('destination-sheet-backdrop'));
    await close();
    const reopen = await openCountries();
    await close();
    const requests = { countriesRequested, citiesRequested };
    // Age cached data without sleeping or triggering GC. Same screen, same query client.
    const clock = Date.now;
    jest.spyOn(Date, 'now').mockImplementation(() => clock() + 6 * 60 * 1000);
    const agedOpen = await openCountries();
    const agedCity = await selectCountry(first);
    await act(async () => {
      await delay(300);
    });
    return {
      open: open.elapsed,
      hiddenRows: open.measured,
      firstCity,
      again,
      reopen: reopen.elapsed,
      prefetch,
      ...requests,
      agedOpen: agedOpen.elapsed,
      agedCity,
      extraCountries: countriesRequested - requests.countriesRequested,
      extraCities: citiesRequested - requests.citiesRequested,
    };
  } finally {
    jest.restoreAllMocks();
    await ui.unmount();
    client.clear();
    server.resetHandlers();
  }
}

it('measures pressing the destination sheet and changing countries', async () => {
  await sample();
  const results: Awaited<ReturnType<typeof sample>>[] = [];
  for (let trial = 0; trial < 7; trial++) results.push(await sample());
  const medians = Object.fromEntries(
    Object.keys(results[0]).map((key) => [
      key,
      results.map((r) => r[key as keyof typeof r]).sort((a, b) => a - b)[3],
    ]),
  );
  console.log('LOCATION_SAMPLES', JSON.stringify(results));
  console.log('LOCATION_MEDIANS', JSON.stringify(medians));
}, 60000);
