/**
 * @file policies.test.tsx
 * @description 이용 안내 문서 전환, 목차와 탈퇴 요청 메일 양식 검증
 */
import { fireEvent, render, screen, within } from '@testing-library/react';
import Terms from '@/app/terms/page';
import Privacy from '@/app/privacy/page';
import Deletion from '@/app/data-deletion/page';

it.each([
  { Page: Terms, path: '/terms', count: 9 },
  { Page: Privacy, path: '/privacy', count: 7 },
  { Page: Deletion, path: '/data-deletion', count: 4 },
])(
  '$path에서 현재 문서를 알리고 모든 항목에 목차로 이동한다',
  ({ Page, path, count }) => {
    render(<Page />);
    const policies = within(
      screen.getByRole('navigation', { name: '이용 안내 문서' }),
    );
    expect(
      policies.getAllByRole('link').map((link) => link.getAttribute('href')),
    ).toEqual(['/terms', '/privacy', '/data-deletion']);
    expect(policies.getByRole('link', { current: 'page' })).toHaveAttribute(
      'href',
      path,
    );
    const contents = within(
      screen.getByRole('navigation', { name: '문서 목차' }),
    );
    const toggle = contents.getByRole('button', { name: /목차/ });
    fireEvent.click(toggle);
    expect(toggle).toHaveAttribute('aria-expanded', 'true');
    const links = contents.getAllByRole('link');
    const headings = within(screen.getByRole('article')).getAllByRole(
      'heading',
      { level: 2 },
    );
    expect(links).toHaveLength(count);
    expect(headings).toHaveLength(count);
    links.forEach((link, i) => {
      expect(headings[i].id).toBeTruthy();
      expect(link).toHaveAttribute('href', '#' + headings[i].id);
    });
    fireEvent.click(links[0]);
    expect(toggle).toHaveAttribute('aria-expanded', 'false');
  },
);

it('데이터 삭제 요청은 메일 초안으로 안내하고 보안 주의사항을 유지한다', () => {
  render(<Deletion />);
  const article = within(screen.getByRole('article'));
  const action = article.getByRole('link', {
    name: '이메일로 데이터 삭제 요청하기',
  });
  const url = new URL(action.getAttribute('href')!);
  expect(url.protocol).toBe('mailto:');
  expect(url.pathname).toBe('yeolotrip@gmail.com');
  expect(url.searchParams.get('subject')).toBe(
    '[여로] 사용자 데이터 삭제 요청',
  );
  expect(url.searchParams.get('body')).toContain(
    '비밀번호나 인증번호는 기재하지 마세요.',
  );
  expect(
    article.getByText(/삭제된 데이터는 복구할 수 없습니다/),
  ).toBeInTheDocument();
  expect(
    article.getByRole('link', { name: '개인정보처리방침' }),
  ).toHaveAttribute('href', '/privacy');
});

it('데이터 삭제 안내에서 웹의 내 계정 경로와 탈퇴 확인 절차를 설명한다', () => {
  render(<Deletion />);
  const web = within(
    screen.getByRole('region', { name: /웹에서 회원 탈퇴하기/ }),
  );
  expect(web.getByText(/내 계정/)).toBeInTheDocument();
  expect(web.getByText(/탈퇴하기/, { selector: 'strong' })).toBeInTheDocument();
});
