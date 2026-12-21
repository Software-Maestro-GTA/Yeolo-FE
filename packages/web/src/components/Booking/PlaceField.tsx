/**
 * @file PlaceField.tsx
 * @description 공항과 숙박 지역을 검색하고 키보드로도 선택할 수 있는 자동 완성 입력입니다.
 */
import { useEffect, useId, useState } from 'react';
import { MyRealTripError } from '@yeolo/common';
import {
  choices,
  errorText,
  type Choice,
  type PlaceSearch,
  type SearchArea,
} from './search';

interface Props {
  places: PlaceSearch;
  area: SearchArea;
  label: string;
  placeholder: string;
  value: Choice;
  select: (value: Choice) => void;
  enabled: boolean;
  domestic?: boolean;
  onExpired: () => void;
}

export function PlaceField({
  places,
  area,
  label,
  placeholder,
  value,
  select,
  enabled,
  domestic = false,
  onExpired,
}: Props) {
  const id = useId();
  const [open, setOpen] = useState(false);
  const [options, setOptions] = useState<Choice[]>([]);
  const [index, setIndex] = useState(-1);
  const [status, setStatus] = useState('');
  const keyword = value.text.trim();
  const show = enabled && open && !!keyword;
  useEffect(() => {
    setOptions([]);
    setIndex(-1);
    if (!show) return;
    setStatus('검색 중…');
    const controller = new AbortController();
    const { signal } = controller;
    async function load() {
      try {
        const next = await choices(places, area, keyword, domestic, signal);
        if (signal.aborted) return;
        setOptions(next);
        setStatus(
          next.length ? '' : '검색 결과가 없어요. 다른 이름을 입력해 주세요.',
        );
      } catch (error) {
        if (signal.aborted) return;
        if (error instanceof MyRealTripError && error.status === 401)
          onExpired();
        else setStatus(errorText(error));
      }
    }
    let timer: ReturnType<typeof setTimeout> | undefined;
    if (places.hasData(area, keyword, domestic)) void load();
    else timer = setTimeout(load, 280);
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [show, places, keyword, area, domestic, onExpired]);
  function pick(option: Choice) {
    select(option);
    setOpen(false);
  }
  return (
    <div className='reserve-place'>
      <label className='reserve-field'>
        <span>{label}</span>
        <div className='flex min-w-0 items-center gap-1'>
          <input
            aria-label={label}
            role='combobox'
            autoComplete='off'
            maxLength={100}
            aria-autocomplete='list'
            aria-expanded={show}
            aria-controls={show ? id : undefined}
            aria-activedescendant={
              show && index >= 0 ? id + '-' + index : undefined
            }
            placeholder={placeholder}
            value={value.text}
            onFocus={(event) => {
              setOpen(true);
              event.target.select();
            }}
            onClick={() => setOpen(true)}
            onBlur={() => setOpen(false)}
            onChange={(event) => {
              setOpen(true);
              select({ text: event.target.value });
            }}
            onKeyDown={(event) => {
              if (event.key === 'Escape') {
                setOpen(false);
                return;
              }
              if (!show || !options.length) return;
              if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
                event.preventDefault();
                const next =
                  event.key === 'ArrowDown'
                    ? (index + 1) % options.length
                    : index <= 0
                      ? options.length - 1
                      : index - 1;
                setIndex(next);
                document
                  .getElementById(id + '-' + next)
                  ?.scrollIntoView?.({ block: 'nearest' });
              } else if (
                event.key === 'Enter' &&
                index >= 0 &&
                options[index]
              ) {
                event.preventDefault();
                pick(options[index]);
              }
            }}
          />
          {value.code && <b className='text-sm text-blue-ink'>{value.code}</b>}
        </div>
      </label>
      {show && (
        <div className='reserve-options'>
          {status && (
            <p className='p-3 text-sm text-muted' role='status'>
              {status}
            </p>
          )}
          <ul role='listbox' id={id} aria-label={label + ' 검색 결과'}>
            {options.map((option, i) => (
              <li
                id={id + '-' + i}
                key={i}
                role='option'
                aria-selected={i === index}
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => pick(option)}>
                <span>{option.text}</span>
                {(option.detail || option.code) && (
                  <small>{option.detail || option.code}</small>
                )}
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}
