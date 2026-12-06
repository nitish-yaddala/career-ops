import { load } from 'cheerio';
import { greenhouseEndpoint, portalHost, portalUrl, validateRecipe } from './portal-config.mjs';
import { createPublicPortalReader } from './portal-public-http.mjs';

const LIMIT = 500;

function field(object, key) {
  return key?.split('.').reduce((value, part) =>
    value != null && Object.hasOwn(value, part) ? value[part] : undefined, object);
}

function readJson(text) {
  try { return JSON.parse(text.replace(/^\uFEFF/, '')); }
  catch { throw new Error('Expected JSON listings but received a different response.'); }
}

function jsonResults(recipe, text) {
  const body = readJson(text);
  const list = recipe.items === '$' ? body : field(body, recipe.items);
  if (!Array.isArray(list)) throw new Error('The recipe’s JSON listing collection is missing.');
  return {
    rows: list.slice(0, LIMIT).map(item => Object.fromEntries(
      Object.entries(recipe.fields).map(([key, selector]) => [key, field(item, selector)])
    )),
    next: field(body, recipe.next),
    empty: list.length === 0,
    capped: list.length > LIMIT
  };
}

function markupResults(recipe, text) {
  const $ = load(text);
  const cards = $(recipe.card);
  return {
    rows: cards.slice(0, LIMIT).map((_, card) => Object.fromEntries(
      Object.entries(recipe.fields).map(([key, selector]) => {
        const element = $(card).find(selector).first();
        return [key, key === 'url' ? element.attr('href') : element.text()];
      })
    )).get(),
    next: recipe.next ? $(recipe.next).first().attr('href') : undefined,
    empty: false,
    capped: cards.length > LIMIT
  };
}

function feedResults(text) {
  const $ = load(text, { xml: true });
  const rss = $('rss > channel').first();
  const atom = $('feed').first();
  if (!rss.length && !atom.length) throw new Error('Expected an RSS or Atom feed.');
  const items = rss.length ? rss.children('item') : atom.children('entry');
  return {
    rows: items.slice(0, LIMIT).map((_, item) => {
      const entry = $(item);
      const link = entry.children('link').filter((_, node) =>
        !$(node).attr('rel') || $(node).attr('rel') === 'alternate').first();
      return {
        title: entry.children('title').first().text(),
        url: link.attr('href') || link.text(),
        date: entry.children('pubDate, published').first().text()
      };
    }).get(),
    empty: !items.length,
    capped: items.length > LIMIT
  };
}

function structuredResults(text) {
  const $ = load(text);
  const rows = [];
  function visit(value, depth = 0) {
    if (!value || typeof value !== 'object' || rows.length > LIMIT || depth > 15) return;
    if (Array.isArray(value)) {
      for (const entry of value) visit(entry, depth + 1);
      return;
    }
    if ([value['@type']].flat().some(type => typeof type === 'string'
      && /^(?:https?:\/\/schema\.org\/)?JobPosting$/.test(type))) {
      const address = [value.jobLocation].flat().find(item => item?.address)?.address;
      rows.push({
        title: value.title,
        url: value.url || value['@id'],
        company: value.hiringOrganization?.name,
        location: [address?.addressLocality, address?.addressRegion, address?.addressCountry]
          .filter(part => typeof part === 'string').join(', '),
        date: value.datePosted,
        validThrough: value.validThrough
      });
      return;
    }
    for (const key of ['@graph', 'itemListElement', 'item', 'mainEntity']) visit(value[key], depth + 1);
  }
  $('script[type="application/ld+json"]').each((_, script) => {
    let data;
    try { data = JSON.parse($(script).text()); } catch { return; }
    visit(data);
  });
  return { rows: rows.slice(0, LIMIT), empty: false, capped: rows.length > LIMIT };
}

function greenhouseResults(text) {
  return jsonResults({
    items: 'jobs',
    fields: { title: 'title', url: 'absolute_url', location: 'location.name' }
  }, text);
}

function extract(recipe, text) {
  switch (recipe.kind) {
    case 'greenhouse': return greenhouseResults(text);
    case 'rss': return feedResults(text);
    case 'jobposting': return structuredResults(text);
    case 'json': return jsonResults(recipe, text);
    case 'html': return markupResults(recipe, text);
    default: throw new Error('Unknown portal recipe.');
  }
}

function cleanText(value, limit = 200) {
  return typeof value === 'string'
    ? value.replace(/[\p{C}\s<>|]+/gu, ' ').replaceAll('--', '–').trim().slice(0, limit)
    : '';
}

function jobsFrom(rows, page, board, portal, recipe, now) {
  const allowedHosts = new Set([board.hostname, page.hostname]);
  if (portal.job_host) allowedHosts.add(portalHost(portal.job_host));
  if (recipe.kind === 'greenhouse') {
    allowedHosts.add('boards.greenhouse.io');
    allowedHosts.add('job-boards.greenhouse.io');
  }
  return rows.flatMap(row => {
    const title = cleanText(row.title);
    if (!title) return [];
    let url;
    try { url = portalUrl(row.url, page); } catch { return []; }
    if (!allowedHosts.has(url.hostname) || url.href === board.href || url.href === page.href) return [];
    const date = typeof row.date === 'string' ? Date.parse(row.date) : NaN;
    const expiry = typeof row.validThrough === 'string' ? Date.parse(row.validThrough) : NaN;
    return [{
      title, url: url.href,
      company: cleanText(row.company || portal.company),
      location: cleanText(row.location),
      date: Number.isFinite(date) ? new Date(date).toISOString().slice(0, 10) : '',
      expired: Number.isFinite(expiry) && expiry < now
    }];
  });
}

function inferRecipe(board, text) {
  if (/^\s*(?:<\?xml[^>]*>\s*)?<(?:rss|feed)(?:\s|>)/i.test(text)) return { kind: 'rss' };
  if (structuredResults(text).rows.length) return { kind: 'jobposting' };
  throw new Error('No supported listing format was detected. Supply a tested JSON or HTML recipe, or keep this portal manual.');
}

export async function readPortalListings(portal, {
  recipe = portal.recipe, learn = false, read = createPublicPortalReader(), now = Date.now()
} = {}) {
  const board = portalUrl(portal.url);
  const known = greenhouseEndpoint(board);
  let selected = recipe || (learn && known ? { kind: 'greenhouse' } : null);
  if (selected) validateRecipe(selected);
  if (selected?.kind === 'greenhouse' && !known) throw new Error('Greenhouse recipes require an official board URL.');
  if (!selected && !learn) throw new Error('This portal is waiting for a tested recipe.');
  let page = selected?.kind === 'greenhouse' ? known : board;
  const seen = new Set();
  const listings = new Map();
  let truncated = false;
  while (page) {
    if (seen.has(page.href)) throw new Error('Portal pagination repeated a page.');
    seen.add(page.href);
    const { text } = await read(page);
    selected ??= inferRecipe(board, text);
    const { rows, next, empty, capped } = extract(selected, text);
    const normalized = jobsFrom(rows, page, board, portal, selected, now);
    if (!normalized.length && !empty) {
      throw new Error('The recipe matched no valid job links. Check the mapping, approved job hostname, or portal layout.');
    }
    for (const job of normalized) {
      if (!job.expired && !listings.has(job.url) && listings.size < LIMIT) {
        const { expired, ...listing } = job;
        listings.set(job.url, listing);
      }
    }
    if (capped || listings.size >= LIMIT || (next && seen.size >= (selected.max_pages ?? 3))) {
      truncated = true;
      break;
    }
    if (!next) break;
    page = portalUrl(next, page);
    if (page.origin !== board.origin) throw new Error('Recipe pagination must stay on the registered portal origin.');
  }
  if (learn && !listings.size) throw new Error('A recipe needs at least one current job to be saved.');
  return { recipe: selected, jobs: [...listings.values()], pages: seen.size, truncated };
}
