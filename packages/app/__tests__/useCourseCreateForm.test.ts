/**
 * @file useCourseCreateForm.test.ts
 * @description Verifies location search/selection (API-LOC-1~3), cancellation, and numeric budget submission (API-COURSE-1).
 */
import React from 'react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, renderHook } from '@testing-library/react-native';
import * as common from '@yeolo/common';
import { useCourseCreateForm } from '../src/hooks/useCourseCreateForm';

function renderForm(onSubmit?: (data: common.CourseCreateRequest) => void) {
  const client = new QueryClient({
    defaultOptions: { queries: { gcTime: 0 } },
  });
  return renderHook(() => useCourseCreateForm(onSubmit), {
    wrapper: ({ children }) =>
      React.createElement(QueryClientProvider, { client }, children),
  });
}

describe('course destination & budget form lifecycle (API-LOC-1~3, API-COURSE-1)', () => {
  beforeEach(() => {
    jest.useFakeTimers();
    jest.spyOn(common, 'fetchCountriesApi').mockResolvedValue({
      status: 200,
      message: '국가 목록 조회 성공',
      data: {
        countries: [{ countryName: '대한민국' }, { countryName: '일본' }],
      },
    });
    jest.spyOn(common, 'fetchCitiesApi').mockResolvedValue({
      status: 200,
      message: '도시 목록 조회 성공',
      data: {
        cities: [{ cityName: '도쿄' }, { cityName: '오사카' }],
      },
    });
    jest.spyOn(common, 'searchLocationsApi').mockResolvedValue({
      status: 200,
      message: '지역 검색 성공',
      data: {
        results: [
          {
            countryName: '일본',
            cities: [{ cityName: '도쿄' }],
          },
        ],
      },
    });
  });

  afterEach(() => {
    jest.useRealTimers();
    jest.restoreAllMocks();
  });

  async function advance(ms: number) {
    await act(async () => {
      await jest.advanceTimersByTimeAsync(ms);
    });
  }

  it('requests only a submitted country keyword even after typing stops', async () => {
    const { result } = await renderForm();
    await act(() => result.current.setDestinationCountry('대'));
    await advance(100);
    await act(() => result.current.setDestinationCountry('대한'));
    await advance(100);
    await act(() => result.current.setDestinationCountry('대한민국'));
    await advance(300);
    expect(common.searchLocationsApi).not.toHaveBeenCalled();
    await act(() => result.current.searchDestination('country'));
    expect(common.searchLocationsApi).toHaveBeenCalledTimes(1);
    expect(common.searchLocationsApi).toHaveBeenCalledWith(
      expect.any(String),
      '대한민국',
      expect.any(AbortSignal),
    );
  });

  it('aborts obsolete search requests and ignores their late responses', async () => {
    let resolveOld: (value: common.LocationSearchResponse) => void;
    jest.mocked(common.searchLocationsApi).mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          resolveOld = resolve;
        }),
    );
    const { result, unmount } = await renderForm();
    await act(() => result.current.setDestinationCity('도'));
    await advance(300);
    expect(common.searchLocationsApi).not.toHaveBeenCalled();
    await act(() => {
      void result.current.searchDestination('city');
    });
    const oldSignal = jest.mocked(common.searchLocationsApi).mock.calls[0][2];
    await act(() => result.current.setDestinationCity('오'));
    expect(oldSignal?.aborted).toBe(true);
    await advance(300);
    expect(common.searchLocationsApi).toHaveBeenCalledTimes(1);
    await act(() => result.current.searchDestination('city'));
    await act(() =>
      resolveOld({
        status: 200,
        message: '지역 검색 성공',
        data: {
          results: [
            {
              countryName: '일본',
              cities: [{ cityName: '도야마' }],
            },
          ],
        },
      }),
    );
    expect(result.current.citySuggestions).toEqual([
      {
        cityName: '도쿄',
        cityNameKo: '도쿄',
        countryName: '일본',
        countryNameKo: '일본',
      },
    ]);
    const currentSignal = jest.mocked(common.searchLocationsApi).mock
      .calls[1][2];
    await unmount();
    expect(currentSignal?.aborted).toBe(true);
  });

  it('does not fetch suggestions for a selected popular destination', async () => {
    const { result } = await renderForm();
    await act(() => result.current.setDestinationCity('도'));
    await advance(100);
    await act(() =>
      result.current.handleSelectPopularDestination('일본', '도쿄'),
    );
    await advance(300);
    expect(result.current.destinationCity).toBe('도쿄');
    expect(common.searchLocationsApi).not.toHaveBeenCalled();
    expect(common.fetchCitiesApi).not.toHaveBeenCalled();
  });

  it('검증된 국가에서 임의로 수정한 도시명은 제출하지 않는다', async () => {
    const onSubmit = jest.fn();
    const { result } = await renderForm(onSubmit);
    await act(() => {
      result.current.handleSelectPopularDestination('일본', '도쿄');
      result.current.handleStartDateChange('2026-10-20');
      result.current.handleEndDateChange('2026-10-23');
    });
    await act(() => result.current.setDestinationCity('없는 도시'));
    await act(() => result.current.handleSubmit());
    expect(onSubmit).not.toHaveBeenCalled();
    expect(result.current.isFormValid).toBe(false);
  });

  it('서버가 반환한 동명 도시는 인기 여행지의 국가와 달라도 선택할 수 있다', async () => {
    const { result } = await renderForm();
    await act(() => {
      result.current.handleSelectCity({
        cityName: '시드니',
        cityNameKo: '시드니',
        countryNameKo: '캐나다',
      });
      result.current.handleStartDateChange('2026-10-20');
      result.current.handleEndDateChange('2026-10-23');
    });
    expect(result.current.isFormValid).toBe(true);
    expect(result.current.destinationCountry).toBe('캐나다');
    expect(common.fetchCitiesApi).not.toHaveBeenCalled();
  });

  it('늦게 도착한 이전 추천 도시 검증 결과는 새 여행지에 영향을 주지 않는다', async () => {
    let resolveOld!: (value: common.CityListResponse) => void;
    jest.mocked(common.fetchCitiesApi).mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          resolveOld = resolve;
        }),
    );
    const { result } = await renderForm();
    await act(() => {
      result.current.handleSelectPopularDestination('일본', '서울');
      result.current.handleStartDateChange('2026-10-20');
      result.current.handleEndDateChange('2026-10-23');
    });
    expect(result.current.isFormValid).toBe(false);
    expect(result.current.checkingDestination).toBe(true);
    await act(() =>
      result.current.handleSelectListedDestination('캐나다', '시드니'),
    );
    await act(() =>
      resolveOld({ status: 200, message: 'ok', data: { cities: [] } }),
    );
    await advance(5);
    expect(result.current.isFormValid).toBe(true);
    expect(result.current.destinationUnavailable).toBe(false);
  });

  it.each([
    ['도 쿄', '도쿄'],
    ['Tokyo', '도쿄'],
    ['도쿄', 'Tokyo'],
    ['Tōkyō', 'Tokyo'],
  ])(
    '저장한 %s와 표시명 %s의 언어·표기 차이로 생성을 막지 않는다',
    async (city, cityName) => {
      jest.mocked(common.fetchCitiesApi).mockResolvedValueOnce({
        status: 200,
        message: 'ok',
        data: { cities: [{ cityName }] },
      });
      const { result } = await renderForm();
      await act(() => {
        result.current.handleSelectPopularDestination('Japan', city);
        result.current.handleStartDateChange('2026-10-20');
        result.current.handleEndDateChange('2026-10-23');
      });
      await advance(5);
      expect(result.current.isFormValid).toBe(true);
      expect(result.current.destinationUnavailable).toBe(false);
    },
  );

  it('submits numeric budget in CourseCreateRequest (API-COURSE-1)', async () => {
    const onSubmit = jest.fn();
    const { result } = await renderForm(onSubmit);

    await act(() => {
      result.current.handleSelectPopularDestination('포르투갈', '리스본');
      result.current.handleStartDateChange('2026-10-20');
      result.current.handleEndDateChange('2026-10-23');
      result.current.setBudget(1600000);
    });

    expect(result.current.isFormValid).toBe(true);

    await act(() => {
      result.current.handleSubmit();
    });

    expect(onSubmit).toHaveBeenCalledWith({
      destinationCountry: '포르투갈',
      destinationCity: '리스본',
      startDate: '2026-10-20',
      totalDays: 4,
      budget: 1600000,
    });
  });
});
