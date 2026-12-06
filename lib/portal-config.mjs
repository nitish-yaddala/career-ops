import fs from 'node:fs';
import path from 'node:path';
import { isIP } from 'node:net';
import { assertWorkspacePath } from './workspace-context.mjs';

export const PORTAL_CONFIG = 'config/portal-recipes.json';
const MAX_FILE_BYTES = 128 * 1024;
const FIELDS = ['title', 'url', 'company', 'location', 'date'];
const HOST = /^(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/;
const CREDENTIAL_KEY = /auth|token|session|signature|password|secret|credential|api[_-]?key|^(?:key|sig|code|jwt|expires)$|^x-amz-|^x-goog-/i;

export function portalHost(value) {
  const host = typeof value === 'string' ? value.toLowerCase() : '';
  if (host.length > 253 || !HOST.test(host) || isIP(host)
      || /\.(?:local|localhost|internal|lan|home|onion)$/.test(host)) {
    throw new Error('Use a public DNS hostname for a portal or job link.');
  }
  return host;
}

export function portalUrl(value, base) {
  if (typeof value !== 'string' || !value || value.length > 2048 || /[\u0000-\u0020\u007f<>|\\]/.test(value)) {
    throw new Error('Use a valid public HTTPS URL.');
  }
  let url;
  try { url = new URL(value, base); } catch { throw new Error('Use a valid public HTTPS URL.'); }
  if (url.protocol !== 'https:' || url.username || url.password || url.port
      || [...url.searchParams.keys()].some(key => CREDENTIAL_KEY.test(key))) {
    throw new Error('Portal URLs require HTTPS and cannot contain credentials, signed parameters, or custom ports.');
  }
  portalHost(url.hostname);
  url.hash = '';
  return url;
}

export function validatePortalId(id) {
  if (typeof id !== 'string' || !/^[a-z][a-z0-9-]{0,39}$/.test(id)) {
    throw new Error('Portal IDs use 1–40 lowercase letters, digits and hyphens, starting with a letter.');
  }
  return id;
}

function assertKeys(object, keys, label) {
  if (!object || typeof object !== 'object' || Array.isArray(object)
      || Object.keys(object).some(key => !keys.includes(key))) {
    throw new Error(`Unexpected ${label} fields.`);
  }
}

function dottedPath(value) {
  return typeof value === 'string'
    && /^[a-zA-Z0-9_$-]+(?:\.[a-zA-Z0-9_$-]+){0,7}$/.test(value)
    && value.length <= 160
    && !value.split('.').some(key => ['__proto__', 'prototype', 'constructor'].includes(key));
}

function selector(value) {
  return typeof value === 'string' && value.trim().length > 0 && value.length <= 160
    && !/[\r\n\u0000:]/.test(value);
}

export function validateRecipe(recipe) {
  assertKeys(recipe, ['kind', 'fields', 'items', 'card', 'next', 'max_pages'], 'recipe');
  if (['greenhouse', 'rss', 'jobposting'].includes(recipe.kind)) {
    assertKeys(recipe, ['kind'], 'recipe');
    return recipe;
  }
  if (!['json', 'html'].includes(recipe.kind)) throw new Error('Unknown portal recipe kind.');
  const html = recipe.kind === 'html';
  assertKeys(recipe, html ? ['kind', 'card', 'fields', 'next', 'max_pages'] : ['kind', 'items', 'fields', 'next', 'max_pages'], 'recipe');
  const valid = html ? selector : dottedPath;
  if (html ? !valid(recipe.card) : !(recipe.items === '$' || valid(recipe.items))) {
    throw new Error('A recipe needs a valid card selector or JSON collection path.');
  }
  assertKeys(recipe.fields, FIELDS, 'field mapping');
  if (!valid(recipe.fields.title) || !valid(recipe.fields.url) || !Object.values(recipe.fields).every(valid)) {
    throw new Error('Recipe field mappings must include valid title and URL fields.');
  }
  if (Object.hasOwn(recipe, 'next') && !valid(recipe.next)) throw new Error('Invalid next-page mapping.');
  if (Object.hasOwn(recipe, 'max_pages')
      && (!recipe.next || !Number.isInteger(recipe.max_pages) || recipe.max_pages < 1 || recipe.max_pages > 5)) {
    throw new Error('Page limits require next-page mapping and must be between 1 and 5.');
  }
  return recipe;
}

function validatePortal(portal) {
  assertKeys(portal, ['id', 'url', 'company', 'job_host', 'enabled', 'recipe', 'tested_at', 'sample_count'], 'portal');
  validatePortalId(portal.id);
  portalUrl(portal.url);
  if (typeof portal.enabled !== 'boolean') throw new Error('Each portal needs an enabled setting.');
  if (portal.company !== undefined && (typeof portal.company !== 'string' || !portal.company.trim()
      || portal.company.length > 160 || /[\r\n\u0000]/.test(portal.company))) throw new Error('Invalid portal company.');
  if (portal.job_host !== undefined) portalHost(portal.job_host);
  if (portal.recipe !== undefined) {
    validateRecipe(portal.recipe);
    if (!Number.isFinite(Date.parse(portal.tested_at)) || !Number.isInteger(portal.sample_count) || portal.sample_count < 1) {
      throw new Error('A saved recipe needs a successful listing sample.');
    }
  } else if (Object.hasOwn(portal, 'tested_at') || Object.hasOwn(portal, 'sample_count')) {
    throw new Error('Portal test metadata requires a saved recipe.');
  }
  return portal;
}

export function readPortalJson(file) {
  if (!fs.lstatSync(file).isFile() || fs.statSync(file).size > MAX_FILE_BYTES) {
    throw new Error('Portal configuration must be a regular JSON file up to 128 KiB.');
  }
  return JSON.parse(fs.readFileSync(file, 'utf8'));
}

export function loadPortalRecipes(root) {
  const file = assertWorkspacePath(root, path.join(root, PORTAL_CONFIG));
  if (!fs.existsSync(file)) return [];
  const config = readPortalJson(file);
  assertKeys(config, ['version', 'portals'], 'configuration');
  if (config.version !== 1 || !Array.isArray(config.portals) || config.portals.length > 30) {
    throw new Error('Portal configuration needs version 1 and at most 30 portals.');
  }
  const portals = config.portals.map(validatePortal);
  if (new Set(portals.map(portal => portal.id)).size !== portals.length) throw new Error('Duplicate portal ID.');
  return portals;
}

export function greenhouseEndpoint(board) {
  let token;
  if (['boards.greenhouse.io', 'job-boards.greenhouse.io'].includes(board.hostname)) {
    token = /^\/([A-Za-z0-9_-]+)\/?$/.exec(board.pathname)?.[1];
  } else if (board.hostname === 'boards-api.greenhouse.io') {
    token = /^\/v1\/boards\/([A-Za-z0-9_-]+)\/jobs\/?$/.exec(board.pathname)?.[1];
  }
  return token ? new URL(`https://boards-api.greenhouse.io/v1/boards/${token}/jobs`) : null;
}
