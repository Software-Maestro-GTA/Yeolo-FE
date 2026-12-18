/**
 * @file useGA4ScreenTracking.ts
 * @description 앱의 논리 화면이 바뀔 때마다 화면 조회를 한 번씩 기록합니다.
 */

import { useEffect, useRef } from 'react';
import { analyticsService } from '@yeolo/common';

export function useGA4ScreenTracking(screenName: string, screenClass?: string) {
  const previous = useRef<{ name: string; screenClass: string } | null>(null);
  useEffect(() => {
    if (!screenName) {
      previous.current = null;
      return;
    }
    const resolvedClass = screenClass || screenName;
    if (
      previous.current?.name === screenName &&
      previous.current.screenClass === resolvedClass
    )
      return;
    previous.current = { name: screenName, screenClass: resolvedClass };
    void analyticsService.logScreenView(screenName, resolvedClass);
  }, [screenName, screenClass]);
}

export default useGA4ScreenTracking;
