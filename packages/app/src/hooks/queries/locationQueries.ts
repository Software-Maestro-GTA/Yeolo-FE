/**
 * @file locationQueries.ts
 * @description 국가와 도시의 사전 조회, 목록 표시 및 저장 여행지 검증에서 같은 언어별 캐시를 공유합니다.
 */
import { queryOptions } from '@tanstack/react-query';
import {
  fetchCitiesApi,
  fetchCountriesApi,
  getAcceptLanguage,
} from '@yeolo/common';
import { APP_CONFIG } from '../../constants';

const listCache = {
  staleTime: APP_CONFIG.LOCATION_LIST_CACHE_TIME,
  gcTime: APP_CONFIG.LOCATION_LIST_CACHE_TIME,
  retry: false,
};

/** @param apiUrl 공개 API 주소. 반환한 옵션으로 국가 조회와 사전 조회를 합칩니다. */
export function countriesQuery(apiUrl: string) {
  return queryOptions({
    ...listCache,
    queryKey: ['destination-countries', apiUrl, getAcceptLanguage()],
    queryFn: () => fetchCountriesApi(apiUrl),
  });
}

/** @param country API에서 받은 국가명. 다른 국가를 보는 동안에도 이전 응답을 캐시합니다. */
export function citiesQuery(apiUrl: string, country: string) {
  return queryOptions({
    ...listCache,
    queryKey: ['destination-cities', apiUrl, country, getAcceptLanguage()],
    queryFn: () => fetchCitiesApi(apiUrl, country),
  });
}
