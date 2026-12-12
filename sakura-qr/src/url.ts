export const MAX_URL_LENGTH = 400;

export type UrlError = 'empty' | 'spaces' | 'scheme' | 'invalid' | 'host' | 'long';

/** `error` is the English message; `code` lets other languages word it themselves. */
export type UrlResult = { ok: true; value: string } | { ok: false; error: string; code: UrlError };

const HAS_SCHEME = /^[a-z][a-z0-9+.-]*:\/\//i;
const OPAQUE_SCHEME = /^(mailto|tel|sms|javascript|data|file|blob|about|ftp|ws|wss):/i;

/**
 * Accepts http(s) links. A bare domain ("example.com/path") gets "https://"
 * in front, and the caller shows that exact string in the field, so what the
 * field says is always exactly what the QR encodes.
 */
export function parseUrlInput(raw: string): UrlResult {
  const s = raw.trim();
  if (!s) return { ok: false, code: 'empty', error: 'Enter a link to grow a tree.' };
  if (/\s/.test(s)) return { ok: false, code: 'spaces', error: 'Links can’t contain spaces.' };
  if (OPAQUE_SCHEME.test(s) && !HAS_SCHEME.test(s)) {
    return { ok: false, code: 'scheme', error: 'Only http:// and https:// links can grow a tree.' };
  }
  const candidate = HAS_SCHEME.test(s) ? s : `https://${s}`;
  let url: URL;
  try {
    url = new URL(candidate);
  } catch {
    return { ok: false, code: 'invalid', error: 'That doesn’t look like a link.' };
  }
  if (url.protocol !== 'http:' && url.protocol !== 'https:') {
    return { ok: false, code: 'scheme', error: 'Only http:// and https:// links can grow a tree.' };
  }
  const host = url.hostname;
  const plausibleHost =
    host === 'localhost' || host.includes('.') || host.startsWith('[') || /^\d+\.\d+\.\d+\.\d+$/.test(host);
  if (!host || !plausibleHost) return { ok: false, code: 'host', error: 'Add a full domain, like example.com.' };
  if (candidate.length > MAX_URL_LENGTH) {
    return { ok: false, code: 'long', error: `That link is too long for one tree (max ${MAX_URL_LENGTH} characters).` };
  }
  return { ok: true, value: candidate };
}
