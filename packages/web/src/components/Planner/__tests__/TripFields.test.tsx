/**
 * @file TripFields.test.tsx
 * @description 추천 여행지와 날짜·예산 선택, 요청 변환, 로그인 전후 조건 복원 검증
 */
import { useState } from 'react';
import { fireEvent, render, screen } from '@testing-library/react';
import { TripFields } from '../TripFields';
import {
  initialDraft,
  requestFor,
  saveForLogin,
  takeDraft,
  type Draft,
} from '../trip';

// jsdom doesn't yet implement the native dialog methods used by Sheet.
beforeAll(() => {
  HTMLDialogElement.prototype.showModal = function () {
    this.open = true;
  };
  HTMLDialogElement.prototype.close = function () {
    this.open = false;
  };
});

beforeEach(() => {
  jest.useFakeTimers({ now: new Date(2027, 0, 15, 12) });
});

afterEach(() => {
  jest.useRealTimers();
  sessionStorage.clear();
});

const draft: Draft = {
  destination: { country: '일본', city: '도쿄' },
  start: '2027-01-15',
  end: '2027-02-12',
  budget: 2000000,
};

function form(initial = initialDraft) {
  const submit = jest.fn();
  function TestForm() {
    const [values, setValues] = useState(initial);
    return (
      <TripFields
        draft={values}
        update={setValues}
        onCreate={() => submit(requestFor(values))}
      />
    );
  }
  render(<TestForm />);
  return submit;
}

function click(name: string | RegExp) {
  fireEvent.click(screen.getByRole('button', { name }));
}

it('추천 여행지를 선택한 뒤 날짜가 비어 있으면 달력을 열고, 두 달에 걸쳐 최대 29일을 선택한다', () => {
  const submit = form();
  click('도쿄');
  click('여행 코스 만들기');
  expect(submit).not.toHaveBeenCalled();
  expect(
    screen.getByRole('dialog', { name: '언제 떠나시나요?' }),
  ).toBeVisible();
  expect(screen.getByRole('button', { name: '이전 달' })).toBeDisabled();
  expect(screen.getByRole('button', { name: '2027-01-14' })).toBeDisabled();
  click('2027-01-15');
  click('다음 달');
  click('2027-02-13');
  expect(
    screen.getByText('여행은 최대 29일까지 선택할 수 있어요.'),
  ).toBeVisible();
  expect(screen.getByRole('button', { name: '2027-02-13' })).toHaveAttribute(
    'aria-pressed',
    'false',
  );
  click('2027-02-12');
  expect(screen.getByText('28박 29일')).toBeVisible();
  click('27.01.15 – 27.02.12 선택');
  expect(screen.queryByRole('dialog')).toBeNull();
  click(/여행 예산/);
  click('200만원');
  click('예산 선택');
  click('여행 코스 만들기');
  expect(submit).toHaveBeenCalledTimes(1);
  expect(submit).toHaveBeenCalledWith({
    destinationCountry: '일본',
    destinationCity: '도쿄',
    startDate: '2027-01-15',
    totalDays: 29,
    budget: 2000000,
  });
});

it('당일치기와 슬라이더 예산을 원 단위로 전달하고 창을 닫은 변경은 버린다', () => {
  const submit = form();
  click('다른 여행지 추천');
  click('부산');
  click(/여행 날짜/);
  click('2027-01-15');
  click('당일치기로 선택');
  click(/여행 예산/);
  click('500만원');
  click('닫기');
  expect(screen.getByRole('button', { name: /여행 예산/ })).toHaveTextContent(
    '총 300만원',
  );
  click(/여행 예산/);
  const slider = screen.getByRole('slider', { name: '여행 예산' });
  fireEvent.change(slider, { target: { value: '1700000' } });
  expect(slider).toHaveAttribute('aria-valuetext', '170만원');
  click('예산 선택');
  click('여행 코스 만들기');
  expect(submit).toHaveBeenCalledWith({
    destinationCountry: '대한민국',
    destinationCity: '부산',
    startDate: '2027-01-15',
    totalDays: 1,
    budget: 1700000,
  });
});

it.each([
  { destination: null },
  { start: '2027-01-14' },
  { start: '2027-02-13' },
  { end: '2027-02-13' },
  { start: '2027-02-28', end: '2027-02-29' },
  { budget: 400000 },
  { budget: 550000 },
  { budget: 10100000 },
])('유효하지 않은 조건 %j은 코스 생성 요청으로 변환하지 않는다', (invalid) => {
  expect(requestFor({ ...draft, ...invalid })).toBeNull();
});

it.each([500000, 10000000])('예산 경계값 %d원을 허용한다', (budget) => {
  expect(requestFor({ ...draft, budget })).toMatchObject({ budget });
});

it.each([true, false])(
  '로그인 후 복귀 위치와 여행 조건을 한 번만 복원한다 (내 코스 %s)',
  (library) => {
    saveForLogin(draft, library);
    const restored = takeDraft();
    expect(restored).toEqual({ draft, library });
    expect(takeDraft()).toBeNull();
    const submit = form(restored!.draft);
    expect(
      screen.getByRole('button', { name: /여행지.*일본.*도쿄/ }),
    ).toBeVisible();
    expect(screen.getByRole('button', { name: /여행 날짜/ })).toHaveTextContent(
      '27.01.15 – 27.02.12',
    );
    expect(screen.getByRole('button', { name: /여행 예산/ })).toHaveTextContent(
      '총 200만원',
    );
    click('여행 코스 만들기');
    expect(submit).toHaveBeenCalledWith(requestFor(draft));
  },
);

it('개인 코스에서 로그인하면 해당 UUID와 여행 조건을 한 번만 복원한다', () => {
  const courseId = 'fa108156-0cf9-41d9-bef9-594aa13a3bda';
  saveForLogin(draft, true, courseId);
  expect(takeDraft()).toEqual({ draft, library: true, courseId });
  expect(takeDraft()).toBeNull();
});

it.each([
  [true, '../../about'],
  [true, 'fa108156-0cf9-41d9-bef9-594aa13a3bda?next=/about'],
  [false, 'fa108156-0cf9-41d9-bef9-594aa13a3bda'],
])(
  '잘못된 복귀 위치는 무시하고 입력은 유지한다 (%s, %s)',
  (library, courseId) => {
    sessionStorage.setItem(
      'yeolo.planner.draft',
      JSON.stringify({ draft, library, courseId }),
    );
    expect(takeDraft()).toStrictEqual({ draft, library });
  },
);

it('로그인 전 보관한 예산과 날짜가 유효하지 않으면 기본값으로 복원한다', () => {
  saveForLogin({ ...draft, budget: 1, end: '2027-02-29' }, true);
  expect(takeDraft()?.draft).toEqual({
    ...draft,
    budget: initialDraft.budget,
    end: '',
  });
});
