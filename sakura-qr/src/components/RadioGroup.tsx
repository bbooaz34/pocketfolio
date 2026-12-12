import { useRef, type KeyboardEvent, type ReactNode } from 'react';

interface Option<T extends string> {
  id: T;
  label: string;
  render?: (selected: boolean) => ReactNode;
}

interface Props<T extends string> {
  label: string;
  options: Option<T>[];
  value: T;
  onChange: (id: T) => void;
  className: string;
  itemClassName: string;
  disabled?: boolean;
}

/** ARIA radio group with a roving tab stop: Tab enters once, arrow keys move and select. */
export function RadioGroup<T extends string>({ label, options, value, onChange, className, itemClassName, disabled }: Props<T>) {
  const refs = useRef<Array<HTMLButtonElement | null>>([]);
  const onKey = (e: KeyboardEvent<HTMLButtonElement>, i: number) => {
    // Left and right follow the reading direction: in a right-to-left page, left moves forward.
    const rtl = getComputedStyle(e.currentTarget).direction === 'rtl';
    const delta = { ArrowRight: rtl ? -1 : 1, ArrowDown: 1, ArrowLeft: rtl ? 1 : -1, ArrowUp: -1 }[e.key];
    let next = -1;
    if (delta) next = (i + delta + options.length) % options.length;
    if (e.key === 'Home') next = 0;
    if (e.key === 'End') next = options.length - 1;
    if (next < 0) return;
    e.preventDefault();
    onChange(options[next].id);
    refs.current[next]?.focus();
  };
  return (
    <div role="radiogroup" aria-label={label} className={className}>
      {options.map((o, i) => {
        const selected = o.id === value;
        return (
          <button
            key={o.id}
            ref={(el) => {
              refs.current[i] = el;
            }}
            type="button"
            role="radio"
            aria-checked={selected}
            aria-label={o.render ? o.label : undefined}
            tabIndex={disabled ? -1 : selected ? 0 : -1}
            className={itemClassName}
            data-id={o.id}
            onClick={() => onChange(o.id)}
            onKeyDown={(e) => onKey(e, i)}
          >
            {o.render ? o.render(selected) : o.label}
          </button>
        );
      })}
    </div>
  );
}
