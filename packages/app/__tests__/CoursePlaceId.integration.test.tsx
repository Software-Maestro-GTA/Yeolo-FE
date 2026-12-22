/**
 * @file CoursePlaceId.integration.test.tsx
 * @description API-COURSE-2의 placeId 및 mapImageUrl 응답이 실제 HTTP 클라이언트를 거쳐 지도 검색·길찾기에 전달되는지 검증합니다.
 * @jest-environment-options {"customExportConditions":["node","node-addons"]}
 */
import React from 'react';
import { Linking } from 'react-native';
import { fireEvent } from '@testing-library/react-native';
import { http, HttpResponse } from 'msw';
import { setupServer } from 'msw/node';
import { getCourseDetailApi } from '../../common/src/api/course';
import { ItineraryTimelineItem } from '../src/components/course/ItineraryTimelineItem';
import { reelCourse } from './mocks/reel-fixtures';
import { renderWithQueryClient as render } from './test-utils';

const server = setupServer();

beforeAll(() => server.listen({ onUnhandledRequest: 'error' }));
afterEach(() => {
  server.resetHandlers();
  jest.restoreAllMocks();
});
afterAll(() => server.close());

it('새 코스 응답의 Google ID를 이름이 같은 장소 검색과 도착지 길찾기에 사용한다', async () => {
  const first = {
    sequence: 1,
    stayMinutes: 90,
    memo: '',
    reason: '',
    cost: 0,
    place: {
      placeId: 'ChIJ_jean_georges_new_york_fixture',
      placeName: '장 조르주',
      category: '식당',
    },
  };
  const second = {
    ...first,
    sequence: 2,
    place: {
      placeId: 'ChIJ_next_new_york_fixture',
      placeName: '다음 장소',
      category: '카페',
    },
  };
  const mapImageUrl = 'https://maps.test/route.png';
  const course = {
    ...reelCourse,
    itinerary: {
      days: [
        { day: 1, date: '2026-10-25', mapImageUrl, stops: [first, second] },
      ],
    },
  };
  server.use(
    http.get(
      'https://api.test/api/courses/google-place-course',
      ({ request }) => {
        expect(request.headers.get('Authorization')).toBe(
          'Bearer fixture-token',
        );
        expect(request.headers.get('Accept-Language')).toBe('ko');
        return HttpResponse.json({
          status: 200,
          message: '여행 코스 조회 성공',
          data: { course },
        });
      },
    ),
  );
  const detail = await getCourseDetailApi(
    'https://api.test',
    'fixture-token',
    'google-place-course',
  );
  const [stop, next] = detail.itinerary.days[0].stops;
  expect(stop.place).toHaveProperty(
    'placeId',
    'ChIJ_jean_georges_new_york_fixture',
  );
  expect(detail.itinerary.days[0].mapImageUrl).toBe(mapImageUrl);

  const open = jest.spyOn(Linking, 'openURL').mockResolvedValue(undefined);
  const ui = await render(<ItineraryTimelineItem stop={stop} />);
  await fireEvent.press(ui.getByTestId('map-link-1'));
  const search = new URL(open.mock.calls[0][0]);
  expect(search.searchParams.get('query')).toBe('장 조르주');
  expect(search.searchParams.get('query_place_id')).toBe(
    'ChIJ_jean_georges_new_york_fixture',
  );
  await ui.rerender(
    <ItineraryTimelineItem stop={next} previousPlace={stop.place} />,
  );
  await fireEvent.press(ui.getByRole('link', { name: /길찾기/ }));
  const directions = new URL(open.mock.calls[1][0]);
  expect(directions.searchParams.get('origin_place_id')).toBe(
    'ChIJ_jean_georges_new_york_fixture',
  );
  expect(directions.searchParams.get('destination_place_id')).toBe(
    'ChIJ_next_new_york_fixture',
  );
});
