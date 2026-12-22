/**
 * @file PolicyContents.tsx
 * @description 현재 읽고 있는 조항을 표시하고 좁은 화면에서는 목차를 접어 둡니다.
 */
'use client';

import { useEffect, useState } from 'react';

interface ContentsProps {
  items: { id: string; label: string }[];
}

export function PolicyContents({ items }: ContentsProps) {
  const [expanded, setExpanded] = useState(false);
  const [active, setActive] = useState(items[0].id);

  useEffect(() => {
    const headings = items
      .map(({ id }) => document.getElementById(id))
      .filter((heading) => heading !== null);
    function update() {
      const root = document.documentElement;
      const top = parseFloat(getComputedStyle(root).scrollPaddingTop) || 0;
      const atEnd =
        window.scrollY + window.innerHeight >= root.scrollHeight - 2;
      let current = items[0].id;
      for (const heading of headings) {
        const position = heading.getBoundingClientRect().top;
        if (!atEnd && position > top + 12) break;
        current = heading.id;
        // 문서 끝에서는 상단까지 이동할 수 없는 조항 중 직접 선택한 항목을 우선합니다.
        if (atEnd && position >= top - 1 && location.hash === '#' + current)
          break;
      }
      setActive(current);
    }
    update();
    window.addEventListener('hashchange', update);
    window.addEventListener('scroll', update, { passive: true });
    window.addEventListener('resize', update);
    return () => {
      window.removeEventListener('hashchange', update);
      window.removeEventListener('scroll', update);
      window.removeEventListener('resize', update);
    };
  }, [items]);

  return (
    <nav className='policy-toc' aria-label='문서 목차'>
      <div className='policy-toc-heading'>목차</div>
      <button
        type='button'
        aria-expanded={expanded}
        aria-controls='policy-index'
        onClick={() => setExpanded(!expanded)}>
        <svg width='20' height='20' viewBox='0 0 24 24' fill='none' aria-hidden>
          <path
            d='M9 6h12M9 12h12M9 18h12M3 6h1M3 12h1M3 18h1'
            stroke='currentColor'
            strokeWidth='2'
            strokeLinecap='round'
          />
        </svg>
        목차 {expanded ? '접기' : '보기'}
        <svg width='20' height='20' viewBox='0 0 24 24' fill='none' aria-hidden>
          <path
            d='m6 9 6 6 6-6'
            stroke='currentColor'
            strokeWidth='2'
            strokeLinecap='round'
            strokeLinejoin='round'
          />
        </svg>
      </button>
      <ol id='policy-index'>
        {items.map(({ id, label }, index) => (
          <li key={id}>
            <a
              href={'#' + id}
              aria-current={active === id ? 'location' : undefined}
              onClick={() => setExpanded(false)}>
              <span aria-hidden>{String(index + 1).padStart(2, '0')}</span>
              {label}
            </a>
          </li>
        ))}
      </ol>
    </nav>
  );
}
