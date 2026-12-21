/**
 * @file useBookingSearch.ts
 * @description 여행 조건이 변경되면 이전 검색을 취소하고 조건별 목록·제휴 링크 상태를 관리합니다.
 */
import { useCallback, useEffect, useRef, useState } from 'react';
import {
  MyRealTripError,
  type BookingKind,
  type BookingHotelPage,
  type BookingProduct,
} from '@yeolo/common';
import { trackEvent, trackOutbound } from '@/lib/analytics';
import type { BookingSource } from './links';
import {
  client,
  errorText,
  flightLink,
  hotelQuery,
  invalidInput,
  searchProducts,
  SelectionError,
  type Draft,
  type PlaceSearch,
  type ProductQuery,
} from './search';

type Results = BookingHotelPage & { query: ProductQuery };
type Action = 'search' | 'more' | 'link';
interface Props {
  places: PlaceSearch;
  onExpired: () => void;
  openPartner: (url: string) => void;
  booking: {
    booking_kind: BookingKind;
    entry_source: BookingSource | 'unknown';
  };
}

/** @returns 검색 요청, 첫 페이지 결과와 검증된 제휴 링크 이동을 관리하는 상태와 핸들러. */
export function useBookingSearch({
  places,
  onExpired,
  openPartner,
  booking,
}: Props) {
  const searchParams = { ...booking, search_mode: 'manual' };
  const active = useRef<AbortController | null>(null);
  const [busy, setBusy] = useState<Action | null>(null);
  const [error, setError] = useState('');
  const [result, setResult] = useState<Results | null>(null);
  useEffect(() => () => active.current?.abort(), []);

  const clear = useCallback(() => {
    active.current?.abort();
    active.current = null;
    setBusy(null);
    setError('');
    setResult(null);
  }, []);

  async function run(
    action: Action,
    work: (signal: AbortSignal) => Promise<void>,
  ) {
    if (active.current) return;
    const controller = new AbortController();
    active.current = controller;
    setBusy(action);
    setError('');
    try {
      await work(controller.signal);
    } catch (error) {
      if (controller.signal.aborted) return;
      if (action === 'search') {
        trackEvent('booking_search_result', {
          ...searchParams,
          outcome: error instanceof SelectionError ? error.outcome : 'failure',
        });
      }
      if (error instanceof MyRealTripError && error.status === 401) onExpired();
      else setError(errorText(error));
    } finally {
      if (active.current === controller) {
        active.current = null;
        setBusy(null);
      }
    }
  }

  async function follow(
    url: string,
    linkType: 'product' | 'flight_results',
    signal: AbortSignal,
  ) {
    // 전송 대기 중에 탭을 바꾸거나 검색 조건을 수정하면 이전 링크를 열지 않습니다.
    await new Promise<void>((resolve) => {
      trackOutbound(
        'booking_partner_opened',
        { ...booking, link_type: linkType },
        resolve,
      );
    });
    if (!signal.aborted) {
      try {
        openPartner(url);
      } catch (error) {
        setError(errorText(error));
      }
    }
  }

  function page(query: ProductQuery, number: number, signal: AbortSignal) {
    return searchProducts(query, number, signal).then((next) => {
      if (signal.aborted) return;
      if (next.page !== number) throw new MyRealTripError('response');
      const products = new Map<string, BookingProduct>();
      if (number > 1)
        for (const item of result?.items || [])
          products.set(item.productUrl, item);
      for (const item of next.items) products.set(item.productUrl, item);
      setResult({ ...next, query, items: Array.from(products.values()) });
      if (number === 1) {
        trackEvent('booking_search_result', {
          ...searchParams,
          outcome: products.size ? 'success' : 'empty',
          result_count: products.size,
        });
      }
    });
  }
  function search(draft: Draft) {
    if (active.current) return;
    setResult(null);
    const validation = invalidInput(draft);
    if (validation) {
      setError(validation);
      return;
    }
    void run('search', async (signal) => {
      trackEvent('booking_search_started', searchParams);
      if (draft.kind === 'flight') {
        const url = await flightLink(places, draft, signal);
        if (signal.aborted) return;
        trackEvent('booking_search_result', {
          ...searchParams,
          outcome: 'success',
        });
        await follow(url, 'flight_results', signal);
      } else {
        const query =
          draft.kind === 'hotel'
            ? await hotelQuery(places, draft, signal)
            : draft.keyword.trim();
        if (!signal.aborted) await page(query, 1, signal);
      }
    });
  }
  function more() {
    if (result?.hasMore)
      void run('more', (signal) => page(result.query, result.page + 1, signal));
  }
  function book(product: BookingProduct) {
    void run('link', async (signal) => {
      trackEvent('booking_product_selected', booking);
      const url = await client().createLink(product.productUrl, signal);
      if (!signal.aborted) await follow(url, 'product', signal);
    });
  }
  return { busy, result, error, clear, more, search, book };
}
