// How files are sent, for both servers and the build.
export const HEADERS = {
  'X-Content-Type-Options': 'nosniff',
  'Referrer-Policy': 'no-referrer', // room links are invitations
  'Content-Security-Policy':
    "default-src 'self'; connect-src 'self' ws: wss:; style-src 'self' 'unsafe-inline'; font-src 'self' data:; img-src 'self' data:; frame-ancestors 'none'; base-uri 'none'",
};

/** Built files have their contents' hash in their names, so they never change. */
export const KEEP = 'public, max-age=31536000, immutable';

/** Cloudflare sends most files itself and reads their headers from this file in the build. */
export const headersFile = (): string => [
  '/*', ...Object.entries(HEADERS).map(([name, value]) => `  ${name}: ${value}`),
  '/assets/*', `  Cache-Control: ${KEEP}`, '',
].join('\n');

/** The part of a file a Range header asks for: null for all of it, 'bad' if it lies outside the file. */
export function rangeOf(header: string | undefined, size: number): { start: number; end: number } | 'bad' | null {
  // Anything else, such as several ranges at once, may be answered with the whole file.
  const [, first, last] = /^bytes=(\d*)-(\d*)$/.exec(header ?? '') ?? [];
  if (!first && !last) return null;
  if (first && last && Number(last) < Number(first)) return null;
  // "-500" means the last 500 bytes.
  const start = first ? Number(first) : Math.max(0, size - Number(last));
  const end = first && last ? Math.min(Number(last), size - 1) : size - 1;
  return start > end ? 'bad' : { start, end };
}

/** Paths Cloudflare Pages passes to the code in worker/site.ts. wrangler.jsonc has the same list for the Worker. */
export const ROUTES = ['/ws', '/healthz', '/r/*', '/assets/*.mp4'];
