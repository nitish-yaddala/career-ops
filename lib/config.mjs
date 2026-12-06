import { getMasterResumeStatus } from './master-resume.mjs';
import { existsSync, readFileSync, readdirSync, statSync } from 'fs';
import { join } from 'path';
import {
  assessDocumentReadiness,
  readYamlFile,
  validateDocumentsConfig,
  validateProfile,
} from './candidate-config.mjs';

const INCOMPLETE_PROFILE_MARKER = '<!-- onboarding: incomplete -->';

function isObject(value) {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function isNonEmptyString(value) {
  return typeof value === 'string' && value.trim().length > 0;
}

function nonEmptyStrings(value) {
  return Array.isArray(value) && value.some(isNonEmptyString);
}

function isEnabled(item) {
  return isObject(item) && item.enabled !== false;
}

export function validatePortals(portals) {
  const errors = [];
  const warnings = [];

  if (!isObject(portals)) {
    return { valid: false, errors: ['Portals configuration must be a YAML object.'], warnings };
  }

  const titleFilter = isObject(portals.title_filter) ? portals.title_filter : {};
  if (!nonEmptyStrings(titleFilter.positive)) {
    errors.push('title_filter.positive must contain target-role keywords.');
  }

  const enabledQueries = Array.isArray(portals.search_queries)
    ? portals.search_queries.filter(item => isEnabled(item) && isNonEmptyString(item.query))
    : [];
  const enabledCompanies = Array.isArray(portals.tracked_companies)
    ? portals.tracked_companies.filter(
        item => isEnabled(item) && isNonEmptyString(item.name) && isNonEmptyString(item.careers_url),
      )
    : [];
  const enabledSources = Object.values(portals.source_preferences || {})
    .flatMap(group => Array.isArray(group) ? group : [])
    .filter(isEnabled);

  if (enabledQueries.length === 0 && enabledCompanies.length === 0 && enabledSources.length === 0) {
    errors.push('Enable at least one portal source, concrete search query, or tracked company.');
  }

  if (enabledQueries.length === 0) {
    warnings.push('No broad portal search query is enabled.');
  }
  if (enabledCompanies.length === 0) {
    warnings.push('No direct company career page is enabled.');
  }

  return {
    valid: errors.length === 0,
    errors,
    warnings,
    counts: {
      enabled_sources: enabledSources.length,
      enabled_queries: enabledQueries.length,
      enabled_companies: enabledCompanies.length,
    },
  };
}

export function validateJobScan(config) {
  const errors = [];
  const warnings = [];

  if (!isObject(config)) {
    return { valid: false, errors: ['Job-scan configuration must be a YAML object.'], warnings };
  }

  if (!isNonEmptyString(config.preset)) {
    errors.push('preset must be general or security.');
  } else if (!['general', 'security'].includes(config.preset)) {
    errors.push('preset must be general or security.');
  }

  const sources = Array.isArray(config.sources) ? config.sources : [];
  const manualSources = Array.isArray(config.manual_sources) ? config.manual_sources : [];
  if (sources.length === 0 && manualSources.length === 0) {
    errors.push('Configure at least one automated or manual source.');
  }

  const seen = new Set();
  for (const source of [...sources, ...manualSources]) {
    if (!isObject(source) || !isNonEmptyString(source.id)) {
      errors.push('Every source must have an id.');
      continue;
    }
    for (const source of manualSources) {
      if (source?.enabled === 'auto') {
        errors.push(`Manual source ${source.id} enabled must be true or false.`);
      }
    }
    if (seen.has(source.id)) errors.push(`Duplicate source id: ${source.id}.`);
    seen.add(source.id);
    if (![true, false, 'auto'].includes(source.enabled)) {
      errors.push(`Source ${source.id} enabled must be true, false, or auto.`);
    }
    if ('command' in source || 'script' in source || 'args' in source) {
      errors.push(`Source ${source.id} cannot configure commands, scripts, or arguments.`);
    }
  }

  const days = Number(config.scan?.days);
  if (!Number.isInteger(days) || days < 1 || days > 30) {
    errors.push('scan.days must be an integer from 1 through 30.');
  }
  const maxQueries = Number(config.scan?.max_queries_per_source);
  if (!Number.isInteger(maxQueries) || maxQueries < 1 || maxQueries > 50) {
    errors.push('scan.max_queries_per_source must be an integer from 1 through 50.');
  }

  const workplaceTypes = Array.isArray(config.search?.workplace_types)
    ? config.search.workplace_types
    : [];
  const allowedWorkplaceTypes = new Set(['remote', 'hybrid', 'onsite', 'any']);
  if (workplaceTypes.some(value => !allowedWorkplaceTypes.has(value))) {
    errors.push('search.workplace_types contains an unsupported value.');
  }

  const afterScan = config.pipeline?.after_scan;
  if (!['discovery_only', 'career_ops', 'project'].includes(afterScan)) {
    errors.push('pipeline.after_scan must be discovery_only, career_ops, or project.');
  }
  if (config.pipeline?.application_submission !== 'manual') {
    errors.push('pipeline.application_submission must remain manual.');
  }

  return { valid: errors.length === 0, errors, warnings };
}

function inspectYaml(path, validator) {
  if (!existsSync(path)) {
    return { present: false, valid: false, errors: ['File is missing.'], warnings: [] };
  }

  const { value, error } = readYamlFile(path);
  if (error) {
    return { present: true, valid: false, errors: [`Invalid YAML: ${error}`], warnings: [] };
  }

  return { present: true, ...validator(value) };
}

function inspectResume(root) {
  const cvPath = join(root, 'cv.md');
  const importedDir = join(root, 'inputs');
  const imported = existsSync(importedDir)
    ? readdirSync(importedDir).filter(name => /^master-resume\./i.test(name))
    : [];

  if (!existsSync(cvPath)) {
    return {
      present: false,
      valid: false,
      imported_source: imported.length > 0,
      errors: imported.length > 0
        ? ['A master resume was imported but still needs conversion to cv.md.']
        : ['cv.md is missing. Import or provide a master resume.'],
      warnings: [],
    };
  }

  const size = statSync(cvPath).size;
  return {
    present: true,
    valid: size >= 100,
    imported_source: imported.length > 0,
    errors: size >= 100 ? [] : ['cv.md is too short to be a reliable master resume.'],
    warnings: [],
  };
}

function inspectProfileContext(root) {
  const path = join(root, 'modes', '_profile.md');
  if (!existsSync(path)) {
    return { present: false, valid: false, errors: ['modes/_profile.md is missing.'], warnings: [] };
  }

  const content = readFileSync(path, 'utf8');
  const valid = content.trim().length >= 100 && !content.includes(INCOMPLETE_PROFILE_MARKER);
  return {
    present: true,
    valid,
    errors: valid ? [] : ['modes/_profile.md has not been generated from the confirmed profile.'],
    warnings: [],
  };
}

function inspectDocumentReadiness(root) {
  const profilePath = join(root, 'config', 'profile.yml');
  const documentsPath = join(root, 'config', 'documents.yml');
  if (!existsSync(profilePath) || !existsSync(documentsPath)) {
    return {
      present: false,
      valid: false,
      blocking: false,
      errors: ['Complete config/profile.yml and config/documents.yml first.'],
      warnings: [],
    };
  }

  const profile = readYamlFile(profilePath);
  const documents = readYamlFile(documentsPath);
  if (profile.error || documents.error) {
    return {
      present: true,
      valid: false,
      blocking: false,
      errors: ['Fix invalid profile or document YAML before generating application documents.'],
      warnings: [],
    };
  }

  return {
    present: true,
    blocking: false,
    ...assessDocumentReadiness(profile.value, documents.value, { root }),
  };
}

export function getOnboardingStatus(root) {
  const master = getMasterResumeStatus(root);
  const components = {
    master: {present:master.mode==='legacy'||existsSync(join(root,'master-resume.yml')),valid:master.ready,errors:master.errors,warnings:master.warnings},
    resume: inspectResume(root),
    profile: inspectYaml(join(root, 'config', 'profile.yml'), validateProfile),
    documents: inspectYaml(
      join(root, 'config', 'documents.yml'),
      validateDocumentsConfig,
    ),
    document_readiness: inspectDocumentReadiness(root),
    profile_context: inspectProfileContext(root),
    portals: inspectYaml(join(root, 'portals.yml'), validatePortals),
    job_scan: inspectYaml(join(root, 'config', 'job-scan.yml'), validateJobScan),
  };

  const blockingComponents = Object.values(components).filter(component => component.blocking !== false);
  const ready = blockingComponents.every(component => component.valid);
  const scanReady = ['profile','portals','job_scan'].every(name=>components[name].valid);
  const documentReady = components.document_readiness.valid && components.resume.valid && master.ready;
  const errors = [];
  const warnings = [];

  for (const [name, component] of Object.entries(components)) {
    if (component.blocking === false) {
      warnings.push(...component.errors.map(message => `${name}: ${message}`));
    } else {
      errors.push(...component.errors.map(message => `${name}: ${message}`));
    }
    warnings.push(...component.warnings.map(message => `${name}: ${message}`));
  }

  return {
    ready,
    scan_ready: scanReady,
    master,
    document_ready: documentReady,
    components,
    errors,
    document_errors: components.document_readiness.errors,
    warnings,
  };
}

export {
  INCOMPLETE_PROFILE_MARKER,
  readYamlFile,
  validateDocumentsConfig,
  validateProfile,
};
