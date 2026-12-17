/**
 * @file useBookingSearch.ts
 * @description 여행 조건이 변경되면 이전 검색을 취소하고 조건별 목록·제휴 링크 상태를 관리합니다.
 */
import { useCallback, useEffect, useRef, useState } from 'react';
import {
  MyRealTripError,
  type BookingHotelPage,
  type BookingProduct,
} from '@yeolo/common';
import {
  client,
  errorText,
  flightLink,
  hotelQuery,
  invalidInput,
  searchProducts,
  type Draft,
  type ProductQuery,
} from './search';

type Results = BookingHotelPage & { query: ProductQuery };
type Action = 'search' | 'more' | 'link';
interface Props {
  onExpired: () => void;
  openPartner: (url: string) => void;
}

export function useBookingSearch({ onExpired, openPartner }: Props) {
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
      if (error instanceof MyRealTripError && error.status === 401) onExpired();
      else setError(errorText(error));
    } finally {
      if (active.current === controller) {
        active.current = null;
        setBusy(null);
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
      if (draft.kind === 'flight') {
        const url = await flightLink(draft, signal);
        if (!signal.aborted) openPartner(url);
      } else {
        const query =
          draft.kind === 'hotel'
            ? await hotelQuery(draft, signal)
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
      const url = await client().createLink(product.productUrl, signal);
      if (!signal.aborted) openPartner(url);
    });
  }
  return { busy, result, error, clear, more, search, book };
}
