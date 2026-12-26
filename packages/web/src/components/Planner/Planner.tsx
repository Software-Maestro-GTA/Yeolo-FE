/**
 * @file Planner.tsx
 * @description 웹 홈에서 여행 조건, 계정, 코스 생성과 보관함, 추천 코스 탐색을 연결합니다.
 */
'use client';
import { useState, useEffect, useCallback, useRef } from 'react';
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
import {
  initialDraft,
  isCourseId,
  requestFor,
  takeDraft,
  saveForLogin,
} from './trip';
import './planner.css';

function coursePath(id: string) {
  return '/courses/' + encodeURIComponent(id);
}

// 프래그먼트는 서버가 받을 수 없으므로 기존 북마크는 홈에서만 변환합니다.
function legacyPath(hash: string) {
  if (hash === '#my-courses') return '/my-courses';
  const id = hash.startsWith('#course/') ? hash.slice(8) : '';
  if (isCourseId(id)) return coursePath(id);
  return legacyExample(hash)?.path;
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

/** @param props 목록 여부 또는 상세 코스 UUID @returns 홈, 내 코스 또는 개인 코스 상세 */
export function Planner({
  library = false,
  courseId: requested,
}: {
  library?: boolean;
  courseId?: string;
}) {
  const router = useRouter();
  const isHome = !library && !requested;
  const [redirecting, setRedirecting] = useState(false);
  const [signedOut, setSignedOut] = useState(false);
  const [draft, setDraft] = useState(initialDraft);
  const [dialog, setDialog] = useState<'account' | 'preference' | null>(null);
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
  const { expire, setMessage, planner } = auth;
  const user = auth.session?.user;
  const [autoResume] = useState(() => !planner.paused);
  const courses = useCourses(
    user?.userId ?? null,
    expire,
    auth.queryClient,
    redirecting || requested ? null : library ? 'library' : 'home',
    autoResume,
  );
  const { clearCourse, openCourse, course } = courses;
  const deleting = !!requested && courses.pendingDeletes.has(requested);
  function keepDraft() {
    saveForLogin(draft, false);
  }
  function home() {
    if (courses.generating) planner.paused = true;
    setDialog(null);
    if (!isHome) router.push('/');
    else {
      clearCourse();
      window.scrollTo({ top: 0, behavior: 'instant' });
    }
  }
  function openAccount() {
    setMessage('');
    setDialog('account');
  }
  function myCourses() {
    if (courses.generating) planner.paused = true;
    if (library) {
      clearCourse();
      if (auth.session && !user) openAccount();
      window.scrollTo({ top: 0, behavior: 'instant' });
      return;
    }
    if (isHome) planner.draft = draft;
    planner.promptLogin = !!auth.session && !user;
    router.push('/my-courses');
  }
  function backFromCourse() {
    if (planner.entry?.courseId === requested) router.back();
    else router.replace('/my-courses');
  }
  const showCourse = useCallback(
    (id: string) => {
      if (isHome) planner.draft = draft;
      planner.entry = { courseId: id, library };
      router.push(coursePath(id));
    },
    [draft, isHome, library, planner, router],
  );

  useEffect(() => {
    if (!signedOut) return;
    planner.message = auth.message;
    router.push('/');
  }, [signedOut, auth.message, planner, router]);

  const initialized = useRef(false);
  useEffect(() => {
    if (initialized.current) return;
    initialized.current = true;
    if (planner.message) {
      setMessage(planner.message);
      planner.message = '';
    }
    if (planner.promptLogin) {
      setDialog('account');
      planner.promptLogin = false;
    }
    if (!isHome) return;
    const restored = takeDraft();
    const params = new URLSearchParams(location.search);
    const example = examples.find(
      (item) => item.courseId === params.get('destination'),
    );
    if (restored) planner.draft = restored.draft;
    if (example) {
      planner.draft = {
        ...planner.draft,
        destination: {
          country: example.destinationCountry,
          city: example.destinationCity,
        },
      };
      params.delete('destination');
    }
    setDraft(planner.draft);
    const login = params.get('login');
    if (login === 'success' || login === 'error' || login === 'cancelled')
      params.delete('login');
    const query = params.size ? '?' + params.toString() : '';
    const target =
      legacyPath(location.hash) ??
      (restored?.courseId
        ? coursePath(restored.courseId)
        : restored?.library
          ? '/my-courses'
          : null);
    const loginError = '로그인을 완료하지 못했어요. 다시 시도해 주세요.';
    if (target) {
      planner.entry = null;
      if (login === 'error') {
        planner.message = loginError;
        planner.promptLogin = true;
      }
      setRedirecting(true);
      router.replace(target + query);
      return;
    }
    if (login === 'error') {
      setMessage(loginError);
      setDialog('account');
    }
    if (location.search !== query) {
      history.replaceState(history.state, '', '/' + query + location.hash);
    }
  }, [isHome, planner, router, setMessage]);

  useEffect(() => {
    if (!isHome) return;
    function syncHash() {
      if (location.pathname !== '/') return;
      const path = legacyPath(location.hash);
      if (!path) return;
      planner.entry = null;
      setRedirecting(true);
      router.replace(path + location.search);
    }
    window.addEventListener('hashchange', syncHash);
    return () => window.removeEventListener('hashchange', syncHash);
  }, [isHome, planner, router]);
  useEffect(() => {
    if (
      requested &&
      user &&
      !deleting &&
      !course &&
      !courses.loadingDetail &&
      !courses.generating &&
      !courses.error
    )
      void openCourse(requested);
  }, [
    requested,
    user,
    deleting,
    course,
    courses.loadingDetail,
    courses.generating,
    courses.error,
    openCourse,
  ]);
  useEffect(() => {
    if (course && !requested && !redirecting) showCourse(course.courseId);
  }, [course, requested, redirecting, showCourse]);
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
    planner.paused = false;
    window.scrollTo({ top: 0, behavior: 'instant' });
    courses.createCourse(payload);
  }
  const showSaved = (all: boolean) => (
    <SavedCourses
      all={all}
      items={courses.courses}
      remove={all ? courses.removeCourse : undefined}
      deleteErrors={courses.deleteErrors}
      prefetch={courses.prefetchCourse}
      select={showCourse}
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
          <button
            type='button'
            onClick={() => {
              planner.paused = false;
              courses.resumeCourse();
            }}>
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
        active={
          isHome ||
          (requested &&
            planner.entry?.courseId === requested &&
            !planner.entry.library)
            ? 'home'
            : 'library'
        }
        signedIn={user ? true : auth.session ? false : undefined}
        sessionFailed={auth.failed}
        onAccount={openAccount}
        onHome={home}
        onLibrary={myCourses}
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
        {redirecting ? (
          <p className='plan-empty' role='status'>
            코스를 열고 있어요…
          </p>
        ) : courses.generating ? (
          <Generating
            progress={courses.progress}
            conditionsIgnored={courses.conditionsIgnored}
            onBack={home}
          />
        ) : courses.loadingDetail ||
          (course && !requested) ||
          (requested && user && !course && !alert) ? (
          <div className='plan-empty' role='status'>
            {deleting
              ? '코스를 삭제하고 있어요…'
              : '여행 일정을 불러오고 있어요…'}
            <span className='plan-progress' aria-hidden='true' />
          </div>
        ) : course && requested && user ? (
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
          onLogin={() =>
            saveForLogin(isHome ? draft : planner.draft, !isHome, requested)
          }
          onClose={() => {
            setMessage('');
            close();
          }}
          onSignOut={() => {
            resetForm();
            close();
            if (!isHome) setSignedOut(true);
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
