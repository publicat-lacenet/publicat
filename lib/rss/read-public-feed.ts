import { lookup } from 'node:dns/promises';
import { get as httpGet, type IncomingMessage } from 'node:http';
import { get as httpsGet } from 'node:https';
import { BlockList, isIP } from 'node:net';
import Parser from 'rss-parser';

const MAX_BYTES = 2 * 1024 * 1024;
const MAX_REDIRECTS = 3;
const TIMEOUT_MS = 10_000;
const excluded = new BlockList();
for (const subnet of [
  '0.0.0.0/8', '10.0.0.0/8', '100.64.0.0/10', '127.0.0.0/8', '169.254.0.0/16',
  '172.16.0.0/12', '192.0.0.0/24', '192.0.2.0/24', '192.88.99.0/24', '192.168.0.0/16',
  '198.18.0.0/15', '198.51.100.0/24', '203.0.113.0/24', '224.0.0.0/4', '240.0.0.0/4',
]) {
  const [address, prefix] = subnet.split('/');
  excluded.addSubnet(address, Number(prefix));
}
excluded.addAddress('168.63.129.16'); // Serveis de plataforma d'Azure.
const globalV6 = new BlockList();
globalV6.addSubnet('2000::', 3, 'ipv6');
excluded.addSubnet('2001::', 23, 'ipv6');
excluded.addSubnet('2001:db8::', 32, 'ipv6');
excluded.addSubnet('2002::', 16, 'ipv6');
excluded.addSubnet('3fff::', 20, 'ipv6');

function isPublic({ address, family }: { address: string; family: number }) {
  if (address.includes('%') || isIP(address) !== family) return false;
  if (family === 4) return !excluded.check(address);
  return family === 6 && globalV6.check(address, 'ipv6') && !excluded.check(address, 'ipv6');
}

export class FeedError extends Error {
  constructor(public readonly code: string, message: string) {
    super(message);
  }
}

function destination(value: string, allowHttp: boolean, base?: URL) {
  const invalid = new FeedError('INVALID_URL', 'Cal una adreça HTTPS pública vàlida, sense credencials ni ports especials.');
  if (typeof value !== 'string' || value.length > 2048 || /[\s\\#]/.test(value)) throw invalid;
  if (!base && !/^https?:\/\//i.test(value)) throw invalid;
  let url: URL;
  try {
    url = new URL(value, base);
  } catch {
    throw invalid;
  }
  const host = url.hostname;
  if (url.protocol !== 'https:' && !(allowHttp && url.protocol === 'http:')) throw invalid;
  if (url.username || url.password || url.port || url.href.length > 2048 ||
      isIP(host) || !host.includes('.') || !/^[a-z0-9.-]+$/.test(host) ||
      host.split('.').some(label => !label || label.length > 63) ||
      /\.(localhost|local|internal|home|lan|arpa|onion)$/.test(host)) throw invalid;
  return url;
}

async function connect(url: URL, signal: AbortSignal) {
  const addresses = await lookup(url.hostname, { all: true, verbatim: true });
  signal.throwIfAborted();
  if (!addresses.length || !addresses.every(isPublic)) {
    throw new FeedError('INVALID_URL', 'El canal ha de tenir una destinació pública.');
  }
  // Fixem la IP comprovada sense canviar el nom utilitzat per Host i el certificat TLS.
  const target = addresses.find(a => a.family === 4) ?? addresses[0];
  const get = url.protocol === 'https:' ? httpsGet : httpGet;
  return new Promise<IncomingMessage>((resolve, reject) => {
    get(url, {
      signal,
      agent: false,
      family: target.family,
      lookup: (_host, _options, callback) => callback(null, target.address, target.family),
      headers: {
        'User-Agent': 'Publicat/1.0 (https://publicat.cat)',
        Accept: 'application/rss+xml, application/atom+xml, application/xml, text/xml',
        'Accept-Encoding': 'identity',
      },
    }, resolve).once('error', reject);
  });
}

async function download(value: string, allowHttp: boolean, signal: AbortSignal) {
  let url = destination(value, allowHttp);
  for (let hop = 0; hop <= MAX_REDIRECTS; hop++) {
    const response = await connect(url, signal);
    try {
      const { statusCode, headers } = response;
      if (headers.location && [301, 302, 303, 307, 308].includes(statusCode ?? 0)) {
        url = destination(headers.location, url.protocol === 'http:', url);
        continue;
      }
      if (statusCode !== 200 || (headers['content-encoding'] && headers['content-encoding'] !== 'identity')) {
        throw new FeedError('NOT_FOUND', 'No s’ha pogut descarregar el canal RSS.');
      }
      const tooLarge = new FeedError('TOO_LARGE', 'El canal supera el màxim de 2 MiB.');
      if (Number(headers['content-length']) > MAX_BYTES) throw tooLarge;
      const chunks: Buffer[] = [];
      let bytes = 0;
      for await (const chunk of response) {
        bytes += chunk.length;
        if (bytes > MAX_BYTES) throw tooLarge;
        chunks.push(chunk);
      }
      return Buffer.concat(chunks).toString('utf8');
    } finally {
      response.destroy();
    }
  }
  throw new FeedError('INVALID_URL', 'Hi ha massa redireccions al canal RSS.');
}

// Només el reintent i la lectura periòdica poden mantenir una adreça HTTP antiga.
export async function readPublicFeed(value: string, options: { stored?: boolean } = {}) {
  const controller = new AbortController();
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    const deadline = new Promise<never>((_, reject) => {
      timer = setTimeout(() => {
        reject(new FeedError('TIMEOUT', 'El canal no ha respost en 10 segons.'));
        controller.abort();
      }, TIMEOUT_MS);
    });
    const xml = await Promise.race([download(value, options.stored === true, controller.signal), deadline]);
    const invalid = new FeedError('INVALID_FORMAT', 'El contingut no és un canal RSS o Atom vàlid.');
    if (/<!\s*(DOCTYPE|ENTITY)\b/i.test(xml)) throw invalid;
    try {
      return await new Parser().parseString(xml);
    } catch {
      throw invalid;
    }
  } catch (error) {
    if (error instanceof FeedError) throw error;
    throw new FeedError('UNAVAILABLE', 'No s’ha pogut connectar amb el canal RSS.');
  } finally {
    clearTimeout(timer);
  }
}
