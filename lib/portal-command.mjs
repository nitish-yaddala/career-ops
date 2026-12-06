import path from 'node:path';
import { assertWorkspacePath } from './workspace-context.mjs';
import { acquireWorkspaceLock, atomicJson, objectHash } from './workspace-state.mjs';
import {
  loadPortalRecipes, PORTAL_CONFIG, portalHost, portalUrl, readPortalJson, validatePortalId, validateRecipe
} from './portal-config.mjs';
import { readPortalListings } from './portal-reader.mjs';

function flags(args, allowed) {
  const options = {};
  for (let index = 0; index < args.length; index += 2) {
    const [key, value] = args.slice(index, index + 2);
    if (!allowed.includes(key) || Object.hasOwn(options, key) || !value || value.startsWith('--')) {
      throw new Error(`Invalid portal option: ${key}`);
    }
    options[key] = value;
  }
  return options;
}

function updatePortals(context, update) {
  const lock = acquireWorkspaceLock(context);
  try {
    const portals = loadPortalRecipes(context.workspaceRoot);
    const result = update(portals);
    atomicJson(context.workspaceRoot, PORTAL_CONFIG, { version: 1, portals });
    return describe(result);
  } finally {
    lock.release();
  }
}

function describe(portal) {
  const { recipe, ...details } = portal;
  return { ...details, method: recipe?.kind ?? null, status: !portal.enabled ? 'disabled' : recipe ? 'ready' : 'manual' };
}

function byId(portals, id) {
  const result = portals.find(portal => portal.id === id);
  if (!result) throw new Error(`Unknown portal: ${id}`);
  return result;
}

function clearRecipe(portal) {
  delete portal.recipe;
  delete portal.sample_count;
  delete portal.tested_at;
}

function settings(options) {
  const result = {};
  if (options['--url']) result.url = portalUrl(options['--url']).href;
  if (options['--job-host']) result.job_host = portalHost(options['--job-host']);
  if (options['--company']) {
    const company = options['--company'].trim();
    if (!company || company.length > 160 || /[\r\n\u0000]/.test(company)) {
      throw new Error('Provide a company name of 1–160 characters.');
    }
    result.company = company;
  }
  return result;
}

export async function portalCommand(context, [action, id, ...rest]) {
  if (action === 'list') {
    if (id) throw new Error('Use portal list --profile PROFILE.');
    return { profile_id: context.profileId, portals: loadPortalRecipes(context.workspaceRoot).map(describe) };
  }
  const options = flags(rest, ['add', 'update'].includes(action) ? ['--url', '--company', '--job-host']
    : action === 'learn' ? ['--recipe'] : []);
  validatePortalId(id);
  if (action === 'add') {
    const values = settings(options);
    if (!values.url) throw new Error('Portal add requires a public --url.');
    return updatePortals(context, portals => {
      if (portals.length >= 30) throw new Error('This profile has reached its 30-portal limit.');
      if (portals.some(portal => portal.id === id || portal.url === values.url)) throw new Error('That portal ID or URL already exists.');
      const portal = { id, ...values, enabled: true };
      portals.push(portal);
      return portal;
    });
  }
  if (action === 'update') {
    const values = settings(options);
    if (!Object.keys(values).length) throw new Error('Portal update requires --url, --company, or --job-host.');
    return updatePortals(context, portals => {
      const portal = byId(portals, id);
      if (portals.some(other => other.id !== id && other.url === values.url)) throw new Error('That portal URL already exists.');
      if ((values.url && values.url !== portal.url) || (values.job_host && values.job_host !== portal.job_host)) {
        if (values.url && values.url !== portal.url) delete portal.job_host;
        clearRecipe(portal);
      }
      Object.assign(portal, values);
      return portal;
    });
  }
  if (['enable', 'disable', 'manual'].includes(action)) {
    return updatePortals(context, portals => {
      const portal = byId(portals, id);
      portal.enabled = action !== 'disable';
      if (action === 'manual') clearRecipe(portal);
      return portal;
    });
  }
  if (!['learn', 'test'].includes(action)) {
    throw new Error('Use portal add, update, learn, test, list, enable, disable or manual.');
  }
  const { workspaceRoot } = context;
  const portal = byId(loadPortalRecipes(workspaceRoot), id);
  const snapshot = objectHash(portal);
  const recipeFile = options['--recipe'] && assertWorkspacePath(workspaceRoot, path.resolve(workspaceRoot, options['--recipe']));
  const recipe = recipeFile ? validateRecipe(readPortalJson(recipeFile)) : portal.recipe;
  const { recipe: tested, jobs, pages, truncated } = await readPortalListings(portal, { recipe, learn: action === 'learn' });
  if (action === 'test') {
    return {
      ...describe(portal), sample_count: jobs.length, pages, truncated,
      sample: jobs.slice(0, 3)
    };
  }
  return updatePortals(context, portals => {
    const current = byId(portals, id);
    if (objectHash(current) !== snapshot) throw new Error('The portal changed while testing. Check its settings and learn again.');
    current.recipe = tested;
    current.tested_at = new Date().toISOString();
    current.sample_count = jobs.length;
    return current;
  });
}
