/**
 * @file route.ts
 * @description 현재 브라우저 세션에서 로그아웃합니다.
 */
import type { NextRequest } from 'next/server';
import { endSession } from '@/lib/server/logout';

export function POST(request: NextRequest) {
  return endSession(request, 'logout');
}
