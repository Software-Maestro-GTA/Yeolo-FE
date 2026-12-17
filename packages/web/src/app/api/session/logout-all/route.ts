/**
 * @file route.ts
 * @description 현재 로그인한 계정의 전체 기기에서 로그아웃합니다.
 */
import type { NextRequest } from 'next/server';
import { endSession } from '@/lib/server/logout';

export function POST(request: NextRequest) {
  return endSession(request, 'logout-all');
}
