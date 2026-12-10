import { lookup as dnsLookup } from 'node:dns';
import https from 'node:https';
import { BlockList, isIP, type LookupFunction } from 'node:net';

/**
 * Fetches a link someone pasted, and only from the public internet. A link (or a redirect from it)
 * that leads to this machine, the private network around it or a cloud provider's settings address
 * is refused, so a pasted link can never be used to reach services that only the server can see.
 *
 * The address is checked at the moment of connecting, on the very address connected to, so a name
 * that answers with a public address first and a private one later gets nowhere either.
 */

export class NotPublic extends Error {}
export class TooLarge extends Error {}
export class BadStatus extends Error {
  constructor(readonly status: number) {
    super(`Answered ${status}`);
  }
}

const blocked = new BlockList();
for (const [net, bits] of [
  ['0.0.0.0', 8],
  ['10.0.0.0', 8],
  ['100.64.0.0', 10],
  ['127.0.0.0', 8],
  ['169.254.0.0', 16],
  ['172.16.0.0', 12],
  ['192.0.0.0', 24],
  ['192.0.2.0', 24],
  ['192.168.0.0', 16],
  ['198.18.0.0', 15],
  ['198.51.100.0', 24],
  ['203.0.113.0', 24],
  ['224.0.0.0', 3],
] as const) {
  blocked.addSubnet(net, bits, 'ipv4');
}
for (const [net, bits] of [
  ['::', 127], // unspecified and loopback
  ['64:ff9b::', 96], // NAT64, which maps onto IPv4
  ['64:ff9b:1::', 48],
  ['100::', 64],
  ['2001:db8::', 32],
  ['fc00::', 7], // private
  ['fe80::', 10], // link-local
  ['ff00::', 8], // multicast
] as const) {
  blocked.addSubnet(net, bits, 'ipv6');
}

/** Whether an address is one on the public internet. */
export function isPublicAddress(address: string): boolean {
  const family = isIP(address);
  if (family === 4) return !blocked.check(address, 'ipv4');
  if (family !== 6) return false;
  // IPv4 written as IPv6 (::ffff:10.0.0.1) is judged as the IPv4 address it is.
  const mapped = /^::ffff:(\d+\.\d+\.\d+\.\d+)$/i.exec(address);
  if (mapped) return !blocked.check(mapped[1]!, 'ipv4');
  if (/^::ffff:/i.test(address)) return false;
  return !blocked.check(address, 'ipv6');
}

/** Looks a name up and refuses it unless every address it has is public. */
const publicLookup: LookupFunction = (hostname, options, callback) => {
  dnsLookup(hostname, { ...options, all: true }, (err, found) => {
    if (err) return callback(err, '', 0);
    const list = found as unknown as { address: string; family: number }[];
    const bad = list.find((a) => !isPublicAddress(a.address));
    if (bad || list.length === 0) return callback(new NotPublic(`${hostname} is not a public address`), '', 0);
    if ((options as { all?: boolean }).all) return (callback as unknown as (e: null, a: typeof list) => void)(null, list);
    callback(null, list[0]!.address, list[0]!.family);
  });
};

function getOnce(url: URL, opts: { timeoutMs: number; maxBytes: number; headers: Record<string, string> }): Promise<{ status: number; location: string | undefined; text: string }> {
  return new Promise((resolve, reject) => {
    // A bare address in the link skips the name lookup, so it is checked here.
    const host = url.hostname.replace(/^\[|\]$/g, '');
    if (isIP(host) && !isPublicAddress(host)) return reject(new NotPublic(`${host} is not a public address`));
    const req = https.get(url, { lookup: publicLookup, headers: opts.headers, timeout: opts.timeoutMs, agent: false }, (res) => {
      const status = res.statusCode ?? 0;
      const location = typeof res.headers.location === 'string' ? res.headers.location : undefined;
      if (status < 200 || status >= 300) {
        res.resume();
        return resolve({ status, location, text: '' });
      }
      const chunks: Buffer[] = [];
      let size = 0;
      res.on('data', (chunk: Buffer) => {
        size += chunk.byteLength;
        if (size > opts.maxBytes) {
          req.destroy(new TooLarge('Too large'));
          return;
        }
        chunks.push(chunk);
      });
      res.on('end', () => resolve({ status, location, text: Buffer.concat(chunks).toString('utf8') }));
      res.on('error', reject);
    });
    // The socket timeout only counts silence; this ends a download that trickles on past the whole allowance.
    const whole = setTimeout(() => req.destroy(new Error('Timed out')), opts.timeoutMs);
    req.on('close', () => clearTimeout(whole));
    req.on('timeout', () => req.destroy(new Error('Timed out')));
    req.on('error', reject);
  });
}

/** Reads an https link as text, following at most five redirects, each held to the same rules. */
export async function fetchPublicText(link: string, opts: { timeoutMs: number; maxBytes: number; headers?: Record<string, string> }): Promise<string> {
  const deadline = Date.now() + opts.timeoutMs;
  let url = new URL(link);
  for (let hop = 0; hop <= 5; hop++) {
    if (url.protocol !== 'https:') throw new NotPublic('Only https links are read');
    const left = deadline - Date.now();
    if (left <= 0) throw new Error('Timed out');
    const res = await getOnce(url, { timeoutMs: left, maxBytes: opts.maxBytes, headers: opts.headers ?? {} });
    if (res.status >= 300 && res.status < 400 && res.location) {
      url = new URL(res.location, url);
      continue;
    }
    if (res.status < 200 || res.status >= 300) throw new BadStatus(res.status);
    return res.text;
  }
  throw new Error('Too many redirects');
}
