// Next.js pot normalitzar l'adreça de bucle local a localhost. Conservem
// l'origen del navegador només per a l'àlies local exacte i el mateix port.
export function authOrigin(request: Request): string {
  const url = new URL(request.url);
  if (url.hostname === 'localhost') {
    const local = new URL(url.origin);
    local.hostname = '127.0.0.1';
    if (request.headers.get('host') === local.host) return local.origin;
  }
  return url.origin;
}
