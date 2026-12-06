import { lookup } from 'node:dns';
import https from 'node:https';
import ipaddr from 'ipaddr.js';
import robotsParser from 'robots-parser';
import { portalUrl } from './portal-config.mjs';

const AGENT = 'CareerOpsPortal';
const MAX_BYTES = 2 * 1024 * 1024;

export function isPublicPortalAddress(value) {
  try {
    const address = ipaddr.process(value);
    return address.range() === 'unicast'
      && (address.kind() === 'ipv4' || address.match(ipaddr.parse('2000::'), 3));
  } catch {
    return false;
  }
}

function lookupPublic(hostname, options, callback) {
  lookup(hostname, { all: true }, (error, records) => {
    if (error) return callback(error);
    const allowed = records.filter(record => !options.family || record.family === options.family);
    if (!allowed.length || records.some(record => !isPublicPortalAddress(record.address))) {
      return callback(new Error('Portal hostname must resolve only to public IP addresses.'));
    }
    if (options.all) return callback(null, allowed);
    const [first] = allowed;
    callback(null, first.address, first.family);
  });
}

function get(url, { limit = MAX_BYTES, signal } = {}) {
  return new Promise((resolve, reject) => {
    const request = https.get(url, {
      lookup: lookupPublic,
      agent: false,
      signal: signal ? AbortSignal.any([signal, AbortSignal.timeout(10_000)]) : AbortSignal.timeout(10_000),
      headers: {
        'User-Agent': `${AGENT}/1.0`,
        'Accept-Encoding': 'identity',
        Accept: 'application/json, application/rss+xml, application/atom+xml, text/html, text/plain, application/xml'
      }
    }, response => {
      response.on('error', reject);
      const status = response.statusCode;
      if (status !== 200) {
        response.destroy();
        resolve({ status, text: '' });
        return;
      }
      let bytes = 0;
      const buffers = [];
      response.on('data', chunk => {
        bytes += chunk.length;
        if (bytes > limit) request.destroy(new Error('Portal response exceeded the size limit.'));
        else buffers.push(chunk);
      });
      response.on('end', () => resolve({
        status,
        text: Buffer.concat(buffers).toString('utf8'),
        type: response.headers['content-type'] || ''
      }));
    });
    request.on('error', reject);
  });
}

export function createPublicPortalReader() {
  const policyByOrigin = new Map();
  // Bound the full operation as well as each individual request.
  const signal = AbortSignal.timeout(25_000);
  return async rawUrl => {
    const url = portalUrl(rawUrl.href);
    if (!policyByOrigin.has(url.origin)) {
      const robots = new URL('/robots.txt', url);
      const policy = await get(robots, { limit: 512 * 1024, signal });
      if (![200, 404, 410].includes(policy.status)) {
        throw new Error(`Could not confirm the portal's crawl rules (HTTP ${policy.status}). Use a direct public source or keep the portal manual.`);
      }
      policyByOrigin.set(url.origin, policy.status === 200 ? robotsParser(robots.href, policy.text) : null);
    }
    const policy = policyByOrigin.get(url.origin);
    if (policy?.isAllowed(url.href, AGENT) === false) {
      throw new Error('The portal crawl rules disallow this URL. Keep it manual or use a permitted source.');
    }
    const minimumDelay = Math.max(500, (policy?.getCrawlDelay(AGENT) ?? 0) * 1000);
    if (!Number.isFinite(minimumDelay) || minimumDelay > 5000) {
      throw new Error('The portal crawl delay exceeds this scanner’s request budget. Keep it manual.');
    }
    await new Promise(resolve => setTimeout(resolve, minimumDelay));
    const response = await get(url, { signal });
    if (response.status >= 300 && response.status < 400) {
      throw new Error('The portal redirects. Register the final public feed or board URL directly.');
    }
    if (response.status !== 200) {
      throw new Error(`Portal returned HTTP ${response.status}. Check the public URL or use the manual link.`);
    }
    return response;
  };
}
