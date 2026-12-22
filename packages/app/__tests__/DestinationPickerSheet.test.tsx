/**
 * @file DestinationPickerSheet.test.tsx
 * @description Verifies the initial country layout and explicit destination search with cancellation.
 */
import React from 'react';
import { Dimensions, FlatList } from 'react-native';
import {
  act,
  fireEvent,
  screen,
  waitFor,
  within,
} from '@testing-library/react-native';
import * as commonApi from '@yeolo/common';
import { renderWithQueryClient as render } from './test-utils';
import {
  layoutDestinationCountries,
  revealDestinationCountry,
} from './mocks/destinationPickerLayout';
import { DestinationPickerSheet } from '../src/components/course/DestinationPickerSheet';

const countriesResponse = {
  status: 200,
  message: 'ok',
  data: {
    countries: ['프랑스', '일본', '대한민국', '태국', '포르투갈'].map(
      (countryName) => ({ countryName }),
    ),
  },
};
const props = { onClose: jest.fn(), onSelect: jest.fn() };
const measurePattern = /^destination-country-measure-/;
const hidden = { includeHiddenElements: true };
const countryList = () => screen.getByTestId('destination-countries');
const layoutRow = async (country: string, height: number) => {
  await fireEvent(
    screen.getByTestId('destination-country-' + country),
    'layout',
    {
      nativeEvent: { layout: { x: 0, y: 0, width: 150, height } },
    },
  );
};
describe('DestinationPickerSheet virtualized countries', () => {
  let scrollToIndex: jest.SpyInstance;
  let scrollToOffset: jest.SpyInstance;

  beforeEach(() => {
    jest
      .spyOn(commonApi, 'fetchCountriesApi')
      .mockResolvedValue(countriesResponse);
    jest.spyOn(commonApi, 'fetchCitiesApi').mockResolvedValue({
      status: 200,
      message: 'ok',
      data: { cities: [] },
    });
    jest.spyOn(commonApi, 'searchLocationsApi').mockResolvedValue({
      status: 200,
      message: 'ok',
      data: { results: [] },
    });
    scrollToIndex = jest
      .spyOn(FlatList.prototype, 'scrollToIndex')
      .mockImplementation(() => {});
    scrollToOffset = jest
      .spyOn(FlatList.prototype, 'scrollToOffset')
      .mockImplementation(() => {});
  });
  afterEach(() => {
    jest.useRealTimers();
    jest.restoreAllMocks();
  });

  it('숨은 사전 측정 없이 첫 화면을 표시하고 보이는 행의 줄바꿈을 다음 위치에 반영한다', async () => {
    await render(<DestinationPickerSheet {...props} visible />);
    await screen.findByTestId('destination-country-대한민국');
    expect(screen.queryAllByTestId(measurePattern, hidden)).toHaveLength(0);
    await layoutRow('대한민국', 84);
    await layoutRow('일본', 64);
    await layoutRow('포르투갈', 72);
    const list = countryList();
    expect(list.props.getItemLayout(list.props.data, 0)).toEqual({
      index: 0,
      length: 58,
      offset: 0,
    });
    expect(list.props.getItemLayout(list.props.data, 3)).toEqual({
      index: 3,
      length: 64,
      offset: 200,
    });
    expect(list.props.getItemLayout(list.props.data, 5)).toEqual({
      index: 5,
      length: 72,
      offset: 322,
    });
    expect(scrollToIndex).not.toHaveBeenCalled();
    expect(scrollToOffset).not.toHaveBeenCalled();
  });

  it('닫으면 목록을 제거하고 재개방하면 확정 국가를 바로 표시한다', async () => {
    const ui = await render(
      <DestinationPickerSheet {...props} visible initialCountry='포르투갈' />,
    );
    await layoutDestinationCountries();
    await fireEvent.press(await revealDestinationCountry('일본'));
    expect(screen.getByTestId('destination-country-일본')).toHaveProp(
      'accessibilityState',
      { selected: true },
    );
    await ui.rerender(
      <DestinationPickerSheet
        {...props}
        visible={false}
        initialCountry='포르투갈'
      />,
    );
    expect(screen.queryByTestId('destination-countries', hidden)).toBeNull();
    await ui.rerender(
      <DestinationPickerSheet {...props} visible initialCountry='포르투갈' />,
    );
    await screen.findByTestId('destination-countries');
    expect(screen.queryAllByTestId(measurePattern, hidden)).toHaveLength(0);
    expect(countryList().props.initialScrollIndex).toBe(5);
    expect(screen.getByTestId('destination-country-포르투갈')).toHaveProp(
      'accessibilityState',
      { selected: true },
    );
    expect(scrollToIndex).not.toHaveBeenCalled();
    expect(scrollToOffset).not.toHaveBeenCalled();
  });

  it('국가 조회가 늦어도 인기 여행지를 바로 고를 수 있고 실측을 기다리지 않는다', async () => {
    let resolveCountries!: (value: typeof countriesResponse) => void;
    jest.mocked(commonApi.fetchCountriesApi).mockReturnValue(
      new Promise((resolve) => {
        resolveCountries = resolve;
      }),
    );
    await render(<DestinationPickerSheet {...props} visible />);
    expect(screen.getByTestId('destination-city-도쿄')).toBeTruthy();
    await act(async () => resolveCountries(countriesResponse));
    await screen.findByTestId('destination-country-프랑스');
    expect(screen.queryAllByTestId(measurePattern, hidden)).toHaveLength(0);
    expect(scrollToIndex).not.toHaveBeenCalled();
  });

  it('긴 목록도 첫 렌더부터 선택 인덱스를 사용하고 나중에 복원 스크롤을 예약하지 않는다', async () => {
    jest.useFakeTimers();
    jest.mocked(commonApi.fetchCountriesApi).mockResolvedValue({
      ...countriesResponse,
      data: {
        countries: [
          ...countriesResponse.data.countries,
          ...Array.from({ length: 25 }, (_, index) => ({
            countryName: `가나 ${index + 1}`,
          })),
        ],
      },
    });
    await render(
      <DestinationPickerSheet {...props} visible initialCountry='프랑스' />,
    );
    await layoutDestinationCountries();
    expect(countryList().props.initialScrollIndex).toBe(31);
    expect(screen.getByTestId('destination-country-프랑스')).toBeTruthy();
    expect(screen.queryByTestId('destination-country-대한민국')).toBeNull();
    expect(screen.queryAllByTestId(measurePattern, hidden)).toHaveLength(0);
    expect(
      countryList().props.getItemLayout(countryList().props.data, 31),
    ).toEqual({ index: 31, length: 58, offset: 1798 });
    await act(async () => {
      await jest.advanceTimersByTimeAsync(2000);
    });
    expect(scrollToIndex).not.toHaveBeenCalled();
    expect(scrollToOffset).not.toHaveBeenCalled();
  });

  it('직접 탐색한 뒤 검색을 지우면 현재 탐색 국가에서 목록을 다시 표시한다', async () => {
    await render(
      <DestinationPickerSheet {...props} visible initialCountry='포르투갈' />,
    );
    await layoutDestinationCountries();
    await fireEvent.press(await revealDestinationCountry('일본'));
    await fireEvent.changeText(screen.getByTestId('destination-search'), '일');
    expect(screen.queryByTestId('destination-countries')).toBeNull();
    await fireEvent.changeText(screen.getByTestId('destination-search'), '');
    await screen.findByTestId('destination-countries');
    expect(countryList().props.initialScrollIndex).toBe(3);
    expect(screen.getByTestId('destination-country-일본')).toHaveProp(
      'accessibilityState',
      { selected: true },
    );
    expect(scrollToIndex).not.toHaveBeenCalled();
    expect(scrollToOffset).not.toHaveBeenCalled();
  });

  it('입력 후 기다려도 검색을 요청하지 않고 검색 버튼이나 키보드로 확정해야 호출한다', async () => {
    jest.useFakeTimers();
    await render(<DestinationPickerSheet {...props} visible />);
    const input = screen.getByTestId('destination-search');
    await fireEvent.changeText(input, '   ');
    await fireEvent(input, 'submitEditing');
    await fireEvent.changeText(input, '   일 ');
    await act(() => jest.advanceTimersByTimeAsync(1000));
    expect(commonApi.searchLocationsApi).not.toHaveBeenCalled();
    expect(screen.queryByText('검색 결과가 없습니다.')).toBeNull();
    await fireEvent(input, 'submitEditing');
    expect(commonApi.searchLocationsApi).toHaveBeenCalledTimes(1);
    expect(commonApi.searchLocationsApi).toHaveBeenCalledWith(
      expect.any(String),
      '일',
      expect.any(AbortSignal),
    );
    expect(await screen.findByText('검색 결과가 없습니다.')).toBeTruthy();
    await fireEvent.changeText(input, '일본');
    await act(() => jest.advanceTimersByTimeAsync(1000));
    expect(commonApi.searchLocationsApi).toHaveBeenCalledTimes(1);
    await fireEvent.press(screen.getByRole('button', { name: '검색' }));
    expect(commonApi.searchLocationsApi).toHaveBeenCalledTimes(2);
    expect(commonApi.searchLocationsApi).toHaveBeenLastCalledWith(
      expect.any(String),
      '일본',
      expect.any(AbortSignal),
    );
  });

  it('검색어를 변경하거나 시트를 닫으면 이전 요청을 취소하고 다시 열어도 자동으로 검색하지 않는다', async () => {
    const search = jest.mocked(commonApi.searchLocationsApi);
    search.mockImplementation(() => new Promise(() => {}));
    const { rerender } = await render(
      <DestinationPickerSheet {...props} visible />,
    );
    const input = screen.getByTestId('destination-search');
    await fireEvent.changeText(input, '서울');
    await fireEvent(input, 'submitEditing');
    const first = search.mock.calls[0][2];
    await fireEvent.changeText(input, '도쿄');
    expect(first?.aborted).toBe(true);
    await fireEvent(input, 'submitEditing');
    const second = search.mock.calls[1][2];
    await rerender(<DestinationPickerSheet {...props} visible={false} />);
    expect(second?.aborted).toBe(true);
    await rerender(<DestinationPickerSheet {...props} visible />);
    expect(search).toHaveBeenCalledTimes(2);
    expect(screen.getByTestId('destination-search').props.value).toBe('');
  });

  it.each([{ width: 240 }, { fontScale: 1.6 }])(
    '너비나 글자 크기 변경 시 이전 줄바꿈과 지연 이벤트가 새 목록을 덮어쓰지 않는다 %j',
    async (change) => {
      const previousWindow = Dimensions.get('window');
      await render(
        <DestinationPickerSheet {...props} visible initialCountry='포르투갈' />,
      );
      const row = await screen.findByTestId('destination-country-포르투갈');
      const oldLayout = row.props.onLayout;
      await layoutRow('포르투갈', 90);
      try {
        await act(async () =>
          Dimensions.set({ window: { ...previousWindow, ...change } }),
        );
        expect(screen.queryAllByTestId(measurePattern, hidden)).toHaveLength(0);
        expect(screen.getByTestId('destination-country-포르투갈')).toHaveProp(
          'accessibilityState',
          { selected: true },
        );
        await layoutRow('포르투갈', 84);
        await act(() => oldLayout({ nativeEvent: { layout: { height: 95 } } }));
        const list = countryList();
        expect(list.props.initialScrollIndex).toBe(5);
        expect(list.props.getItemLayout(list.props.data, 5)).toEqual({
          index: 5,
          length: 84,
          offset: 290,
        });
      } finally {
        await act(async () => Dimensions.set({ window: previousWindow }));
      }
    },
  );

  it('하루가 지나 서버 국가 목록이 바뀌면 새 이름순 목록의 인덱스를 계산한다', async () => {
    jest.useFakeTimers();
    const ui = await render(
      <DestinationPickerSheet {...props} visible initialCountry='포르투갈' />,
    );
    await layoutDestinationCountries();
    await ui.rerender(
      <DestinationPickerSheet
        {...props}
        visible={false}
        initialCountry='포르투갈'
      />,
    );
    jest.setSystemTime(Date.now() + 25 * 60 * 60 * 1000);
    jest.mocked(commonApi.fetchCountriesApi).mockResolvedValue({
      ...countriesResponse,
      data: {
        countries: [
          ...countriesResponse.data.countries,
          { countryName: '캐나다' },
        ],
      },
    });
    await ui.rerender(
      <DestinationPickerSheet {...props} visible initialCountry='포르투갈' />,
    );
    await waitFor(() =>
      expect(countryList().props.data).toContainEqual({
        countryName: '캐나다',
      }),
    );
    await layoutDestinationCountries();
    const list = countryList();
    expect(list.props.initialScrollIndex).toBe(6);
    expect(list.props.getItemLayout(list.props.data, 6)).toEqual({
      index: 6,
      length: 58,
      offset: 348,
    });
  });

  it('23시간 동안 도시별 캐시를 유지하고 만료 후 갱신 중이거나 실패해도 기존 도시를 표시한다', async () => {
    jest.useFakeTimers();
    const fetchCities = jest.mocked(commonApi.fetchCitiesApi);
    fetchCities.mockImplementation(async (_, name) => ({
      status: 200,
      message: 'ok',
      data: { cities: [{ cityName: name === '일본' ? '도쿄' : '방콕' }] },
    }));
    const ui = await render(<DestinationPickerSheet {...props} visible />);
    await fireEvent.press(
      await screen.findByTestId('destination-country-일본'),
    );
    await screen.findByTestId('destination-city-도쿄');
    await fireEvent.press(await revealDestinationCountry('태국'));
    await screen.findByTestId('destination-city-방콕');
    await ui.rerender(<DestinationPickerSheet {...props} visible={false} />);
    await act(async () => jest.advanceTimersByTimeAsync(23 * 60 * 60 * 1000));
    await ui.rerender(
      <DestinationPickerSheet {...props} visible initialCountry='일본' />,
    );
    expect(screen.getByTestId('destination-city-도쿄')).toBeTruthy();
    expect(fetchCities).toHaveBeenCalledTimes(2);
    expect(commonApi.fetchCountriesApi).toHaveBeenCalledTimes(1);
    await ui.rerender(
      <DestinationPickerSheet
        {...props}
        visible={false}
        initialCountry='일본'
      />,
    );
    let fail!: (error: Error) => void;
    fetchCities.mockImplementationOnce(
      () =>
        new Promise((_, reject) => {
          fail = reject;
        }),
    );
    jest.setSystemTime(Date.now() + 2 * 60 * 60 * 1000);
    await ui.rerender(
      <DestinationPickerSheet {...props} visible initialCountry='일본' />,
    );
    expect(fetchCities).toHaveBeenCalledTimes(3);
    expect(screen.getByTestId('destination-city-도쿄')).toBeTruthy();
    await act(async () => fail(new Error('offline')));
    await screen.findByText('다시 시도');
    expect(screen.getByTestId('destination-city-도쿄')).toBeTruthy();
  });

  it('국가 조회가 실패하고 도시 조회만 성공해도 국가 목록에서 재시도할 수 있다', async () => {
    jest
      .mocked(commonApi.fetchCountriesApi)
      .mockRejectedValueOnce(new Error('국가 목록 조회 실패'))
      .mockResolvedValue(countriesResponse);
    jest.mocked(commonApi.fetchCitiesApi).mockResolvedValue({
      status: 200,
      message: 'ok',
      data: { cities: [{ cityName: '파리' }] },
    });
    await render(
      <DestinationPickerSheet {...props} visible initialCountry='프랑스' />,
    );
    await screen.findByTestId('destination-city-파리');
    await layoutDestinationCountries();
    expect(screen.getByTestId('destination-country-popular')).toBeTruthy();
    const pane = within(screen.getByTestId('destination-country-pane'));
    expect(pane.getByText('여행지를 불러오지 못했어요.')).toBeTruthy();
    await fireEvent.press(pane.getByText('다시 시도'));
    await waitFor(() =>
      expect(commonApi.fetchCountriesApi).toHaveBeenCalledTimes(2),
    );
    await screen.findByTestId('destination-country-프랑스');
    await layoutDestinationCountries();
    expect(countryList().props.initialScrollIndex).toBe(6);
    expect(screen.getByTestId('destination-country-프랑스')).toHaveProp(
      'accessibilityState',
      { selected: true },
    );
    expect(pane.queryByText('다시 시도')).toBeNull();
    expect(screen.getByTestId('destination-city-파리')).toBeTruthy();
  });

  it('첫 국가 조회가 실패해도 로컬 인기 탭을 선택할 수 있다', async () => {
    jest
      .mocked(commonApi.fetchCountriesApi)
      .mockRejectedValue(new Error('국가 목록 조회 실패'));
    await render(
      <DestinationPickerSheet {...props} visible initialCountry='프랑스' />,
    );
    await layoutDestinationCountries();
    await fireEvent.press(screen.getByTestId('destination-country-popular'));
    expect(screen.getByTestId('destination-country-popular')).toHaveProp(
      'accessibilityState',
      { selected: true },
    );
  });

  it.each(['', '목록에 없는 국가'])(
    '선택 값이 %s이면 유효한 인기 인덱스로 처음 표시한다',
    async (initialCountry) => {
      await render(
        <DestinationPickerSheet
          {...props}
          visible
          initialCountry={initialCountry}
        />,
      );
      await layoutDestinationCountries();
      expect(countryList().props.initialScrollIndex).toBe(0);
      expect(scrollToIndex).not.toHaveBeenCalled();
      expect(scrollToOffset).not.toHaveBeenCalled();
    },
  );
});
