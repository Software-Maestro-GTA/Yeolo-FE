/**
 * @file jest.config.mjs
 * @description 웹 및 MSW 연동 테스트에서 공통 API와 ESM 의존성을 변환합니다.
 */
import nextJest from 'next/jest.js';

const createJestConfig = nextJest({
  dir: './',
});

const config = {
  coverageProvider: 'v8',
  testEnvironment: 'jsdom',
  setupFilesAfterEnv: ['<rootDir>/jest.setup.ts'],
  moduleNameMapper: {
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
