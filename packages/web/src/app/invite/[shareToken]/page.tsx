/**
 * @file page.tsx
 * @description 검색 대상에서 제외한 코스 초대장에 공유 미리보기와 앱 연결을 제공합니다.
 */
import type { Metadata } from 'next';
import { getShareLinkApi } from '@yeolo/common';
import { Header } from '@/components/Header';
import { Footer } from '@/components/Footer';
import { InviteContent, InviteErrorState } from '@/components/Invite';
import { shareMetadata } from '@/lib/seo';

interface PageProps {
  params: Promise<{
    shareToken: string;
  }>;
}

const API_URL = process.env.NEXT_PUBLIC_API_URL || '';

/** @param params 초대 토큰 @returns 초대 유효성과 관계없이 색인하지 않는 공유 카드 */
export async function generateMetadata({
  params,
}: PageProps): Promise<Metadata> {
  const { shareToken } = await params;
  const description = '여로에서 함께할 여행 코스를 확인해 보세요';
  const robots = { index: false, follow: false };

  try {
    const data = await getShareLinkApi(API_URL, shareToken);
    const inviterName = data.inviter.displayName || '친구';
    return {
      ...shareMetadata({
        title: `[초대] ${inviterName}님이 ‘${data.course.title}’에 초대했습니다`,
        description,
        path: `/invite/${encodeURIComponent(shareToken)}`,
      }),
      robots,
    };
  } catch {
    return {
      ...shareMetadata({ title: '여행 코스 초대 | 여로 (Yeolo)', description }),
      robots,
    };
  }
}

/** @param params 초대 토큰 @returns 초대 정보 또는 조회 실패 안내 */
export default async function InvitePage({ params }: PageProps) {
  const { shareToken } = await params;

  let inviteData = null;
  let errorStatus = 200;
  let errorMessage = '';

  try {
    inviteData = await getShareLinkApi(API_URL, shareToken);
  } catch (error) {
    const err = error as {
      status?: number;
      statusCode?: number;
      message?: string;
    } | null;
    errorStatus = err?.status || err?.statusCode || 404;
    errorMessage = err?.message || '유효하지 않은 공유 링크입니다.';
  }

  return (
    <div className='invite-page min-h-screen flex flex-col'>
      <Header />

      <main id='main-content' tabIndex={-1} className='invite-main'>
        {inviteData ? (
          <InviteContent data={inviteData} shareToken={shareToken} />
        ) : (
          <InviteErrorState status={errorStatus} message={errorMessage} />
        )}
      </main>

      <Footer />
    </div>
  );
}
