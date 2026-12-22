/**
 * @file FirstCourseReview.tsx
 * @description 첫 코스에서 돌아온 계정에 기기별로 한 번만 스토어 후기 작성을 제안합니다.
 */
import { useEffect, useState } from 'react';
import { Linking, Platform } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { APP_CONFIG, UI_STRINGS } from '../../constants';
import { useCourseListQuery } from '../../hooks/queries/useCourseListQuery';
import { InfoDialog } from '../common/InfoDialog';

interface Props {
  userId: string;
  courseId: string;
  onDismiss: () => void;
}

/** @param props 생성 결과에서 확인한 소유자와 코스. 이전 화면의 목록 요청을 공유합니다. */
export function FirstCourseReview({ userId, courseId, onDismiss }: Props) {
  const [visible, setVisible] = useState(false);
  const [opening, setOpening] = useState(false);
  const [failed, setFailed] = useState(false);
  const list = useCourseListQuery({
    options: {
      refetchOnMount: ({ state }) =>
        state.data?.length === 0 ? 'always' : true,
    },
  });
  // 생성 완료 이벤트에는 누적 생성 수가 없어, 현재 목록의 유일한 코스인지 확인한다.
  const ready = !list.isPending && !list.isFetching;
  const first =
    list.isSuccess &&
    list.data.length === 1 &&
    list.data[0].courseId === courseId;
  useEffect(() => {
    if (visible || !ready) return;
    if (!first) {
      onDismiss();
      return;
    }
    let active = true;
    async function prompt() {
      const key = 'yeolo.firstCourseReview.' + userId;
      if ((await AsyncStorage.getItem(key)) || !active) return;
      if (Platform.OS === 'ios') {
        // 이전 네이티브 빌드에서 모듈이 없어도 앱 시작과 뒤로가기는 정상 동작한다.
        const review =
          require('expo-store-review') as typeof import('expo-store-review');
        if (!(await review.isAvailableAsync()) || !active) return;
        await AsyncStorage.setItem(key, '1');
        if (active) await review.requestReview();
      } else if (Platform.OS === 'android') {
        await AsyncStorage.setItem(key, '1');
        return true;
      }
    }
    void prompt().then(
      (show) => {
        if (!active) return;
        if (show) setVisible(true);
        else onDismiss();
      },
      () => {
        // 저장소나 시스템 리뷰 기능을 쓸 수 없어도 복귀한 화면의 이용을 방해하지 않는다.
        if (active) onDismiss();
      },
    );
    return () => {
      active = false;
    };
  }, [visible, ready, first, userId, onDismiss]);
  if (!visible) return null;
  const text = UI_STRINGS.FIRST_COURSE_REVIEW;
  async function openStore() {
    if (opening) return;
    setOpening(true);
    setFailed(false);
    try {
      await Linking.openURL(APP_CONFIG.PLAY_STORE_URL);
      onDismiss();
    } catch {
      setOpening(false);
      setFailed(true);
    }
  }
  return (
    <InfoDialog
      testID='first-course-review'
      visible
      title={text.TITLE}
      message={text.MESSAGE}
      error={failed ? text.ERROR : undefined}
      action={{ label: text.OPEN_STORE, onPress: openStore, disabled: opening }}
      closeLabel={text.SKIP}
      onDismiss={onDismiss}
    />
  );
}
