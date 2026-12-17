/**
 * @file useLocations.ts
 * @description 현재 탭에서 공개 국가·도시 목록을 공유하고 검색어별 요청은 별도로 취소합니다.
 */
'use client';

import { useEffect, useState, useSyncExternalStore } from 'react';
import {
  fetchCitiesApi,
  fetchCountriesApi,
  searchLocationsApi,
} from '@yeolo/common';
import type { Destination } from './trip';

const freshFor = 24 * 60 * 60 * 1000;
type Snapshot<T> = { items?: T[]; failed: boolean };

function createList<T>(load: () => Promise<T[]>) {
  let snapshot: Snapshot<T> = { failed: false };
  let freshUntil = 0;
  let pending: Promise<void> | undefined;
  const listeners = new Set<() => void>();
  function publish(next: Snapshot<T>) {
    snapshot = next;
    listeners.forEach((notify) => notify());
  }
  function refresh() {
    if (pending || Date.now() < freshUntil) return pending;
    if (snapshot.failed) publish({ items: snapshot.items, failed: false });
    // 선택창이 닫혀도 같은 국가를 다시 선택하면 진행 중인 요청을 이어 받는다.
    pending = load()
      .then(
        (items) => {
          freshUntil = Date.now() + freshFor;
          publish({ items, failed: false });
        },
        () => publish({ items: snapshot.items, failed: true }),
      )
      .finally(() => {
        pending = undefined;
      });
    return pending;
  }
  return {
    refresh,
    read: () => snapshot,
    subscribe(notify: () => void) {
      listeners.add(notify);
      return () => {
        listeners.delete(notify);
      };
    },
  };
}

type List<T> = ReturnType<typeof createList<T>>;
const countries = createList(async () =>
  (await fetchCountriesApi(location.origin)).data.countries.map(
    (c) => c.countryName,
  ),
);
// 키는 서버가 반환한 국가명으로 제한한다. 직접 입력한 검색어는 캐시하지 않는다.
const byCountry = new Map<string, List<Destination>>();
function cityList(country: string) {
  let list = byCountry.get(country);
  if (!list) {
    list = createList(async () =>
      (await fetchCitiesApi(location.origin, country)).data.cities.map(
        ({ cityName }) => ({ city: cityName, country }),
      ),
    );
    byCountry.set(country, list);
  }
  return list;
}

function useList<T>(list: List<T>, enabled = true) {
  const snapshot = useSyncExternalStore(list.subscribe, list.read, list.read);
  useEffect(() => {
    if (enabled) void list.refresh();
  }, [list, enabled]);
  return { ...snapshot, retry: list.refresh };
}

/** 코스 생성 폼이 보이면 국가만 미리 조회한다. */
export function usePrefetchCountries() {
  useEffect(() => {
    void countries.refresh();
  }, []);
}

/** @returns 국가 선택창에서 사용할 국가 목록과 재시도 함수. */
export function useCountries() {
  return useList(countries);
}

function useSearch(term: string) {
  const [attempt, retry] = useState(0);
  const [result, setResult] = useState<
    Snapshot<Destination> & { term: string; attempt: number }
  >();
  useEffect(() => {
    if (!term) return;
    const controller = new AbortController();
    const { signal } = controller;
    const timer = setTimeout(async () => {
      try {
        const { data } = await searchLocationsApi(
          location.origin,
          term,
          signal,
        );
        if (!signal.aborted)
          setResult({
            term,
            attempt,
            failed: false,
            items: data.results.flatMap(({ countryName, cities }) =>
              cities.map(({ cityName }) => ({
                country: countryName,
                city: cityName,
              })),
            ),
          });
      } catch {
        if (!signal.aborted) setResult({ term, attempt, failed: true });
      }
    }, 250);
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [term, attempt]);
  const current =
    result?.term === term && result.attempt === attempt ? result : undefined;
  return {
    items: current?.items,
    failed: current?.failed,
    retry: () => retry((n) => n + 1),
  };
}

/** @returns 선택 국가의 도시 목록 또는 현재 입력한 검색어의 결과. */
export function useDestinations(country: string, term: string) {
  const cities = useList(cityList(country), !!country && !term);
  const search = useSearch(term);
  return term ? search : cities;
}
