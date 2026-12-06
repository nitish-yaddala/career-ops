import { existsSync } from 'fs';
import { join, resolve } from 'path';
import { assertWorkspacePath } from './workspace-context.mjs';
import { loadPortalRecipes } from './portal-config.mjs';
import {
  readYamlFile,
  validateJobScan,
  validatePortals,
  validateProfile,
} from './config.mjs';

export const SCANNER_REGISTRY = Object.freeze({
  ats_companies: {
    label: 'Configured company ATS APIs',
    script: 'scan.mjs',
    category: 'general',
  },
  linkedin: {
    label: 'LinkedIn public jobs API',
    script: 'linkedin-scan.mjs',
    category: 'general',
    browser_fallback: true,
  },
  hiringcafe: {
    label: 'HiringCafe',
    script: 'hiringcafe-scan.mjs',
    category: 'general',
    browser_fallback: true,
  },
  builtin_security: {
    label: 'Built In security categories',
    script: 'builtin-scan.mjs',
    category: 'security',
  },
  dice_security: {
    label: 'Dice security searches',
    script: 'dice-scan.mjs',
    category: 'security',
  },
  hn_security: {
    label: 'Hacker News security roles',
    script: 'hn-hiring-scan.mjs',
    category: 'security',
  },
  yc_security: {
    label: 'Y Combinator security roles',
    script: 'yc-scan.mjs',
    category: 'security',
  },
  remotive_security: {
    label: 'Remotive security roles',
    script: 'remotive-scan.mjs',
    category: 'security',
  },
  htb_jobs: {
    label: 'Hack The Box Jobs',
    script: 'htb-jobs-scan.mjs',
    category: 'security',
    browser_fallback: true,
  },
  isecjobs: {
    label: 'iSecJobs',
    script: 'isecjobs-scan.mjs',
    category: 'security',
  },
  aboutdfir: {
    label: 'AboutDFIR Jobs',
    script: 'aboutdfir-scan.mjs',
    category: 'security',
  },
  allegiscyber: {
    label: 'AllegisCyber portfolio',
    script: 'allegiscyber-scan.mjs',
    category: 'security',
    browser_fallback: true,
  },
  jobicy_security: {
    label: 'Jobicy security roles',
    script: 'jobicy-scan.mjs',
    category: 'security',
  },
  remoteok_security: {
    label: 'Remote OK security roles',
    script: 'remoteok-scan.mjs',
    category: 'security',
  },
  weworkremotely_security: {
    label: 'We Work Remotely security roles',
    script: 'weworkremotely-scan.mjs',
    category: 'security',
  },
  staffing_security: {
    label: 'Security staffing companies',
    script: 'staffing-scanner.mjs',
    category: 'security',
    browser_fallback: true,
  },
  jobbank_ca: {
    label: 'Job Bank Canada',
    script: 'jobbank-scan.mjs',
    category: 'regional',
    regions: ['canada'],
  },
  workbc: {
    label: 'WorkBC',
    script: 'workbc-scan.mjs',
    category: 'regional',
    regions: ['canada', 'british columbia', 'bc'],
  },
  ontario_jobs: {
    label: 'Ontario public service jobs',
    script: 'ontario-scan.mjs',
    category: 'regional',
    regions: ['canada', 'ontario', 'on'],
    browser_fallback: true,
  },
  saskatchewan_jobs: {
    label: 'Saskatchewan jobs',
    script: 'sask-scan.mjs',
    category: 'regional',
    regions: ['canada', 'saskatchewan', 'sk'],
  },
  new_brunswick_jobs: {
    label: 'New Brunswick jobs',
    script: 'nb-scan.mjs',
    category: 'regional',
    regions: ['canada', 'new brunswick', 'nb'],
  },
  newfoundland_labrador_jobs: {
    label: 'Newfoundland and Labrador jobs',
    script: 'nl-scan.mjs',
    category: 'regional',
    regions: ['canada', 'newfoundland', 'labrador', 'nl'],
    browser_fallback: true,
  },
  pei_jobs: {
    label: 'Prince Edward Island jobs',
    script: 'pei-scan.mjs',
    category: 'regional',
    regions: ['canada', 'prince edward island', 'pei'],
    browser_fallback: true,
  },
  quebec_jobs: {
    label: 'Quebec jobs',
    script: 'qc-scan.mjs',
    category: 'regional',
    regions: ['canada', 'quebec', 'qc'],
    browser_fallback: true,
  },
  alberta_jobs: {
    label: 'Alberta jobs',
    script: 'alberta-scan.mjs',
    category: 'regional',
    regions: ['canada', 'alberta', 'ab'],
  },
  manitoba_jobs: {
    label: 'Manitoba jobs',
    script: 'manitoba-scan.mjs',
    category: 'regional',
    regions: ['canada', 'manitoba', 'mb'],
  },
  nova_scotia_jobs: {
    label: 'Nova Scotia jobs',
    script: 'nova-scotia-scan.mjs',
    category: 'regional',
    regions: ['canada', 'nova scotia', 'ns'],
  },
});

export const MANUAL_SOURCE_REGISTRY = Object.freeze({
  indeed: { label: 'Indeed' },
  glassdoor: { label: 'Glassdoor' },
  google_jobs: { label: 'Google Jobs' },
});

function requiredYaml(path, label, validator) {
  if (!existsSync(path)) {
    throw new Error(`${label} is missing: ${path}`);
  }
  const { value, error } = readYamlFile(path);
  if (error) throw new Error(`${label} YAML is invalid: ${error}`);
  const validation = validator(value);
  if (!validation.valid) {
    throw new Error(`${label} is incomplete: ${validation.errors.join(' ')}`);
  }
  return value;
}

function strings(value) {
  return Array.isArray(value)
    ? value.map(item => String(item).trim()).filter(Boolean)
    : [];
}

function unique(values) {
  return [...new Set(values)];
}

function targetLocations(profile, config) {
  const configured = strings(config.search?.locations);
  if (configured.length > 0) return configured;

  const preferred = strings(profile.search_preferences?.target_locations);
  if (preferred.length > 0) return preferred;

  return unique([
    profile.candidate?.location,
    profile.location?.city,
    profile.location?.country,
  ].filter(Boolean).map(value => String(value).trim()));
}

function targetQueries(profile, config) {
  const configured = strings(config.search?.queries);
  return configured.length > 0
    ? configured
    : strings(profile.target_roles?.primary);
}

function resolvedTitleFilter(profile, portals, config) {
  const configuredPositive = strings(config.title_filter?.positive);
  const portalPositive = strings(portals.title_filter?.positive);
  const positive = configuredPositive.length > 0
    ? configuredPositive
    : portalPositive.length > 0
      ? portalPositive
      : strings(profile.target_roles?.primary);

  return {
    positive,
    negative: unique([
      ...strings(portals.title_filter?.negative),
      ...strings(config.title_filter?.negative),
    ]),
    negative_seniority: strings(config.title_filter?.negative_seniority),
  };
}

function matchesRegion(locations, regions) {
  if (!Array.isArray(regions) || regions.length === 0) return false;
  const normalizedLocations = locations.map(location => location.toLowerCase());
  return normalizedLocations.some(location =>
    regions.some(region =>
      location === region
      || location.includes(region)
      || region.includes(location),
    ),
  );
}

function scannerEnabled(source, scanner, locations) {
  if (source.enabled === true) return true;
  if (source.enabled === 'auto') return matchesRegion(locations, scanner.regions);
  return false;
}

function buildSearches(queries, locations, config) {
  const workplaceTypes = strings(config.search?.workplace_types);
  const places = locations.length > 0 ? locations : [''];
  const max = Number(config.scan?.max_queries_per_source) || 12;
  const requestedTypes = workplaceTypes.length > 0 ? workplaceTypes : ['any'];
  const types = queries.length * places.length * requestedTypes.length <= max
    ? requestedTypes
    : ['any'];
  const fwt = { onsite: '1', remote: '2', hybrid: '3', any: null };
  const searches = [];

  for (const query of queries) {
    for (const location of places) {
      for (const workplaceType of types) {
        searches.push({
          label: [location || 'Any location', query, workplaceType].join(' - '),
          keywords: query,
          query,
          location,
          country: location,
          workplace_type: workplaceType,
          fWT: fwt[workplaceType] ?? null,
          cap: 'specific',
        });
        if (searches.length >= max) return searches;
      }
    }
  }
  return searches;
}

function manualLinks(manualSources, queries, locations, maxPerSource) {
  const places = locations.length > 0 ? locations : [''];
  const links = [];

  for (const source of manualSources) {
    if (source.enabled === false) continue;
    const definition = MANUAL_SOURCE_REGISTRY[source.id];
    if (!definition) continue;
    for (const query of queries) {
      for (const location of places) {
        const combined = [query, location].filter(Boolean).join(' ');
        let url;
        if (source.id === 'indeed') {
          url = `https://www.indeed.com/jobs?q=${encodeURIComponent(query)}&l=${encodeURIComponent(location)}`;
        } else if (source.id === 'glassdoor') {
          url = `https://www.glassdoor.com/Job/jobs.htm?sc.keyword=${encodeURIComponent(combined)}`;
        } else {
          url = `https://www.google.com/search?q=${encodeURIComponent(`${combined} jobs`)}&ibp=htl;jobs`;
        }
        links.push({
          source: source.id,
          label: definition.label,
          query,
          location,
          url,
        });
        const sourceCount = links.filter(link => link.source === source.id).length;
        if (sourceCount >= maxPerSource) break;
      }
      const sourceCount = links.filter(link => link.source === source.id).length;
      if (sourceCount >= maxPerSource) break;
    }
  }
  return links;
}

export function resolveJobScanConfig(root, configPath = join(root, 'config', 'job-scan.yml')) {
  if (existsSync(join(root,'workspace.json'))) assertWorkspacePath(root,resolve(configPath));
  const profile = requiredYaml(
    join(root, 'config', 'profile.yml'),
    'Candidate profile',
    validateProfile,
  );
  const portals = requiredYaml(join(root, 'portals.yml'), 'Portal configuration', validatePortals);
  const config = requiredYaml(resolve(configPath), 'Job-scan configuration', validateJobScan);
  const locations = targetLocations(profile, config);
  const queries = targetQueries(profile, config);
  const titleFilter = resolvedTitleFilter(profile, portals, config);

  if (queries.length === 0) {
    throw new Error('No job-scan query is configured and the profile has no primary target role.');
  }
  if (titleFilter.positive.length === 0) {
    throw new Error('No positive title filter is configured.');
  }

  const unknownSources = [];
  const scanners = [];
  const excluded = new Set(strings(profile.search_preferences?.portal_preferences?.excluded).map(s=>s.toLowerCase()));
  for (const source of config.sources || []) {
    const scanner = SCANNER_REGISTRY[source.id];
    if (!scanner) {
      unknownSources.push(source.id);
      continue;
    }
    scanners.push({
      id: source.id,
      ...scanner,
      enabled: ![source.id, source.id.replace(/_security$/,''), scanner.script.replace(/-scan(?:ner)?\.mjs$/,''), ...(source.id==='ats_companies'?['company_careers']:[])].some(id=>excluded.has(id))
        && scannerEnabled(source, scanner, locations),
      configured: source.enabled,
    });
  }
  if (unknownSources.length > 0) {
    throw new Error(`Unknown scanner IDs: ${unknownSources.join(', ')}`);
  }

  const unknownManualSources = (config.manual_sources || [])
    .map(source => source.id)
    .filter(id => !MANUAL_SOURCE_REGISTRY[id]);
  if (unknownManualSources.length > 0) {
    throw new Error(`Unknown manual source IDs: ${unknownManualSources.join(', ')}`);
  }

  const searches = buildSearches(queries, locations, config);
  const links = manualLinks(
    (config.manual_sources || []).filter(source=>!excluded.has(source.id)),
    queries,
    locations,
    Number(config.scan?.max_queries_per_source) || 12,
  );
  for (const portal of loadPortalRecipes(root)) {
    const id = `portal-${portal.id}`;
    const enabled = portal.enabled && !excluded.has(id);
    if (portal.recipe) {
      scanners.push({ id, label: portal.company || portal.id, category: 'custom', enabled, portal });
    } else if (enabled) {
      links.push({ source: id, label: portal.company || portal.id, query: 'Manual portal', location: '', url: portal.url });
    }
  }
  if (!scanners.some(scanner => scanner.enabled) && links.length === 0) {
    throw new Error('No scanner or manual source is enabled for the configured locations.');
  }
  return {
    config,
    config_path: resolve(configPath),
    profile,
    portals,
    queries,
    locations,
    title_filter: titleFilter,
    company_blocklist: strings(config.company_blocklist),
    excluded_portals: [...excluded],
    searches,
    scanners,
    manual_links: links,
  };
}

export function scannerEnvironment(resolved) {
  return {
    JOB_SCAN_ACTIVE: '1',
    JOB_SCAN_SEARCHES_JSON: JSON.stringify(resolved.searches),
    JOB_SCAN_TITLE_FILTER_JSON: JSON.stringify(resolved.title_filter),
    JOB_SCAN_COMPANY_BLOCKLIST_JSON: JSON.stringify(resolved.company_blocklist),
    JOB_SCAN_DAYS: String(resolved.config.scan?.days || 7),
    JOB_SCAN_CONFIG_PATH: resolved.config_path,
  };
}
