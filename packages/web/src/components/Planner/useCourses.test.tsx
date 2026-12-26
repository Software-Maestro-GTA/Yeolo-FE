/**
 * @file useCourses.test.tsx
 * @description 실제 공통 API를 사용하는 코스 생성·재구독·조회 흐름을 검증합니다.
 * @jest-environment node
 */
import { QueryClient } from '@tanstack/react-query';
import {
  act,
  fireEvent,
  render,
  renderHook,
  waitFor,
} from '@testing-library/react';
import { JSDOM } from 'jsdom';
import { http, HttpResponse } from 'msw';
import { setupServer } from 'msw/node';
import { trackEvent } from '@/lib/analytics';
import { SessionProvider } from './SessionProvider';
import { SavedCourses } from './Collection';
import { Planner } from './Planner';
import { initialDraft, saveForLogin } from './trip';
import { useCourses } from './useCourses';

jest.mock('@/lib/analytics', () => ({ trackEvent: jest.fn() }));
const mockRouter = { push: jest.fn(), replace: jest.fn(), back: jest.fn() };
jest.mock('next/navigation', () => ({
  ...jest.requireActual('next/navigation'),
  useRouter: () => mockRouter,
}));

const tracked = jest.mocked(trackEvent);
const generationFunnel = [
  ['course_generation_start'],
  ['course_generation_complete'],
  ['course_result_opened', { entry_source: 'generation_screen' }],
];

const origin = 'https://yeolo.test';
const api = origin + '/api/courses';
const jobId = '130904ee-ac3c-439c-bb53-d5a96f6bb4f2';
const courseId = 'fa108156-0cf9-41d9-bef9-594aa13a3bda';
const input = {
  destinationCity: '제주',
  destinationCountry: '대한민국',
  startDate: '2027-05-01',
  budget: 320000,
  totalDays: 2,
};
const summary = {
  ...input,
  courseId,
  title: '제주 바다 여행',
  coverImageUrl: '',
  tags: [],
  createdAt: '2026-12-01T00:00:00.000Z',
};
const course = { ...summary, userId: 'owner', itinerary: { days: [] } };
const complete =
  'event: complete\ndata: ' +
  JSON.stringify({
    status: 200,
    message: '여행 코스 생성 성공',
    data: { courseId },
  }) +
  '\n\n';

const server = setupServer(
  http.get(api, () =>
    HttpResponse.json({
      status: 200,
      message: '여행 코스 목록 조회 성공',
      data: { courses: [summary] },
    }),
  ),
  http.get(api + '/' + courseId, () =>
    HttpResponse.json({
      status: 200,
      message: '여행 코스 조회 성공',
      data: { course },
    }),
  ),
);

// Keep Node's native fetch and Web Streams while rendering React into a DOM.
const dom = new JSDOM('', { url: origin });
const client = new QueryClient();
beforeAll(() => {
  dom.window.scrollTo = jest.fn();
  Object.assign(dom.window.HTMLDialogElement.prototype, {
    showModal(this: HTMLDialogElement) {
      this.open = true;
    },
    close(this: HTMLDialogElement) {
      this.open = false;
    },
  });
  Object.assign(globalThis, {
    window: dom.window,
    document: dom.window.document,
    location: dom.window.location,
    history: dom.window.history,
    self: dom.window,
    sessionStorage: dom.window.sessionStorage,
    HTMLImageElement: dom.window.HTMLImageElement,
  });
  server.listen({ onUnhandledRequest: 'error' });
});
afterEach(() => {
  client.clear();
  jest.clearAllMocks();
  history.replaceState(null, '', '/');
  server.resetHandlers();
  window.sessionStorage.clear();
});
afterAll(() => {
  server.close();
  dom.window.close();
});

it('목록과 상세는 같은 계정의 탭 이동과 동시 조회에서 재사용하고 다른 계정과 분리한다', async () => {
  const list = jest.fn();
  const detail = jest.fn();
  server.use(
    http.get(api, () => {
      list();
      return HttpResponse.json({ status: 200, data: { courses: [summary] } });
    }),
    http.get(api + '/' + courseId, () => {
      detail();
      return HttpResponse.json({ status: 200, data: { course } });
    }),
  );
  const useOwner = () => useCourses('owner', jest.fn(), client);
  const first = renderHook(useOwner);
  await waitFor(() => expect(first.result.current.courses).toEqual([summary]));
  await act(async () => {
    await Promise.all([
      first.result.current.openCourse(courseId),
      first.result.current.openCourse(courseId),
    ]);
  });
  first.unmount();
  const next = renderHook(useOwner);
  expect(next.result.current.courses).toEqual([summary]);
  await act(() => next.result.current.openCourse(courseId));
  expect(next.result.current.course).toEqual(course);
  expect(list).toHaveBeenCalledTimes(1);
  expect(detail).toHaveBeenCalledTimes(1);
  const other = renderHook(() => useCourses('other', jest.fn(), client));
  expect(other.result.current.courses).toEqual([]);
  expect(other.result.current.course).toBeNull();
  await waitFor(() => expect(other.result.current.courses).toEqual([summary]));
  expect(list).toHaveBeenCalledTimes(2);
});

it('미리 조회한 상세를 바로 열고 30분 뒤 갱신에서 401을 받으면 코스를 닫는다', async () => {
  const signOut = jest.fn();
  const { result } = renderHook(() => useCourses('owner', signOut, client));
  await act(() => result.current.prefetchCourse(courseId));
  expect(result.current.course).toBeNull();
  server.use(
    http.get(api + '/' + courseId, () =>
      HttpResponse.json(
        { status: 401, message: '인증이 필요합니다.', data: null },
        { status: 401 },
      ),
    ),
  );
  await act(() => result.current.openCourse(courseId));
  expect(result.current.course).toEqual(course);
  expect(signOut).not.toHaveBeenCalled();
  const clock = jest.spyOn(Date, 'now').mockReturnValue(Date.now() + 1_801_000);
  try {
    await act(() => result.current.openCourse(courseId));
    expect(signOut).toHaveBeenCalledTimes(1);
    expect(result.current.course).toBeNull();
  } finally {
    clock.mockRestore();
  }
});

it('저장한 코스는 터치나 지나가는 마우스에 반응하지 않고 머물렀을 때만 상세를 준비한다', () => {
  jest.useFakeTimers();
  try {
    const prefetch = jest.fn();
    const ui = render(
      <SavedCourses
        all
        items={[summary]}
        select={jest.fn()}
        prefetch={prefetch}
        showAll={jest.fn()}
        loading={false}
        message={null}
        retry={jest.fn()}
        create={jest.fn()}
      />,
    );
    const card = ui.getByRole('button', { name: /제주 바다 여행/ });
    function hover(pointerType: string) {
      const event = new dom.window.MouseEvent('pointerover', { bubbles: true });
      fireEvent(card, Object.assign(event, { pointerType }));
    }
    hover('touch');
    jest.advanceTimersByTime(200);
    hover('mouse');
    fireEvent.pointerLeave(card);
    jest.advanceTimersByTime(200);
    expect(prefetch).not.toHaveBeenCalled();
    hover('mouse');
    jest.advanceTimersByTime(200);
    expect(prefetch.mock.calls).toEqual([[courseId]]);
    hover('mouse');
    ui.unmount();
    jest.advanceTimersByTime(200);
    expect(prefetch).toHaveBeenCalledTimes(1);
  } finally {
    jest.useRealTimers();
  }
});

it('상세로 바로 진입하면 목록은 열 때 요청하고, 오래된 목록은 재조회 중에도 유지한다', async () => {
  const list = jest.fn();
  server.use(
    http.get(api, () => {
      list();
      const title = list.mock.calls.length > 1 ? '새 제목' : summary.title;
      return HttpResponse.json({
        status: 200,
        data: { courses: [{ ...summary, title }] },
      });
    }),
  );
  const { result, rerender } = renderHook(
    (view: 'home' | 'library' | null) =>
      useCourses('owner', jest.fn(), client, view),
    { initialProps: null as 'home' | 'library' | null },
  );
  await act(() => result.current.openCourse(courseId));
  expect(list).not.toHaveBeenCalled();
  rerender('home');
  await waitFor(() => expect(result.current.courses).toEqual([summary]));
  const now = Date.now();
  const clock = jest.spyOn(Date, 'now').mockReturnValue(now + 301_000);
  try {
    rerender('library');
    expect(result.current.courses).toEqual([summary]);
    await waitFor(() =>
      expect(result.current.courses[0].title).toBe('새 제목'),
    );
    await act(() => result.current.refreshList());
    expect(list).toHaveBeenCalledTimes(3);
  } finally {
    clock.mockRestore();
  }
});

it('로그인 확인 도중 연 여행 날짜 창은 회원 정보가 도착한 뒤에도 유지된다', async () => {
  server.use(
    http.get(origin + '/api/session', () =>
      HttpResponse.json({
        user: { userId: 'owner', displayName: null },
        doOnboarding: false,
        providers: ['google'],
      }),
    ),
    http.get(origin + '/api/locations/countries', () =>
      HttpResponse.json({ status: 200, data: { countries: [] } }),
    ),
  );
  const ui = render(<Planner />);
  fireEvent.click(ui.getByRole('button', { name: /여행 날짜/ }));
  const dialog = ui.getByRole('dialog');
  await ui.findByText(summary.title);
  expect(ui.getByRole('dialog')).toBe(dialog);
});

it('로그인한 회원의 목록과 선택한 코스 상세를 조회하고 로그아웃하면 초기화한다', async () => {
  const { result, rerender } = renderHook(
    ({ user }: { user: string | null }) => useCourses(user, jest.fn(), client),
    { initialProps: { user: 'owner' } as { user: string | null } },
  );
  await waitFor(() => expect(result.current.courses).toEqual([summary]));
  await act(() => result.current.openCourse(courseId));
  await waitFor(() => expect(result.current.course).toEqual(course));
  expect(tracked).not.toHaveBeenCalled();
  rerender({ user: null });
  expect(result.current.course).toBeNull();
  expect(result.current.courses).toEqual([]);
});

function stream(text: string) {
  return new HttpResponse(text, {
    headers: { 'Content-Type': 'text/event-stream' },
  });
}

function alreadyRunning() {
  return HttpResponse.json(
    {
      status: 409,
      message: '이미 생성 중',
      data: {
        code: 'JOB_ALREADY_RUNNING',
        jobType: 'COURSE_GENERATION',
        jobStatus: 'RUNNING',
        jobId,
        step: 'GENERATING_ROUTE',
        message: '동선 정리 중',
      },
    },
    { status: 409 },
  );
}

function mockPlannerSession() {
  server.use(
    http.get(origin + '/api/session', () =>
      HttpResponse.json({
        user: { userId: 'owner', displayName: null },
        doOnboarding: false,
        providers: ['google'],
      }),
    ),
    http.get(origin + '/api/locations/countries', () =>
      HttpResponse.json({ status: 200, data: { countries: [] } }),
    ),
  );
}

const second = {
  ...summary,
  courseId: 'fc7a0f60-1fd9-4035-bc8e-52136c5df12c',
  title: '두 번째 여행',
};

function delayedDelete() {
  let finish!: (status: number) => void;
  const response = new Promise<number>((resolve) => {
    finish = resolve;
  });
  const sent = jest.fn();
  server.use(
    http.delete(api + '/' + courseId, async ({ request }) => {
      sent(request.headers.get('X-Expected-User-Id'));
      const status = await response;
      return HttpResponse.json(
        {
          status,
          message: status === 200 ? '여행 코스 삭제 성공' : '코스 삭제 실패',
          data: null,
        },
        { status },
      );
    }),
  );
  return { finish, sent };
}

it('코스 삭제를 취소하면 요청하지 않고 확정하면 응답 전부터 홈과 내 코스에서 숨긴다', async () => {
  mockPlannerSession();
  const deletion = delayedDelete();
  const ui = render(<Planner library />, { wrapper: SessionProvider });
  const remove = await ui.findByRole('button', { name: '제주 바다 여행 삭제' });
  fireEvent.click(remove);
  const dialog = ui.getByRole('dialog', { name: '이 코스를 삭제할까요?' });
  expect(dialog.textContent).toContain(summary.title);
  expect(dialog.textContent).toContain('공유 링크');
  expect(dialog.textContent).toContain('내 목록에서만');
  fireEvent.click(ui.getByRole('button', { name: '취소' }));
  expect(deletion.sent).not.toHaveBeenCalled();
  expect(mockRouter.push).not.toHaveBeenCalled();
  fireEvent.click(remove);
  fireEvent.click(ui.getByRole('button', { name: '삭제하기' }));
  expect(ui.queryByRole('dialog')).toBeNull();
  await ui.findByText('아직 만든 코스가 없어요');
  expect(deletion.sent.mock.calls).toEqual([['owner']]);
  ui.rerender(<Planner key='home' />);
  expect(ui.queryByText(summary.title)).toBeNull();
  ui.rerender(<Planner key='library' library />);
  expect(ui.getByText('아직 만든 코스가 없어요')).toBeTruthy();
  deletion.finish(403);
  await ui.findByText(summary.title);
  expect(ui.getByRole('alert').textContent).toContain('삭제할 권한');
  expect(ui.getByRole('button', { name: '내 계정' })).toBeTruthy();
});

it('코스 삭제 대기 중 재조회와 다른 코스 삭제가 겹쳐도 실패한 카드만 최신 내용으로 복구한다', async () => {
  const deletion = delayedDelete();
  let title = summary.title;
  server.use(
    http.get(api, () =>
      HttpResponse.json({
        status: 200,
        data: { courses: [{ ...summary, title }, second] },
      }),
    ),
    http.delete(api + '/' + second.courseId, () =>
      HttpResponse.json({
        status: 200,
        message: '여행 코스 삭제 성공',
        data: null,
      }),
    ),
  );
  const { result } = renderHook(() => useCourses('owner', jest.fn(), client));
  await waitFor(() =>
    expect(result.current.courses).toEqual([summary, second]),
  );
  await act(() => {
    result.current.removeCourse(courseId);
    result.current.removeCourse(courseId);
  });
  await waitFor(() => expect(result.current.courses).toEqual([second]));
  title = '새로 받은 여행 제목';
  await act(() => result.current.refreshList());
  expect(result.current.courses).toEqual([second]);
  const other = renderHook(() => useCourses('other', jest.fn(), client));
  await waitFor(() => expect(other.result.current.courses).toHaveLength(2));
  await act(() => result.current.removeCourse(second.courseId));
  await waitFor(() => expect(client.isMutating()).toBe(1));
  expect(result.current.courses).toEqual([]);
  deletion.finish(500);
  await waitFor(() =>
    expect(result.current.courses).toEqual([{ ...summary, title }]),
  );
  expect(deletion.sent).toHaveBeenCalledTimes(1);
  expect(other.result.current.courses).toHaveLength(2);
});

it('코스 삭제 성공 후 늦은 목록 응답과 미리 읽은 상세가 삭제한 코스를 되살리지 않는다', async () => {
  const deletion = delayedDelete();
  const { result } = renderHook(() => useCourses('owner', jest.fn(), client));
  await waitFor(() => expect(result.current.courses).toHaveLength(1));
  await act(() => result.current.prefetchCourse(courseId));
  let release!: () => void;
  const blocked = new Promise<void>((resolve) => {
    release = resolve;
  });
  server.use(
    http.get(
      api,
      async () => {
        await blocked;
        return HttpResponse.json({ status: 200, data: { courses: [summary] } });
      },
      { once: true },
    ),
    http.get(api + '/' + courseId, () =>
      HttpResponse.json(
        { status: 404, message: '코스 없음', data: null },
        { status: 404 },
      ),
    ),
  );
  let refresh!: Promise<void>;
  await act(() => {
    refresh = result.current.refreshList();
    result.current.removeCourse(courseId);
  });
  await waitFor(() => expect(deletion.sent).toHaveBeenCalledTimes(1));
  deletion.finish(200);
  await waitFor(() => expect(client.isMutating()).toBe(0));
  release();
  await act(() => refresh);
  await waitFor(() => expect(result.current.courses).toEqual([]));
  await act(() => result.current.openCourse(courseId));
  expect(result.current.course).toBeNull();
  expect(result.current.error).toBe('코스 없음');
});

it('코스 삭제가 401로 거절되면 화면 이동 뒤에도 세션 만료를 알린다', async () => {
  const deletion = delayedDelete();
  const expire = jest.fn();
  const view = renderHook(() => useCourses('owner', expire, client));
  await waitFor(() => expect(view.result.current.courses).toHaveLength(1));
  await act(() => view.result.current.removeCourse(courseId));
  await waitFor(() => expect(deletion.sent).toHaveBeenCalledTimes(1));
  view.unmount();
  deletion.finish(401);
  await waitFor(() => expect(expire).toHaveBeenCalledTimes(1));
});

it('코스 삭제 확인 후 계정이 달라졌다면 이전 목록을 비우고 세션을 다시 확인한다', async () => {
  mockPlannerSession();
  const deletion = delayedDelete();
  const ui = render(<Planner library />, { wrapper: SessionProvider });
  fireEvent.click(
    await ui.findByRole('button', { name: '제주 바다 여행 삭제' }),
  );
  fireEvent.click(ui.getByRole('button', { name: '삭제하기' }));
  await waitFor(() => expect(deletion.sent).toHaveBeenCalledTimes(1));
  server.use(
    http.get(origin + '/api/session', () =>
      HttpResponse.json({
        user: { userId: 'other', displayName: '다른 계정' },
        doOnboarding: false,
        providers: ['google'],
      }),
    ),
    http.get(api, () =>
      HttpResponse.json({ status: 200, data: { courses: [second] } }),
    ),
  );
  deletion.finish(409);
  await ui.findByText(second.title);
  expect(ui.queryByText(summary.title)).toBeNull();
  expect(ui.getByRole('alert').textContent).toContain('계정이 변경');
  expect(deletion.sent).toHaveBeenCalledTimes(1);
});

it('코스 삭제 중 방문 기록에서 상세로 돌아와도 캐시를 보여주지 않고 실패한 경우 다시 연다', async () => {
  mockPlannerSession();
  const deletion = delayedDelete();
  const ui = render(<Planner courseId={courseId} />, {
    wrapper: SessionProvider,
  });
  await ui.findByRole('heading', { name: course.title });
  ui.rerender(<Planner key='library' library />);
  fireEvent.click(
    await ui.findByRole('button', { name: '제주 바다 여행 삭제' }),
  );
  fireEvent.click(ui.getByRole('button', { name: '삭제하기' }));
  await ui.findByText('아직 만든 코스가 없어요');
  ui.rerender(<Planner key='detail' courseId={courseId} />);
  expect(ui.queryByRole('heading', { name: course.title })).toBeNull();
  deletion.finish(500);
  await ui.findByRole('heading', { name: course.title });
});

it('로그인 후 보관함 주소로 복귀하고 진행 중이던 코스가 완성되면 상세로 이동한다', async () => {
  mockPlannerSession();
  server.use(
    http.get(api + '/generation/' + jobId + '/events', () => stream(complete)),
  );
  saveForLogin(initialDraft, true);
  sessionStorage.setItem('yeolo.course.job.owner', jobId);
  const ui = render(<Planner />, { wrapper: SessionProvider });
  expect(mockRouter.replace.mock.calls).toEqual([['/my-courses']]);
  ui.rerender(<Planner key='library' library />);
  await waitFor(() =>
    expect(mockRouter.push.mock.calls).toEqual([['/courses/' + courseId]]),
  );
  ui.rerender(<Planner key='detail' courseId={courseId} />);
  await ui.findByRole('heading', { name: course.title });
  expect(mockRouter.push).toHaveBeenCalledTimes(1);
});

it('홈 → 내 코스 → 상세를 열고 돌아오면 여행 조건이 유지된다', async () => {
  mockPlannerSession();
  const ui = render(<Planner />, { wrapper: SessionProvider });
  fireEvent.click(ui.getByRole('button', { name: '도쿄' }));
  fireEvent.click(await ui.findByRole('button', { name: '전체 보기' }));
  expect(mockRouter.push).toHaveBeenCalledWith('/my-courses');
  ui.rerender(<Planner key='library' library />);
  await ui.findByRole('heading', { name: '내 코스' });
  fireEvent.click(await ui.findByText(summary.title));
  expect(mockRouter.push).toHaveBeenLastCalledWith('/courses/' + courseId);
  ui.rerender(<Planner key='detail' courseId={courseId} />);
  await ui.findByRole('heading', { name: course.title });
  fireEvent.click(ui.getByRole('button', { name: '뒤로 가기' }));
  expect(mockRouter.back).toHaveBeenCalledTimes(1);
  ui.rerender(<Planner key='home' />);
  expect(ui.getByRole('button', { name: /여행지.*일본.*도쿄/ })).toBeTruthy();
});

it('내 코스에서 생성 화면을 떠나면 홈에서 자동 재연결하지 않고 이어서 보기를 제공한다', async () => {
  mockPlannerSession();
  const resume = jest.fn();
  sessionStorage.setItem('yeolo.course.job.owner', jobId);
  server.use(
    http.get(api + '/generation/' + jobId + '/events', async ({ request }) => {
      resume();
      await new Promise<void>((resolve) =>
        request.signal.addEventListener('abort', () => resolve()),
      );
      return HttpResponse.error();
    }),
  );
  const ui = render(<Planner library />, { wrapper: SessionProvider });
  await waitFor(() => expect(resume).toHaveBeenCalledTimes(1));
  fireEvent.click(ui.getByRole('button', { name: '홈으로 돌아가기' }));
  expect(mockRouter.push).toHaveBeenCalledWith('/');
  ui.rerender(<Planner key='home' />);
  await ui.findByRole('button', { name: '이어서 보기' });
  expect(resume).toHaveBeenCalledTimes(1);
});

it('개인 상세로 직접 들어오면 해당 코스만 조회하고 뒤로 가기는 내 코스로 연결된다', async () => {
  mockPlannerSession();
  sessionStorage.setItem('yeolo.course.job.owner', jobId);
  const resume = jest.fn();
  server.use(
    http.get(api + '/generation/' + jobId + '/events', () => {
      resume();
      return stream(complete);
    }),
  );
  const list = jest.fn();
  server.use(
    http.get(api, () => {
      list();
      return HttpResponse.json({ status: 200, data: { courses: [] } });
    }),
  );
  const ui = render(<Planner courseId={courseId} />);
  await ui.findByRole('heading', { name: course.title });
  expect(list).not.toHaveBeenCalled();
  expect(resume).not.toHaveBeenCalled();
  expect(mockRouter.push).not.toHaveBeenCalled();
  fireEvent.click(ui.getByRole('button', { name: '뒤로 가기' }));
  expect(mockRouter.replace).toHaveBeenCalledWith('/my-courses');
});

it('조회 권한이 없는 코스에서 내 코스로 이동할 때 실패한 상세를 다시 요청하지 않는다', async () => {
  mockPlannerSession();
  const detail = jest.fn();
  server.use(
    http.get(api + '/' + courseId, () => {
      detail();
      return HttpResponse.json(
        { status: 403, message: '접근 권한이 없습니다.', data: null },
        { status: 403 },
      );
    }),
  );
  const ui = render(<Planner courseId={courseId} />);
  await ui.findByRole('alert');
  await act(async () => {
    fireEvent.click(ui.getByRole('button', { name: '내 코스' }));
  });
  expect(mockRouter.push).toHaveBeenCalledWith('/my-courses');
  expect(detail).toHaveBeenCalledTimes(1);
});

it('같은 제출은 한 번만 요청하고 완료된 코스와 목록을 다시 불러온다', async () => {
  const calls = jest.fn();
  const posts = jest.fn();
  server.use(
    http.get(api, () => {
      calls();
      return HttpResponse.json({
        status: 200,
        message: '목록',
        data: { courses: posts.mock.calls.length ? [summary] : [] },
      });
    }),
    http.post(api, async ({ request }) => {
      posts(await request.json(), request.headers.get('Idempotency-Key'));
      return stream(complete);
    }),
  );
  const { result } = renderHook(() => useCourses('owner', jest.fn(), client));
  await waitFor(() => expect(result.current.loadingList).toBe(false));
  act(() => {
    result.current.createCourse(input);
    result.current.createCourse(input);
  });
  expect(result.current.generating).toBe(true);
  expect(result.current.conditionsIgnored).toBe(false);
  await waitFor(() => expect(result.current.course).toEqual(course));
  await waitFor(() => expect(result.current.courses).toEqual([summary]));
  expect(posts.mock.calls).toEqual([
    [input, expect.stringMatching(/^[\da-f-]{36}$/i)],
  ]);
  expect(calls).toHaveBeenCalledTimes(2);
  expect(tracked.mock.calls).toEqual(generationFunnel);
  expect(window.sessionStorage.length).toBe(0);
});

it('409 실행 중인 작업은 응답의 ID를 저장한 후 GET으로 재연결한다', async () => {
  const reconnect = jest.fn();
  let send!: ReadableStreamDefaultController<Uint8Array>;
  server.use(
    http.post(api, alreadyRunning),
    http.get(api + '/generation/:jobId/events', ({ params }) => {
      reconnect(params.jobId, Object.values(window.sessionStorage));
      return new HttpResponse(
        new ReadableStream<Uint8Array>({
          start(controller) {
            send = controller;
          },
        }),
        { headers: { 'Content-Type': 'text/event-stream' } },
      );
    }),
  );
  const { result } = renderHook(() => useCourses('owner', jest.fn(), client));
  act(() => result.current.createCourse(input));
  await waitFor(() => expect(result.current.progress).toBe('동선 정리 중'));
  expect(result.current.conditionsIgnored).toBe(true);
  send.enqueue(
    new TextEncoder().encode(
      'event: progress\ndata: {"step":"CHECKING_BUDGET","message":"예산 확인 중"}\n\n',
    ),
  );
  await waitFor(() => expect(result.current.progress).toBe('예산 확인 중'));
  expect(result.current.conditionsIgnored).toBe(true);
  send.enqueue(new TextEncoder().encode(complete));
  send.close();
  await waitFor(() => expect(result.current.course).toEqual(course));
  expect(result.current.conditionsIgnored).toBe(false);
  expect(reconnect.mock.calls).toEqual([[jobId, [jobId]]]);
  expect(tracked.mock.calls).toEqual([
    ['course_generation_start'],
    ['course_generation_resumed'],
    ['course_result_opened', { entry_source: 'generation_screen' }],
  ]);
  expect(window.sessionStorage.length).toBe(0);
});

it('다른 기기에서 시작한 코스는 새로고침 후에도 생성 성과로 중복 집계하지 않는다', async () => {
  server.use(
    http.post(api, alreadyRunning),
    http.get(
      api + '/generation/' + jobId + '/events',
      () => HttpResponse.error(),
      { once: true },
    ),
    http.get(api + '/generation/' + jobId + '/events', () => stream(complete)),
  );
  const first = renderHook(() => useCourses('owner', jest.fn(), client));
  act(() => first.result.current.createCourse(input));
  await waitFor(() => expect(first.result.current.canResume).toBe(true));
  first.unmount();
  const { result } = renderHook(() => useCourses('owner', jest.fn(), client));
  await waitFor(() => expect(result.current.course).toEqual(course));
  expect(tracked.mock.calls).toEqual([
    ['course_generation_start'],
    ['course_generation_resumed'],
    ['course_result_opened', { entry_source: 'generation_screen' }],
  ]);
  expect(window.sessionStorage.length).toBe(0);
});

it('중단된 스트림은 저장한 키로 복구하고 새로고침할 때 로그인 계정의 작업만 재구독한다', async () => {
  const reconnect = jest.fn();
  const start = jest.fn();
  server.use(
    http.post(api, ({ request }) => {
      start(request.headers.get('Idempotency-Key'));
      return stream(
        'event: progress\ndata: {"step":"GENERATING_ROUTE","message":"동선 정리"}\n\n',
      );
    }),
    http.get(api + '/generation/:jobId/events', ({ params }) => {
      reconnect(params.jobId);
      if (reconnect.mock.calls.length === 1) return HttpResponse.error();
      return stream(complete);
    }),
  );
  const first = renderHook(() => useCourses('owner', jest.fn(), client));
  act(() => first.result.current.createCourse(input));
  await waitFor(() => expect(first.result.current.canResume).toBe(true));
  expect(tracked.mock.calls).toEqual([['course_generation_start']]);
  expect(first.result.current.generating).toBe(false);
  first.unmount();
  const { result, rerender } = renderHook(
    (user: string) => useCourses(user, jest.fn(), client),
    { initialProps: 'other' },
  );
  await waitFor(() => expect(result.current.loadingList).toBe(false));
  expect(reconnect).toHaveBeenCalledTimes(1);
  rerender('owner');
  await waitFor(() => expect(result.current.course).toEqual(course));
  expect(start).toHaveBeenCalledTimes(1);
  expect(reconnect.mock.calls).toEqual([
    start.mock.calls[0],
    start.mock.calls[0],
  ]);
  expect(tracked.mock.calls).toEqual(generationFunnel);
  expect(window.sessionStorage.length).toBe(0);
});

it('로그아웃하면 내 코스의 재연결 키만 지우고 다른 계정의 작업은 보존한다', async () => {
  server.use(
    http.get(api + '/generation/:jobId/events', () => HttpResponse.error()),
  );
  window.sessionStorage.setItem('yeolo.course.job.owner', jobId);
  window.sessionStorage.setItem('yeolo.course.job.other', courseId);
  const { result, rerender } = renderHook(
    ({ user }: { user: string | null }) => useCourses(user, jest.fn(), client),
    { initialProps: { user: 'owner' } as { user: string | null } },
  );
  await waitFor(() => expect(result.current.canResume).toBe(true));
  rerender({ user: null });
  expect(result.current.canResume).toBe(false);
  expect(window.sessionStorage.getItem('yeolo.course.job.owner')).toBeNull();
  expect(window.sessionStorage.getItem('yeolo.course.job.other')).toBe(
    courseId,
  );
});

it('동일 키에 대한 요청 불일치나 최종 실패 이벤트는 새 요청을 시작하지 않고 오류를 표시한다', async () => {
  const post = jest.fn();
  server.use(
    http.post(api, () => {
      post();
      if (post.mock.calls.length === 1)
        return HttpResponse.json(
          { status: 409, message: '작업 키 오류', data: null },
          { status: 409 },
        );
      return stream(
        'event: error\ndata: {"status":500,"message":"코스 생성 실패","data":null}\n\n',
      );
    }),
  );
  const { result } = renderHook(() => useCourses('owner', jest.fn(), client));
  act(() => result.current.createCourse(input));
  await waitFor(() => expect(result.current.error).toBe('작업 키 오류'));
  expect(result.current.canResume).toBe(false);
  expect(window.sessionStorage.length).toBe(0);
  act(() => result.current.createCourse(input));
  await waitFor(() => expect(result.current.error).toBe('코스 생성 실패'));
  expect(result.current.canResume).toBe(false);
  expect(window.sessionStorage.length).toBe(0);
  expect(post).toHaveBeenCalledTimes(2);
  expect(tracked.mock.calls).toEqual([
    ['course_generation_start'],
    ['course_generation_failed', { failure_reason: 'request_error' }],
    ['course_generation_start'],
    ['course_generation_failed', { failure_reason: 'server_error' }],
  ]);
});

it('401 응답은 웹 로그인 만료를 알린다', async () => {
  server.use(
    http.get(api, () =>
      HttpResponse.json(
        { status: 401, message: '인증이 필요합니다.', data: null },
        { status: 401 },
      ),
    ),
  );
  const signOut = jest.fn();
  const { result } = renderHook(() => useCourses('owner', signOut, client));
  await waitFor(() => expect(signOut).toHaveBeenCalledTimes(1));
  expect(result.current.loadingList).toBe(false);
  expect(result.current.courses).toEqual([]);
});

it('작업 만료 404와 코스 생성의 성향 미등록 404를 구분한다', async () => {
  const post = jest.fn();
  server.use(
    http.post(api, () => {
      post();
      if (post.mock.calls.length === 1) return stream('');
      return stream(
        'event: error\ndata: {"status":404,"message":"MBTI 또는 성향 정보가 없습니다.","data":null}\n\n',
      );
    }),
    http.get(api + '/generation/:jobId/events', () =>
      HttpResponse.json(
        {
          status: 404,
          message: '재연결할 작업을 찾을 수 없습니다.',
          data: null,
        },
        { status: 404 },
      ),
    ),
  );
  const { result } = renderHook(() => useCourses('owner', jest.fn(), client));
  act(() => result.current.createCourse(input));
  await waitFor(() => expect(result.current.errorCode).toBe(404));
  expect(result.current.needsPreference).toBe(false);
  expect(window.sessionStorage.length).toBe(0);
  act(() => result.current.createCourse(input));
  await waitFor(() => expect(result.current.needsPreference).toBe(true));
  expect(result.current.errorCode).toBe(404);
  expect(tracked.mock.calls).toEqual([
    ['course_generation_start'],
    ['course_generation_failed', { failure_reason: 'job_expired' }],
    ['course_generation_start'],
    ['course_generation_failed', { failure_reason: 'taste_required' }],
  ]);
  expect(window.sessionStorage.length).toBe(0);
});

it('진행 메시지를 반영하고 화면을 닫으면 생성 요청을 반복하지 않고 다시 볼 수 있다', async () => {
  let send!: ReadableStreamDefaultController<Uint8Array>;
  const post = jest.fn();
  server.use(
    http.post(api, () => {
      post();
      return new HttpResponse(
        new ReadableStream({
          start(controller) {
            send = controller;
            controller.enqueue(
              new TextEncoder().encode(
                'event: progress\ndata: {"step":"GENERATING_ROUTE","message":"동선 정리 중"}\n\n',
              ),
            );
          },
        }),
        { headers: { 'Content-Type': 'text/event-stream' } },
      );
    }),
    http.get(api + '/generation/:jobId/events', () => stream(complete)),
  );
  const { result } = renderHook(() => useCourses('owner', jest.fn(), client));
  act(() => result.current.createCourse(input));
  await waitFor(() => expect(result.current.progress).toBe('동선 정리 중'));
  act(() => result.current.clearCourse());
  expect(tracked.mock.calls).toEqual([['course_generation_start']]);
  expect(result.current.generating).toBe(false);
  expect(result.current.canResume).toBe(true);
  send.close();
  act(() => result.current.resumeCourse());
  await waitFor(() => expect(result.current.course).toEqual(course));
  expect(post).toHaveBeenCalledTimes(1);
  expect(result.current.canResume).toBe(false);
  expect(tracked.mock.calls).toEqual(generationFunnel);
});

it('생성한 코스의 상세 조회만 실패한 뒤 그 ID로 재시도한다', async () => {
  const post = jest.fn();
  server.use(
    http.post(api, () => {
      post();
      return stream(complete);
    }),
    http.get(
      api + '/' + courseId,
      () =>
        HttpResponse.json(
          {
            status: 404,
            message: '여행 코스를 찾을 수 없습니다.',
            data: null,
          },
          { status: 404 },
        ),
      { once: true },
    ),
  );
  const { result } = renderHook(() => useCourses('owner', jest.fn(), client));
  act(() => result.current.createCourse(input));
  await waitFor(() => expect(result.current.failedCourseId).toBe(courseId));
  expect(result.current.needsPreference).toBe(false);
  expect(result.current.canResume).toBe(false);
  expect(result.current.error).toBe('여행 코스를 찾을 수 없습니다.');
  expect(tracked.mock.calls).toEqual(generationFunnel.slice(0, 2));
  await act(() => result.current.openCourse(courseId));
  expect(result.current.course).toEqual(course);
  expect(result.current.failedCourseId).toBeNull();
  expect(post).toHaveBeenCalledTimes(1);
  await act(() => result.current.openCourse(courseId));
  expect(tracked.mock.calls).toEqual(generationFunnel);
});

it('로그아웃 후 뒤늦게 도착한 상세 응답이 화면을 다시 열지 않는다', async () => {
  const { result, rerender } = renderHook(
    (user: string | null) => useCourses(user, jest.fn(), client),
    { initialProps: 'owner' as string | null },
  );
  await waitFor(() => expect(result.current.courses).toEqual([summary]));
  let request!: Promise<void>;
  act(() => {
    request = result.current.openCourse(courseId);
  });
  rerender(null);
  await act(() => request);
  expect(result.current.course).toBeNull();
  expect(result.current.courses).toEqual([]);
  expect(result.current.error).toBeNull();
});
