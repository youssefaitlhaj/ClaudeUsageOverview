import { NextResponse, type NextRequest } from 'next/server';
import { SESSION_COOKIE, verifySessionToken } from '@/lib/session';

// Optimistic check only (cookie signature + expiry). Pages re-check with requireOwner().
export async function proxy(request: NextRequest) {
  if (await verifySessionToken(request.cookies.get(SESSION_COOKIE)?.value)) return NextResponse.next();
  return NextResponse.redirect(new URL('/login', request.url));
}

export const config = {
  matcher: ['/((?!api/ingest|api/auth|login|setup|_next/static|_next/image|manifest.webmanifest|sw.js|icons|favicon.ico|offline.html).*)'],
};
