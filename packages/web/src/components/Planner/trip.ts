/**
 * @file trip.ts
 * @description 여행 조건을 검증하고 로그인과 여행지 탐색 후 현재 탭의 입력과 복귀 위치를 복원합니다.
 */
import {
  calculateTotalDays,
  DATE_REGEX,
  type CourseCreateRequest,
} from '@yeolo/common';

export type Destination = { country: string; city: string };
export type Dates = { start: string; end: string };
export interface Draft extends Dates {
  destination: Destination | null;
  budget: number;
}
export const initialDraft: Draft = {
  destination: null,
  start: '',
  end: '',
  budget: 3000000,
};
export const maxDays = 29;
export const budgetLimits = { min: 500000, max: 10000000, step: 100000 };

export function dateKey(date: Date) {
  return [
    date.getFullYear(),
    String(date.getMonth() + 1).padStart(2, '0'),
    String(date.getDate()).padStart(2, '0'),
  ].join('-');
}
export function formatDate(value: string) {
  return value.slice(2).replaceAll('-', '.');
}
export function duration(n: number) {
  return n === 1 ? '당일치기' : `${n - 1}박 ${n}일`;
}
export function money(amount: number) {
  return (amount / 10000).toLocaleString('ko-KR') + '만원';
}
function validDate(value: string) {
  return (
    DATE_REGEX.test(value) && dateKey(new Date(value + 'T12:00:00')) === value
  );
}

export function requestFor({
  destination,
  start,
  end,
  budget,
}: Draft): CourseCreateRequest | null {
  const totalDays = calculateTotalDays(start, end);
  if (
    !destination?.city ||
    !destination.country ||
    !validDate(start) ||
    !validDate(end) ||
    start < dateKey(new Date()) ||
    !totalDays ||
    totalDays > maxDays ||
    !Number.isInteger(budget) ||
    budget < budgetLimits.min ||
    budget > budgetLimits.max ||
    budget % budgetLimits.step
  )
    return null;
  return {
    destinationCountry: destination.country,
    destinationCity: destination.city,
    startDate: start,
    totalDays,
    budget,
  };
}

/** @param value 주소나 저장소에서 읽은 값 @returns 코스 UUID 형식 여부 */
export function isCourseId(value: unknown): value is string {
  return (
    typeof value === 'string' &&
    /^[\da-f]{8}-(?:[\da-f]{4}-){3}[\da-f]{12}$/i.test(value)
  );
}

const key = 'yeolo.planner.draft';
export function saveForLogin(
  draft: Draft,
  library: boolean,
  courseId?: string,
) {
  try {
    sessionStorage.setItem(key, JSON.stringify({ draft, library, courseId }));
  } catch {
    /* 로그인이 저장소 지원에 의존하지 않도록 한다. */
  }
}

/** 이전 계정에서 작성한 조건이 다음 방문에 복원되지 않도록 합니다. */
export function clearDraft() {
  try {
    sessionStorage.removeItem(key);
  } catch {
    // 저장소 사용이 차단돼도 로그아웃을 진행합니다.
  }
}

export function takeDraft(): {
  draft: Draft;
  library: boolean;
  courseId?: string;
} | null {
  try {
    const entry = sessionStorage.getItem(key);
    if (!entry) return null;
    sessionStorage.removeItem(key);
    const { draft, library, courseId } = JSON.parse(entry);
    const { destination, start, end, budget } = draft;
    if (
      destination !== null &&
      (typeof destination.city !== 'string' ||
        typeof destination.country !== 'string')
    )
      return null;
    return {
      draft: {
        destination,
        start: validDate(start) ? start : '',
        end: validDate(end) ? end : '',
        budget:
          Number.isInteger(budget) &&
          budget >= budgetLimits.min &&
          budget <= budgetLimits.max &&
          budget % budgetLimits.step === 0
            ? budget
            : initialDraft.budget,
      },
      library: library === true,
      ...(library === true && isCourseId(courseId) ? { courseId } : {}),
    };
  } catch {
    return null;
  }
}
