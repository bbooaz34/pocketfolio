import { useEffect, useState } from 'react';

export function useReducedMotion(): boolean {
  const query = '(prefers-reduced-motion: reduce)';
  const [reduced, setReduced] = useState(() => window.matchMedia?.(query).matches ?? false);
  useEffect(() => {
    const mq = window.matchMedia?.(query);
    if (!mq) return;
    const on = () => setReduced(mq.matches);
    mq.addEventListener('change', on);
    return () => mq.removeEventListener('change', on);
  }, []);
  return reduced;
}

/** Reads a validated link from ?url=, or returns the fallback. */
export function linkFromQuery(parse: (raw: string) => { ok: boolean; value?: string }, fallback: string): string {
  const fromQuery = new URLSearchParams(window.location.search).get('url');
  if (fromQuery) {
    const res = parse(fromQuery);
    if (res.ok && res.value) return res.value;
  }
  return fallback;
}
