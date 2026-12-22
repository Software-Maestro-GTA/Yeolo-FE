/**
 * @file Planner.tsx
 * @description 웹 홈에서 여행 조건, 계정, 코스 생성과 보관함, 추천 코스 탐색을 연결합니다.
 */
'use client';
import { useState, useEffect, useCallback } from 'react';
import { useRouter } from 'next/navigation';
import Image from 'next/image';
import { Header } from '@/components/Header';
import { BookingShortcuts } from '@/components/Booking/BookingShortcuts';
import { CourseResult } from '@/components/CourseResult';
import { useCourses } from './useCourses';
import { TravelArt } from './TravelArt';
import { TripFields } from './TripFields';
import { Suggestions, SavedCourses } from './Collection';
import { examples, legacyExample } from './examples';
import { Account, Preference, useSession } from './Account';
import { Icon } from './controls';
import { initialDraft, requestFor, takeDraft, saveForLogin } from './trip';
import './planner.css';

// History API writes do not fire hashchange for the page-view listener.
function updatePlannerHistory(route: string, action: 'push' | 'replace') {
  const previous = location.hash;
  const href = route ? '#' + route : '/';
  if (action === 'replace') history.replaceState(null, '', href);
  else history.pushState({ plannerEntry: true }, '', href);
  if (location.hash !== previous)
    window.dispatchEvent(new window.Event('hashchange'));
}

// 이전 해시로 열었던 북마크도 같은 일정의 대표 주소로 이동합니다.
function LegacyExample({ path }: { path: string }) {
  const router = useRouter();
  useEffect(() => {
    router.replace(path);
  }, [router, path]);
  return (
    <p className='plan-empty' role='status'>
      추천 코스를 열고 있어요…
    </p>
  );
}

function Generating({
  progress,
  conditionsIgnored,
  onBack,
}: {
  progress: string;
  conditionsIgnored: boolean;
  onBack: () => void;
}) {
  return (
    <section className='plan-empty plan-generating'>
      {conditionsIgnored && (
        <aside className='plan-resume-notice' role='note'>
          <Icon name='refresh' />
          <div>
            <strong>진행 중인 코스를 이어서 보여드려요.</strong>
            <p>새로 입력한 조건은 적용되지 않아요.</p>
          </div>
        </aside>
      )}
      <div className='plan-generation-status'>
        <h1>여행 코스를 만들고 있어요</h1>
        <p className='text-muted' role='status'>
          {progress}
        </p>
        <div
          className='plan-progress'
          role='progressbar'
          aria-label='코스 생성 중'
        />
      </div>
      <video
        muted
        playsInline
        autoPlay
        loop
        aria-hidden='true'
        poster='/planner/course-generation-poster.png'
        width={288}
        height={252}>
        <source
          src='/planner/course-generation.mp4'
          type='video/mp4'
          media='(prefers-reduced-motion: no-preference)'
        />
      </video>
      <button type='button' className='underline' onClick={onBack}>
        홈으로 돌아가기
      </button>
    </section>
  );
}

/** @returns 로그인 없이 조건을 탐색하고 인증 후 생성한 일정을 다시 열 수 있는 웹 플래너 */
export function Planner() {
  const [draft, setDraft] = useState(initialDraft);
  const [dialog, setDialog] = useState<'account' | 'preference' | null>(null);
  const [route, setRoute] = useState<string | null>(null);
  const [fromLibrary, setFromLibrary] = useState(false);
  const [formVersion, setFormVersion] = useState(0);
  const resetForm = useCallback(() => {
    setDraft(initialDraft);
    setFormVersion((version) => version + 1);
  }, []);
  const promptLogin = useCallback(() => {
    resetForm();
    setDialog('account');
  }, [resetForm]);
  const auth = useSession(promptLogin);
  const { expire, setMessage } = auth;
  const user = auth.session?.user;
  const library = route === 'my-courses';
  const requested = route?.startsWith('course/') ? route.slice(7) : '';
  const sample = legacyExample('#' + route);
  const courses = useCourses(
    user?.userId ?? null,
    expire,
    auth.queryClient,
    route === null || sample || requested ? null : library ? 'library' : 'home',
  );
  const { clearCourse, openCourse, course } = courses;
  function navigate(next: string) {
    if (next !== route) updatePlannerHistory(next, 'push');
    setRoute(next);
    window.scrollTo({ top: 0, behavior: 'instant' });
  }
  function keepDraft() {
    saveForLogin(draft, false);
  }
  function home() {
    clearCourse();
    setDialog(null);
    navigate('');
  }
  function openAccount() {
    setMessage('');
    setDialog('account');
  }
  function myCourses() {
    clearCourse();
    if (auth.session && !user) openAccount();
    navigate('my-courses');
  }
  function backFromCourse() {
    if (history.state?.plannerEntry) history.back();
    else myCourses();
  }
  useEffect(() => {
    const restored = takeDraft();
    const params = new URLSearchParams(location.search);
    const example = examples.find(
      (item) => item.courseId === params.get('destination'),
    );
    if (example) {
      setDraft({
        ...(restored?.draft ?? initialDraft),
        destination: {
          country: example.destinationCountry,
          city: example.destinationCity,
        },
      });
      params.delete('destination');
      const query = params.toString();
      history.replaceState(
        history.state,
        '',
        '/' + (query ? '?' + query : '') + location.hash,
      );
    } else if (restored) setDraft(restored.draft);
    const login = params.get('login');
    if (login === 'success' || login === 'error' || login === 'cancelled')
      updatePlannerHistory('', 'replace');
    if (login === 'error') {
      setMessage('로그인을 완료하지 못했어요. 다시 시도해 주세요.');
      setDialog('account');
    }
    if (restored?.library) updatePlannerHistory('my-courses', 'replace');
    setRoute(location.hash.slice(1));
    function sync() {
      if (location.hash === '#main-content') return;
      clearCourse();
      setDialog(null);
      setRoute(location.hash.slice(1));
    }
    window.addEventListener('popstate', sync);
    return () => window.removeEventListener('popstate', sync);
  }, [clearCourse, setMessage]);
  useEffect(() => {
    if (
      requested &&
      user &&
      !course &&
      !courses.loadingDetail &&
      !courses.generating &&
      !courses.error
    )
      void openCourse(requested);
  }, [
    requested,
    user,
    course,
    courses.loadingDetail,
    courses.generating,
    courses.error,
    openCourse,
  ]);
  useEffect(() => {
    if (course && requested !== course.courseId) {
      const next = 'course/' + course.courseId;
      updatePlannerHistory(next, 'push');
      setRoute(next);
    }
  }, [course, requested]);
  function submit(registered = false) {
    const payload = requestFor(draft);
    if (!payload) return;
    if (!user) {
      openAccount();
      return;
    }
    if (
      !registered &&
      (auth.session?.doOnboarding || courses.needsPreference)
    ) {
      setDialog('preference');
      return;
    }
    setDialog(null);
    setFromLibrary(false);
    window.scrollTo({ top: 0, behavior: 'instant' });
    courses.createCourse(payload);
  }
  const showSaved = (all: boolean) => (
    <SavedCourses
      all={all}
      items={courses.courses}
      prefetch={courses.prefetchCourse}
      select={(id) => {
        setFromLibrary(all);
        void openCourse(id);
        navigate('course/' + id);
      }}
      showAll={myCourses}
      loading={courses.loadingList || (!auth.session && !auth.failed)}
      message={courses.listError}
      retry={courses.refreshList}
      create={home}
    />
  );
  const close = () => setDialog(null);
  const alert =
    courses.error || courses.canResume ? (
      <div className='plan-status' role='alert'>
        <p>{courses.error || '만들고 있는 코스가 있어요.'}</p>
        {courses.needsPreference ? (
          <button type='button' onClick={() => setDialog('preference')}>
            MBTI 등록하기
          </button>
        ) : courses.failedCourseId ? (
          <button
            type='button'
            onClick={() => void openCourse(courses.failedCourseId!)}>
            다시 불러오기
          </button>
        ) : courses.canResume ? (
          <button type='button' onClick={courses.resumeCourse}>
            이어서 보기
          </button>
        ) : null}
        {requested && (
          <button type='button' onClick={myCourses}>
            내 코스
          </button>
        )}
      </div>
    ) : null;
  return (
    <>
      <Header
        active={library || (requested && fromLibrary) ? 'library' : 'home'}
        signedIn={user ? true : auth.session ? false : undefined}
        sessionFailed={auth.failed}
        onAccount={openAccount}
        onHome={home}
        onLibrary={myCourses}
        onExplore={keepDraft}
      />
      <main id='main-content' tabIndex={-1} className='planner'>
        {auth.message && !dialog && (
          <div className='plan-status' role='alert'>
            {auth.message}
            <button type='button' onClick={() => setMessage('')}>
              닫기
            </button>
          </div>
        )}
        {courses.generating ? (
          <Generating
            progress={courses.progress}
            conditionsIgnored={courses.conditionsIgnored}
            onBack={home}
          />
        ) : sample ? (
          <LegacyExample path={sample.path} />
        ) : courses.loadingDetail ||
          (requested && user && !course && !alert) ? (
          <div className='plan-empty' role='status'>
            여행 일정을 불러오고 있어요…
            <span className='plan-progress' aria-hidden='true' />
          </div>
        ) : course && user ? (
          <CourseResult
            course={course}
            onBack={backFromCourse}
            onExpired={expire}
          />
        ) : library && !auth.session && !auth.failed ? (
          showSaved(true)
        ) : requested && !auth.session && !auth.failed ? (
          <div className='plan-empty' role='status'>
            내 코스를 확인하고 있어요…
          </div>
        ) : (library || requested) && !user ? (
          <div className='plan-empty'>
            <Image alt='' src='/planner/map.png' width={136} height={136} />
            <h1>내 코스</h1>
            <p>로그인하고 저장된 여행 코스를 확인하세요.</p>
            <button
              type='button'
              className='plan-primary'
              onClick={openAccount}>
              로그인하고 내 코스 보기
            </button>
          </div>
        ) : requested ? (
          <section className='plan-empty'>
            <h1>여행 코스</h1>
            {alert}
          </section>
        ) : library ? (
          <>
            {alert}
            {showSaved(true)}
          </>
        ) : (
          <>
            <div className='plan-sky'>
              <div className='site-container'>
                <div className='plan-hero'>
                  <div>
                    <h1>어디로 떠나볼까요?</h1>
                    <p>
                      여행지와 일정, 예산을 알려주시면
                      <br className='plan-break' /> 취향에 딱 맞는 코스를 만들어
                      드려요.
                    </p>
                  </div>
                  <TravelArt />
                </div>
                <TripFields
                  key={formVersion}
                  draft={draft}
                  update={setDraft}
                  onCreate={() => submit()}
                />
              </div>
            </div>
            {alert}
            <BookingShortcuts
              variant='home'
              context={{
                keyword: draft.destination?.city,
                country: draft.destination?.country,
                startDate: draft.start,
                endDate: draft.end,
              }}
            />
            {user && showSaved(false)}
            <Suggestions onOpen={keepDraft} />
          </>
        )}
      </main>
      {dialog === 'account' && (
        <Account
          auth={auth}
          onLogin={() => saveForLogin(draft, library || !!requested)}
          onClose={() => {
            setMessage('');
            close();
          }}
          onSignOut={() => {
            resetForm();
            home();
          }}
        />
      )}
      {dialog === 'preference' && (
        <Preference
          onClose={close}
          onExpired={expire}
          onSave={() => {
            auth.registered();
            submit(true);
          }}
        />
      )}
    </>
  );
}
