/**
 * Client IP for rate limiting. Never the left-most x-forwarded-for entry: the client controls it.
 * Vercel sets x-vercel-forwarded-for itself; other proxies append the address they saw on the right.
 */
export function pickClientIp(h: Headers): string {
  const vercel = h.get('x-vercel-forwarded-for')?.split(',')[0]?.trim();
  if (vercel) return vercel;
  const real = h.get('x-real-ip')?.trim();
  if (real) return real;
  const xff = h.get('x-forwarded-for')?.split(',').map((s) => s.trim()).filter(Boolean);
  return xff?.at(-1) ?? 'local';
}
