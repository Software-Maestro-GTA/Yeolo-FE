/**
 * @file route.ts
 * @description 소셜 로그인을 시작합니다.
 */
import type { NextRequest } from 'next/server';
import { authorize, type ProviderContext } from '@/lib/server/oauth';

export async function GET(request: NextRequest, context: ProviderContext) {
  return authorize(request, (await context.params).provider);
}
