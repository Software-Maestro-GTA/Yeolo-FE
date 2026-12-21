/**
 * @file WebVitals.tsx
 * @description 웹 분석 동의가 있는 문서에서 Next.js 성능 지표를 관찰합니다.
 */
'use client';

import { useReportWebVitals } from 'next/web-vitals';
import { reportWebVital } from '@/lib/analytics';

export default function WebVitals() {
  useReportWebVitals(reportWebVital);
  return null;
}
