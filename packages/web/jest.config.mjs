/**
 * @file jest.config.mjs
 * @description 웹 및 MSW 연동 테스트에서 공통 API와 ESM 의존성을 변환합니다.
 */
import { createRequire } from 'node:module';
import nextJest from 'next/jest.js';

const createJestConfig = nextJest({
  dir: './',
});

const config = {
  coverageProvider: 'v8',
  testEnvironment: 'jsdom',
  setupFilesAfterEnv: ['<rootDir>/jest.setup.ts'],
  moduleNameMapper: {
    // 루트로 호이스팅된 React Query도 웹 렌더러와 같은 React를 사용합니다.
    '^react$': createRequire(import.meta.url).resolve('react'),
    '^@/(.*)$': '<rootDir>/src/$1',
    '^@yeolo/common$': '<rootDir>/../common/src/index.ts',
  },
};

export default async () => {
  const nextConfig = await createJestConfig(config)();
  return {
    ...nextConfig,
    transformIgnorePatterns: [
      'node_modules/(?!(ky|parse-sse|rettime|until-async|@open-draft|@mswjs|msw)/)',
    ],
  };
};
