/**
 * @file CourseResult.test.tsx
 * @description 코스 상세에서 일차별 지도와 장소, 예산 전환, 초대 링크 복사를 검증합니다.
 * @jest-environment node
 */
import { fireEvent, render, waitFor } from '@testing-library/react';
import { JSDOM } from 'jsdom';
import { http, HttpResponse } from 'msw';
import { setupServer } from 'msw/node';
import type { CourseDetail, ItineraryStop } from '@yeolo/common';
import { CourseResult } from './CourseResult';

const origin = 'https://yeolo.test';
const dom = new JSDOM('', { url: origin });
const server = setupServer();
const copy = jest.fn();
beforeAll(() => {
  Object.assign(globalThis, {
    window: dom.window,
    document: dom.window.document,
    HTMLImageElement: dom.window.HTMLImageElement,
  });
  Object.defineProperty(navigator, 'clipboard', {
    value: { writeText: copy },
    configurable: true,
  });
  server.listen({ onUnhandledRequest: 'error' });
});
afterEach(() => {
  server.resetHandlers();
  copy.mockReset();
});
afterAll(() => {
  server.close();
  dom.window.close();
});

function stop(placeName: string, sequence: number): ItineraryStop {
  return {
    sequence,
    place: { placeId: 'ChIJ_' + sequence, placeName, category: 'SPOT' },
    stayMinutes: 60,
    cost: 3000,
    memo: '오픈런 추천',
    reason: '전망을 즐겨 보세요.',
  };
}
const course: CourseDetail = {
  courseId: '577ef1db-cb54-4928-89cb-c99544fcea20',
  userId: 'owner',
  title: '도쿄 산책',
  destinationCountry: '일본',
  destinationCity: '도쿄',
  tags: ['산책'],
  startDate: '2027-02-01',
  totalDays: 2,
  totalCost: 180000,
  totalCostExRate: 18000,
  exRateIcon: '¥',
  itinerary: {
    days: [
      {
        day: 1,
        date: '2027-02-01',
        mapImageUrl: 'https://maps.test/a?sig=x%2B',
        stops: [stop('롯폰기', 2), stop('모리 미술관', 1)],
      },
      {
        day: 2,
        date: '2027-02-02',
        mapImageUrl: null,
        stops: [stop('긴자', 1)],
      },
    ],
  },
};

it('선택한 일차의 지도·번호순 방문지와 도착지 길찾기만 제공하고 첫 장소에는 핀만 표시한다', () => {
  const back = jest.fn();
  const ui = render(<CourseResult course={course} onBack={back} preview />);
  expect(ui.getByRole('heading', { name: course.title })).toBeTruthy();
  expect(ui.queryByRole('button', { name: /공유/ })).toBeNull();
  expect(ui.getByAltText('1일차 여행 지도').getAttribute('src')).toBe(
    course.itinerary.days[0].mapImageUrl,
  );
  const map = ui.getByRole('link', {
    name: 'Google 지도에서 1일차 방문지 보기',
  });
  expect(
    new URL(map.getAttribute('href')!).searchParams.get('place_ids'),
  ).toEqual('ChIJ_1,ChIJ_2');
  expect(ui.getAllByRole('link', { name: /길찾기/ })).toHaveLength(1);
  const route = ui.getByRole('link', {
    name: /모리 미술관에서 롯폰기까지 길찾기/,
  });
  const url = new URL(route.getAttribute('href')!);
  expect(url.searchParams.get('origin_place_id')).toBe('ChIJ_1');
  expect(url.searchParams.get('destination_place_id')).toBe('ChIJ_2');
  expect(ui.getAllByText('전망을 즐겨 보세요.')).toHaveLength(2);
  expect(ui.getAllByText('오픈런 추천')).toHaveLength(2);
  expect(ui.getByText('₩180,000')).toBeTruthy();
  fireEvent.click(ui.getByRole('button', { name: '현지 통화로 보기' }));
  expect(ui.getByText('¥18,000')).toBeTruthy();
  fireEvent.click(ui.getByRole('button', { name: 'Day 2' }));
  expect(ui.getByText('긴자')).toBeTruthy();
  expect(ui.queryByText('롯폰기')).toBeNull();
  expect(ui.queryByRole('link', { name: /길찾기/ })).toBeNull();
  expect(
    ui
      .getByRole('link', { name: 'Google 지도에서 2일차 방문지 보기' })
      .getAttribute('href'),
  ).toContain('query_place_id=ChIJ_1');
  fireEvent.click(ui.getByRole('button', { name: '뒤로 가기' }));
  expect(back).toHaveBeenCalledTimes(1);
});

it('정적 지도 오류에도 지도 링크와 일정을 유지하고 없는 현지 경비를 표시하지 않는다', () => {
  const ui = render(
    <CourseResult
      course={{ ...course, totalCostExRate: 0 }}
      onBack={jest.fn()}
    />,
  );
  fireEvent.error(ui.getByAltText('1일차 여행 지도'));
  expect(ui.queryByAltText('1일차 여행 지도')).toBeNull();
  expect(ui.getByText('모리 미술관')).toBeTruthy();
  expect(
    ui.getByRole('link', { name: 'Google 지도에서 1일차 방문지 보기' }),
  ).toBeTruthy();
  expect(ui.queryByRole('button', { name: '현지 통화로 보기' })).toBeNull();
});

it('예시에서는 기간과 여행지 선택 동작만 제공하고 임시 날짜나 공유는 표시하지 않는다', () => {
  const onUseDestination = jest.fn();
  const ui = render(
    <CourseResult
      course={{ ...course, coverImageUrl: '/images/dest-kyoto.png' }}
      onBack={jest.fn()}
      preview
      onUseDestination={onUseDestination}
    />,
  );
  fireEvent.click(ui.getByRole('button', { name: 'Day 2' }));
  const image = new URL(ui.getByAltText('도쿄').getAttribute('src')!, origin);
  expect(image.searchParams.get('url') ?? image.pathname).toBe(
    '/images/dest-kyoto.png',
  );
  expect(ui.getByText('1박 2일')).toBeTruthy();
  expect(ui.queryByText(/2027/)).toBeNull();
  expect(ui.queryByRole('button', { name: /공유/ })).toBeNull();
  fireEvent.click(ui.getByRole('button', { name: '이 여행지로 코스 만들기' }));
  expect(onUseDestination).toHaveBeenCalledTimes(1);
});

it('초대 링크 발급이 거절되면 안내하고 재시도하면 링크를 복사한다', async () => {
  const endpoint = origin + '/api/courses/' + course.courseId + '/share-links';
  const shareUrl = origin + '/invite/new-token';
  server.use(
    http.post(endpoint, () =>
      HttpResponse.json(
        { status: 403, message: '공유 권한이 없어요.', data: null },
        { status: 403 },
      ),
    ),
  );
  const ui = render(<CourseResult course={course} onBack={jest.fn()} />);
  const share = ui.getByRole('button', { name: '공유 링크 복사' });
  fireEvent.click(share);
  expect(await ui.findByRole('alert')).toBeTruthy();
  expect(copy).not.toHaveBeenCalled();
  server.use(
    http.post(endpoint, ({ request }) => {
      expect(request.headers.get('authorization')).toBe('Bearer web-session');
      return HttpResponse.json({
        status: 200,
        message: '공유 링크 생성 성공',
        data: { shareUrl, shareToken: 'new-token', expiresAt: null },
      });
    }),
  );
  fireEvent.click(share);
  await waitFor(() => expect(copy).toHaveBeenCalledWith(shareUrl));
  expect(ui.queryByRole('alert')).toBeNull();
});

it('공유 시 인증이 만료되면 다시 로그인하도록 알리고 링크를 복사하지 않는다', async () => {
  const endpoint = origin + '/api/courses/' + course.courseId + '/share-links';
  const onExpired = jest.fn();
  server.use(
    http.post(endpoint, () =>
      HttpResponse.json(
        { status: 401, message: '로그인이 필요합니다.', data: null },
        { status: 401 },
      ),
    ),
  );
  const ui = render(
    <CourseResult course={course} onBack={jest.fn()} onExpired={onExpired} />,
  );
  fireEvent.click(ui.getByRole('button', { name: '공유 링크 복사' }));
  await waitFor(() => expect(onExpired).toHaveBeenCalledTimes(1));
  expect(copy).not.toHaveBeenCalled();
});

it('클립보드 권한이 없으면 현재 웹의 초대 링크를 직접 복사할 수 있게 한다', async () => {
  const endpoint = origin + '/api/courses/' + course.courseId + '/share-links';
  copy.mockRejectedValue(new Error('클립보드 권한 없음'));
  server.use(
    http.post(endpoint, () =>
      HttpResponse.json({
        status: 200,
        message: '공유 링크 생성 성공',
        data: {
          shareUrl: 'https://legacy.test/invite/token',
          shareToken: 'token',
          expiresAt: null,
        },
      }),
    ),
  );
  const ui = render(<CourseResult course={course} onBack={jest.fn()} />);
  fireEvent.click(ui.getByRole('button', { name: '공유 링크 복사' }));
  const link = await ui.findByRole('textbox', { name: '코스 공유 링크' });
  expect(link.getAttribute('value')).toBe(origin + '/invite/token');
});
