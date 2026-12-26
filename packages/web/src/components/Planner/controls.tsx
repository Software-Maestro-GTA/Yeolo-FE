/**
 * @file controls.tsx
 * @description 여행 조건 선택창과 아이콘을 공유합니다.
 */
'use client';
import { useEffect, useId, useRef, type ReactNode } from 'react';

const paths = {
  back: 'M15 5l-7 7 7 7',
  next: 'M9 5l7 7-7 7',
  down: 'M6 9l6 6 6-6',
  close: 'M6 6l12 12M6 18L18 6',
  trash:
    'M3 6h18M9 6V3h6v3M5 6l1 13a2 2 0 0 0 2 2h8a2 2 0 0 0 2-2l1-13M10 10v7M14 10v7',
  refresh: 'M4 10a8 8 0 1 1 1.5 7M4 4v6h6',
  search: 'M16.5 16.5L21 21M18 10.5a7.5 7.5 0 1 1-15 0 7.5 7.5 0 1 1 15 0',
  sparkle:
    'M10 3C9 10 8 11 2 12.5 8 14 9 15 10 22c1-7 2-8 8-9.5C12 11 11 10 10 3ZM19 2v6M16 5h6',
  arrow: 'M4 12h16m-7-7 7 7-7 7',
};
export function Icon({
  name,
  size = 20,
}: {
  name: keyof typeof paths;
  size?: number;
}) {
  return (
    <svg
      aria-hidden='true'
      width={size}
      height={size}
      viewBox='0 0 24 24'
      fill='none'
      stroke='currentColor'
      strokeWidth='1.8'
      strokeLinecap='round'
      strokeLinejoin='round'>
      <path d={paths[name]} />
    </svg>
  );
}

/** 브라우저의 모달 포커스 관리와 Escape 닫기를 사용합니다. */
export function Sheet({
  title,
  children,
  onClose,
  wide = false,
}: {
  title: string;
  children: ReactNode;
  onClose: () => void;
  wide?: boolean;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const id = useId();
  useEffect(() => {
    const dialog = ref.current!;
    dialog.showModal();
    return () => dialog.close();
  }, []);
  return (
    <dialog
      className={'plan-sheet' + (wide ? ' plan-wide' : '')}
      ref={ref}
      aria-labelledby={id}
      onCancel={(e) => {
        e.preventDefault();
        onClose();
      }}
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}>
      <div className='plan-sheet-content'>
        <div className='flex items-center justify-between gap-3'>
          <h2 id={id}>{title}</h2>
          <button
            type='button'
            className='plan-circle'
            aria-label='닫기'
            onClick={onClose}>
            <Icon name='close' />
          </button>
        </div>
        {children}
      </div>
    </dialog>
  );
}
