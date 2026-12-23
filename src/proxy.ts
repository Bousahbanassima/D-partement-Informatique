import { NextResponse, type NextRequest } from 'next/server';

/** Politique de sécurité du contenu : seuls les scripts émis par l'application, marqués d'un jeton unique, s'exécutent. */
export function proxy(req: NextRequest) {
  const jeton = Buffer.from(crypto.randomUUID()).toString('base64'), dev = process.env.NODE_ENV === 'development';
  const csp = [
    "default-src 'self'", `script-src 'self' 'nonce-${jeton}' 'strict-dynamic'${dev ? " 'unsafe-eval'" : ''}`, dev ? "style-src 'self' 'unsafe-inline'" : `style-src 'self' 'nonce-${jeton}'`,
    "img-src 'self' blob: data:", "font-src 'self'", `connect-src 'self'${dev ? ' ws:' : ''}`, "object-src 'none'", "base-uri 'self'", "form-action 'self'", "frame-ancestors 'none'",
  ].join('; ');
  const entetes = new Headers(req.headers);
  entetes.set('x-nonce', jeton);
  entetes.set('Content-Security-Policy', csp);
  const r = NextResponse.next({ request: { headers: entetes } });
  r.headers.set('Content-Security-Policy', csp);
  return r;
}
export const config = { matcher: ['/((?!api|_next/static|_next/image|icon.svg).*)'] };
