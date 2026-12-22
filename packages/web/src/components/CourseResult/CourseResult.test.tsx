/**
 * @file CourseResult.test.tsx
 * @description 코스 상세에서 일차별 지도와 장소, 예산 전환, 초대 링크 복사를 검증합니다.
 * @jest-environment node
 */
import { act, fireEvent, render, waitFor } from '@testing-library/react';
import { JSDOM } from 'jsdom';
import { http, HttpResponse } from 'msw';
import { setupServer } from 'msw/node';
import type { CourseDetail, ItineraryStop } from '@yeolo/common';
import { trackEvent } from '@/lib/analytics';
import { CourseResult } from './CourseResult';

jest.mock('@/lib/analytics', () => ({ trackEvent: jest.fn() }));

const origin = 'https://yeolo.test';
const dom = new JSDOM('', { url: origin });
const server = setupServer();
const copy = jest.fn();
beforeAll(() => {
  Object.assign(globalThis, {
    window: dom.window,
    self: dom.window,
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
  jest.mocked(trackEvent).mockClear();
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
  const ui = render(<CourseResult course={course} onBack={back} />);
  expect(ui.getByRole('heading', { name: course.title })).toBeTruthy();
  expect(ui.getByRole('button', { name: '공유 링크 복사' })).toBeTruthy();
  expect(ui.getByAltText('1일차 여행 지도').getAttribute('src')).toBe(
    course.itinerary.days[0].mapImageUrl,
  );
  const map = ui.getByRole('link', {
    name: 'Google 지도에서 1일차 방문지 보기',
  });
  expect(map.textContent).toBe('Google 지도에서 1일차 방문지 보기');
  expect(map.querySelector('svg')).toBeNull();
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

it('총 예상 경비 아래의 예약 링크에 코스의 여행지, 공항과 실제 일정을 담는다', () => {
  const arrival = stop('나리타 국제공항', 1);
  arrival.place.category = 'AIRPORT';
  const [first, second] = course.itinerary.days;
  const ui = render(
    <CourseResult
      course={{
        ...course,
        itinerary: { days: [{ ...first, stops: [arrival] }, second] },
      }}
      onBack={jest.fn()}
    />,
  );
  const budget = ui.getByText('총 예상 경비');
  for (const [name, type] of [
    ['항공권 예약', 'flight'],
    ['호텔 예약', 'hotel'],
    ['투어·티켓 예약', 'ticket'],
  ]) {
    const link = ui.getByRole('link', { name });
    expect(budget.compareDocumentPosition(link)).toBe(
      dom.window.Node.DOCUMENT_POSITION_FOLLOWING,
    );
    const url = new URL(link.getAttribute('href')!, origin);
    expect(url.pathname).toBe('/booking');
    expect(Object.fromEntries(url.searchParams)).toMatchObject({
      type,
      source: 'course_detail',
      city: '도쿄',
      country: '일본',
      start: course.startDate,
      end: '2027-02-02',
      airport: arrival.place.placeName,
    });
  }
});

it('예시에서는 임시 날짜와 공유를 숨기고 예약 시 여행지만 전달한다', () => {
  const ui = render(
    <CourseResult
      course={{ ...course, coverImageUrl: '/images/dest-kyoto.png' }}
      preview
    />,
  );
  fireEvent.click(ui.getByRole('button', { name: 'Day 2 ₩3,000' }));
  const image = new URL(ui.getByAltText('도쿄').getAttribute('src')!, origin);
  expect(image.searchParams.get('url') ?? image.pathname).toBe(
    '/images/dest-kyoto.png',
  );
  expect(ui.getByText('1박 2일')).toBeTruthy();
  expect(ui.queryByText(/2027/)).toBeNull();
  const hotel = ui.getByRole('link', { name: '호텔 예약' });
  const params = new URL(hotel.getAttribute('href')!, origin).searchParams;
  expect(params.get('city')).toBe(course.destinationCity);
  expect(params.has('start')).toBe(false);
  expect(params.has('end')).toBe(false);
  expect(ui.queryByRole('button', { name: /공유/ })).toBeNull();
  expect(
    ui
      .getByRole('link', { name: '이 여행지로 코스 만들기' })
      .getAttribute('href'),
  ).toBe('/?destination=' + course.courseId);
  expect(
    ui.getByRole('link', { name: '여행지 탐색' }).getAttribute('href'),
  ).toBe('/destinations');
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
  const busyLabel = share.textContent;
  await waitFor(() => expect(copy).toHaveBeenCalledWith(shareUrl));
  const success = await ui.findByText('공유 링크를 복사했어요.');
  expect(busyLabel).toBe('공유 링크 복사');
  expect(success.getAttribute('role')).toBe('status');
  expect(success.classList.contains('sr-only')).toBe(true);
  expect(share.textContent).toBe('공유 링크 복사');
  expect(ui.queryByRole('alert')).toBeNull();
  expect(jest.mocked(trackEvent).mock.calls).toEqual([
    ['course_share_started'],
    ['course_share_failed'],
    ['course_share_started'],
    ['course_share_link_created'],
  ]);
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
  expect(jest.mocked(trackEvent).mock.calls).toEqual([
    ['course_share_started'],
    ['course_share_failed'],
  ]);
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
  copy.mockResolvedValue(undefined);
  const share = ui.getByRole('button', { name: '공유 링크 복사' });
  expect(share.querySelector('svg rect')).toBeTruthy();
  jest.useFakeTimers();
  try {
    await act(async () => {
      fireEvent.click(share);
    });
    expect(ui.queryByRole('textbox', { name: '코스 공유 링크' })).toBeNull();
    expect(ui.getByText('공유 링크를 복사했어요.')).toBeTruthy();
    expect(share.querySelector('svg rect')).toBeNull();
    act(() => {
      jest.advanceTimersByTime(2000);
    });
    expect(ui.queryByText('공유 링크를 복사했어요.')).toBeNull();
    expect(share.querySelector('svg rect')).toBeTruthy();
  } finally {
    jest.useRealTimers();
  }
  expect(copy).toHaveBeenCalledTimes(2);
  expect(jest.mocked(trackEvent).mock.calls).toEqual([
    ['course_share_started'],
    ['course_share_link_created'],
  ]);
});
