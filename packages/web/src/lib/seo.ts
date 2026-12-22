/**
 * @file seo.ts
 * @description 공개 페이지와 공유 카드의 주소를 통일하고 HTML에 넣을 JSON-LD를 직렬화합니다.
 */
import type { Metadata } from 'next';
import { DEFAULT_SHARE_IMAGE } from './share-image';

/** @param path 사이트 루트 기준 경로 @returns 사이트 공개 도메인을 적용한 절대 주소 */
export function absoluteUrl(path: string): string {
  return new URL(
    path,
    process.env.NEXT_PUBLIC_SITE_URL || 'https://www.yeolo.app',
  ).href;
}

export const SITE_SUMMARY = {
  title: '여로(Yeolo) | 취향과 예산에 맞는 AI 여행 코스 만들기',
  description:
    '여행지와 날짜, 예산을 선택하고 취향에 맞는 여행 코스를 만들어 보세요. 여로에서 일차별 일정과 지도를 확인하고 친구에게 공유할 수 있어요.',
};

interface ShareInfo {
  title: string;
  description: string;
  path?: string;
  image?: string;
}

/** @param info 공유할 문서 정보 @returns 색인 정책과 독립적인 공유 카드 메타데이터 */
export function shareMetadata(info: ShareInfo): Metadata {
  const { title, description, path, image } = info;
  const images = [
    image
      ? { url: absoluteUrl(image), alt: title }
      : { ...DEFAULT_SHARE_IMAGE, url: absoluteUrl(DEFAULT_SHARE_IMAGE.url) },
  ];
  return {
    title,
    description,
    openGraph: {
      title,
      description,
      url: path ? absoluteUrl(path) : undefined,
      siteName: '여로 (Yeolo)',
      locale: 'ko_KR',
      type: 'website',
      images,
    },
    twitter: { card: 'summary_large_image', title, description, images },
  };
}

/** @param info 공개 경로와 문서 정보 @returns 대표 주소를 포함한 검색 및 공유 메타데이터 */
export function pageMetadata(info: ShareInfo & { path: string }): Metadata {
  return {
    ...shareMetadata(info),
    alternates: { canonical: absoluteUrl(info.path) },
  };
}

/** @param value JSON으로 표현할 구조화 데이터 @returns script 종료 태그가 해석되지 않는 JSON 문자열 */
export function serializeJsonLd(value: unknown): string {
  return JSON.stringify(value).replace(/</g, '\\u003c');
}
