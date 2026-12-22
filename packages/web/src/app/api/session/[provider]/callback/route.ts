/**
 * @file route.ts
 * @description Google GET과 Apple form_post 인가 코드 응답을 처리합니다.
 */
import type { NextRequest } from 'next/server';
import { finishLogin, type ProviderContext } from '@/lib/server/oauth';

async function callback(request: NextRequest, context: ProviderContext) {
  return finishLogin(request, (await context.params).provider);
}

export { callback as GET, callback as POST };
