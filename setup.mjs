#!/usr/bin/env node
import { runtimeContext, lockRuntime } from './lib/runtime-context.mjs';

import {
  existsSync,
  mkdirSync,
  readFileSync,
  writeFileSync,
} from 'fs';
import { createInterface } from 'readline/promises';
import { dirname, join, resolve } from 'path';
import { fileURLToPath } from 'url';
import yaml from 'js-yaml';
import {
  getOnboardingStatus,
  readYamlFile,
  validateProfile,
} from './lib/config.mjs';
import {
  importResume,
  resumeImportTarget,
} from './onboard.mjs';

const ROOT = dirname(fileURLToPath(import.meta.url));
const WORK_MODES = new Set(['remote', 'hybrid', 'onsite', 'flexible']);
const PRESETS = new Set(['general', 'security']);
const HEADER_LOCATIONS = new Set(['candidate', 'target', 'omit']);
const EVIDENCE_VALUES = new Set([true, false, 'auto']);

function usage() {
  return `career-ops guided setup

Usage:
  npm run setup
  npm run setup -- --non-interactive --name "Candidate Name" \
    --roles "Role One,Role Two" --locations "City, Region;Remote" \
    --work-mode remote --preset general [options]

Options:
  --resume PATH                 Import MD/TXT or copy PDF/DOC/DOCX/RTF/ODT
  --profile PATH                Import an existing profile YAML as a base
  --email VALUE                 Optional contact email
  --phone VALUE                 Optional contact phone
  --linkedin VALUE              Optional LinkedIn URL
  --portfolio VALUE             Optional portfolio URL
  --github VALUE                Optional GitHub URL
  --pdf true|false              Request PDF artifacts
  --docx true|false             Request DOCX artifacts
  --cover-letter true|false     Request cover-letter artifacts
  --evidence auto|true|false    Control the optional evidence section
  --header-location VALUE       candidate, target, or omit
  --replace                     Replace existing core private configuration
  --non-interactive             Require deterministic command-line answers

Setup never asks for or stores portal credentials. Application submission
remains manual.`;
}

function commaList(value) {
  if (Array.isArray(value)) return value.map(item => item.trim()).filter(Boolean);
  if (typeof value !== 'string') return [];
  return value.split(',').map(item => item.trim()).filter(Boolean);
}

function locationList(value) {
  if (Array.isArray(value)) return value.map(item => item.trim()).filter(Boolean);
  if (typeof value !== 'string') return [];
  const separator = value.includes(';') ? ';' : ',';
  return value.split(separator).map(item => item.trim()).filter(Boolean);
}

function parseBoolean(value, label) {
  if (value === true || value === 'true') return true;
  if (value === false || value === 'false') return false;
  throw new Error(`${label} must be true or false.`);
}

function parseEvidence(value) {
  if (value === 'auto') return 'auto';
  return parseBoolean(value, '--evidence');
}

export function parseSetupArgs(argv) {
  const options = {
    nonInteractive: false,
    replace: false,
  };
  const valueOptions = new Map([
    ['--name', 'name'],
    ['--roles', 'roles'],
    ['--locations', 'locations'],
    ['--work-mode', 'workMode'],
    ['--preset', 'preset'],
    ['--email', 'email'],
    ['--phone', 'phone'],
    ['--linkedin', 'linkedin'],
    ['--portfolio', 'portfolio'],
    ['--github', 'github'],
    ['--resume', 'resume'],
    ['--profile', 'profile'],
    ['--profile-file', 'profile'],
    ['--pdf', 'pdf'],
    ['--docx', 'docx'],
    ['--cover-letter', 'coverLetter'],
    ['--evidence', 'evidence'],
    ['--header-location', 'headerLocation'],
  ]);

  for (let index = 0; index < argv.length; index++) {
    const arg = argv[index];
    if (arg === '--non-interactive') {
      options.nonInteractive = true;
      continue;
    }
    if (arg === '--replace') {
      options.replace = true;
      continue;
    }
    if (arg === '--help' || arg === '-h') {
      options.help = true;
      continue;
    }
    const key = valueOptions.get(arg);
    if (!key) throw new Error(`Unknown argument: ${arg}`);
    const value = argv[++index];
    if (value === undefined) throw new Error(`${arg} requires a value.`);
    options[key] = value;
  }

  if (options.roles !== undefined) options.roles = commaList(options.roles);
  if (options.locations !== undefined) options.locations = locationList(options.locations);
  if (options.pdf !== undefined) options.pdf = parseBoolean(options.pdf, '--pdf');
  if (options.docx !== undefined) options.docx = parseBoolean(options.docx, '--docx');
  if (options.coverLetter !== undefined) {
    options.coverLetter = parseBoolean(options.coverLetter, '--cover-letter');
  }
  if (options.evidence !== undefined) options.evidence = parseEvidence(options.evidence);
  return options;
}

function requireAllowed(value, allowed, label) {
  if (!allowed.has(value)) {
    throw new Error(`${label} must be one of: ${[...allowed].join(', ')}.`);
  }
  return value;
}

function readYaml(path, label) {
  if (!existsSync(path)) throw new Error(`${label} not found: ${path}`);
  const result = readYamlFile(path);
  if (result.error) throw new Error(`${label} YAML is invalid: ${result.error}`);
  if (!result.value || typeof result.value !== 'object' || Array.isArray(result.value)) {
    throw new Error(`${label} must be a YAML object.`);
  }
  return result.value;
}

function writeYaml(path, value) {
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(
    path,
    yaml.dump(value, {
      lineWidth: 100,
      noRefs: true,
      quotingType: '"',
    }),
    'utf8',
  );
}

function writeText(path, value) {
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(path, value, 'utf8');
}

function clone(value) {
  return structuredClone(value);
}

function currentRoles(profile) {
  return commaList(profile?.target_roles?.primary || []);
}

function currentLocations(profile) {
  return commaList(profile?.search_preferences?.target_locations || []);
}

function profileContact(profile, key) {
  const value = profile?.candidate?.[key];
  return typeof value === 'string' ? value.trim() : '';
}

async function askList(readline, label, defaults, parse = commaList) {
  const suffix = defaults.length > 0 ? ` [${defaults.join(', ')}]` : '';
  const answer = (await readline.question(`${label}${suffix}: `)).trim();
  return answer ? parse(answer) : defaults;
}

async function askValue(readline, label, defaultValue = '') {
  const suffix = defaultValue ? ` [${defaultValue}]` : '';
  const answer = (await readline.question(`${label}${suffix}: `)).trim();
  return answer || defaultValue;
}

async function askBoolean(readline, label, defaultValue) {
  const answer = (await readline.question(`${label} [${defaultValue ? 'Y/n' : 'y/N'}]: `))
    .trim()
    .toLocaleLowerCase();
  if (!answer) return defaultValue;
  if (['y', 'yes', 'true'].includes(answer)) return true;
  if (['n', 'no', 'false'].includes(answer)) return false;
  throw new Error(`${label} requires yes or no.`);
}

async function collectInteractive(options, templates, io) {
  const readline = createInterface({ input: io.input, output: io.output });
  try {
    const profilePath = options.profile
      ?? await askValue(readline, 'Existing profile YAML to import (optional)');
    const importedProfile = profilePath
      ? readYaml(resolve(profilePath), 'Profile import')
      : clone(templates.profile);
    const resume = options.resume
      ?? await askValue(readline, 'Master resume to import (optional)');

    const name = options.name
      ?? await askValue(readline, 'Candidate full name', profileContact(importedProfile, 'full_name'));
    const roles = options.roles
      ?? await askList(readline, 'Primary target roles, comma-separated', currentRoles(importedProfile));
    const locations = options.locations
      ?? await askList(
        readline,
        'Target locations (semicolon-separated when a location contains a comma)',
        currentLocations(importedProfile),
        locationList,
      );
    const workMode = options.workMode
      ?? await askValue(
        readline,
        'Work mode (remote, hybrid, onsite, flexible)',
        importedProfile?.search_preferences?.remote_policy || 'flexible',
      );
    const preset = options.preset
      ?? await askValue(readline, 'Search preset (general or security)', 'general');
    const email = options.email
      ?? await askValue(readline, 'Contact email (optional)', profileContact(importedProfile, 'email'));
    const phone = options.phone
      ?? await askValue(readline, 'Contact phone (optional)', profileContact(importedProfile, 'phone'));
    const linkedin = options.linkedin
      ?? await askValue(readline, 'LinkedIn URL (optional)', profileContact(importedProfile, 'linkedin'));
    const portfolio = options.portfolio
      ?? await askValue(
        readline,
        'Portfolio URL (optional)',
        profileContact(importedProfile, 'portfolio_url'),
      );
    const github = options.github
      ?? await askValue(readline, 'GitHub URL (optional)', profileContact(importedProfile, 'github'));
    const pdf = options.pdf
      ?? await askBoolean(readline, 'Generate PDF artifacts', templates.documents.artifacts.pdf);
    const docx = options.docx
      ?? await askBoolean(readline, 'Generate DOCX artifacts', templates.documents.artifacts.docx);
    const coverLetter = options.coverLetter
      ?? await askBoolean(
        readline,
        'Generate cover letters',
        templates.documents.artifacts.cover_letter,
      );
    const evidence = options.evidence
      ?? parseEvidence(
        await askValue(
          readline,
          'Evidence section (auto, true, false)',
          String(templates.documents.evidence.enabled),
        ),
      );
    const headerLocation = options.headerLocation
      ?? await askValue(
        readline,
        'Header location (candidate, target, omit)',
        templates.documents.presentation.header_location,
      );

    const confirmed = await askBoolean(
      readline,
      `Write private setup for ${roles.length} role(s) in ${locations.length} target location(s)`,
      true,
    );
    if (!confirmed) throw new Error('Setup cancelled before writing files.');

    return {
      ...options,
      profilePath,
      importedProfile,
      resume,
      name,
      roles,
      locations,
      workMode,
      preset,
      email,
      phone,
      linkedin,
      portfolio,
      github,
      pdf,
      docx,
      coverLetter,
      evidence,
      headerLocation,
    };
  } finally {
    readline.close();
  }
}

function collectNonInteractive(options, templates) {
  const importedProfile = options.profile
    ? readYaml(resolve(options.profile), 'Profile import')
    : clone(templates.profile);
  const answers = {
    ...options,
    importedProfile,
    name: options.name ?? profileContact(importedProfile, 'full_name'),
    roles: options.roles ?? currentRoles(importedProfile),
    locations: options.locations ?? currentLocations(importedProfile),
    workMode: options.workMode ?? importedProfile?.search_preferences?.remote_policy,
    preset: options.preset ?? 'general',
    email: options.email ?? profileContact(importedProfile, 'email'),
    phone: options.phone ?? profileContact(importedProfile, 'phone'),
    linkedin: options.linkedin ?? profileContact(importedProfile, 'linkedin'),
    portfolio: options.portfolio ?? profileContact(importedProfile, 'portfolio_url'),
    github: options.github ?? profileContact(importedProfile, 'github'),
    pdf: options.pdf ?? templates.documents.artifacts.pdf,
    docx: options.docx ?? templates.documents.artifacts.docx,
    coverLetter: options.coverLetter ?? templates.documents.artifacts.cover_letter,
    evidence: options.evidence ?? templates.documents.evidence.enabled,
    headerLocation: options.headerLocation ?? templates.documents.presentation.header_location,
  };

  const missing = [];
  if (!answers.name?.trim()) missing.push('--name or a profile with candidate.full_name');
  if (answers.roles.length === 0) missing.push('--roles or a profile with target_roles.primary');
  if (answers.locations.length === 0) {
    missing.push('--locations or a profile with search_preferences.target_locations');
  }
  if (!answers.workMode) missing.push('--work-mode or a profile with search_preferences.remote_policy');
  if (missing.length > 0) {
    throw new Error(`Non-interactive setup requires ${missing.join(', ')}.`);
  }
  return answers;
}

function validateAnswers(answers) {
  requireAllowed(answers.workMode, WORK_MODES, 'Work mode');
  requireAllowed(answers.preset, PRESETS, 'Preset');
  requireAllowed(answers.headerLocation, HEADER_LOCATIONS, 'Header location');
  requireAllowed(answers.evidence, EVIDENCE_VALUES, 'Evidence setting');
}

export function buildProfile(template, importedProfile, answers) {
  const profile = clone(importedProfile || template);
  profile.schema_version = template.schema_version;
  profile.candidate = {
    ...(profile.candidate || {}),
    full_name: answers.name.trim(),
    email: answers.email?.trim() || '',
    phone: answers.phone?.trim() || '',
    linkedin: answers.linkedin?.trim() || '',
    portfolio_url: answers.portfolio?.trim() || '',
    github: answers.github?.trim() || '',
  };
  profile.target_roles = {
    ...(profile.target_roles || {}),
    primary: answers.roles,
  };
  profile.search_preferences = {
    ...(profile.search_preferences || {}),
    remote_policy: answers.workMode,
    target_locations: answers.locations,
  };
  return profile;
}

export function buildDocuments(template, answers) {
  const documents = clone(template);
  documents.artifacts = {
    pdf: answers.pdf,
    docx: answers.docx,
    cover_letter: answers.coverLetter,
  };
  documents.evidence = {
    ...documents.evidence,
    enabled: answers.evidence,
  };
  documents.presentation = {
    ...documents.presentation,
    header_location: answers.headerLocation,
  };
  return documents;
}

export function buildJobScan(template, answers) {
  const jobScan = clone(template);
  jobScan.search = {
    ...jobScan.search,
    queries: answers.roles,
    locations: answers.locations,
    workplace_types: answers.workMode === 'flexible'
      ? ['remote', 'hybrid', 'onsite']
      : [answers.workMode],
  };
  jobScan.title_filter = {
    ...jobScan.title_filter,
    positive: answers.roles,
  };
  return jobScan;
}

function buildPortals(template, answers) {
  const portals = clone(template);
  const roleQuery = answers.roles
    .map(role => `"${role.replaceAll('"', '')}"`)
    .join(' OR ');
  const locationQuery = answers.locations
    .map(location => `"${location.replaceAll('"', '')}"`)
    .join(' OR ');
  portals.title_filter = {
    ...portals.title_filter,
    positive: answers.roles,
  };
  portals.search_queries = [{
    name: 'Confirmed target roles and locations',
    portal: 'general',
    query: [roleQuery && `(${roleQuery})`, locationQuery && `(${locationQuery})`]
      .filter(Boolean)
      .join(' '),
    enabled: true,
  }];
  return portals;
}

function buildProfileContext(profile) {
  const roles = profile.target_roles.primary.map(role => `- ${role}`).join('\n');
  const locations = profile.search_preferences.target_locations.join(', ');
  return `# Candidate Role Profile

This private file contains only confirmed search direction. Shared scoring,
writing, layout, evidence, and verification rules remain in the system layer.

## Confirmed target roles

${roles}

## Search preferences

- Work mode: ${profile.search_preferences.remote_policy}
- Target locations: ${locations}

## Evidence boundary

Use only facts supported by \`cv.md\`, \`article-digest.md\`, or direct candidate
confirmation. Do not infer credentials, metrics, employers, or work authority.
`;
}

function targetState(root, resume) {
  const targets = [
    'config/profile.yml',
    'config/documents.yml',
    'config/job-scan.yml',
    'portals.yml',
    'modes/_profile.md',
  ].map(path => ({ path, absolute: join(root, path) }));

  if (resume) {
    const imported = resumeImportTarget(root, resume);
    targets.push({
      path: imported.label,
      absolute: imported.target,
      resume: imported,
    });
  }
  return targets;
}

function writeCore(path, content, label, changes) {
  const existed = existsSync(path);
  if (typeof content === 'string') writeText(path, content);
  else writeYaml(path, content);
  changes[existed ? 'replaced' : 'created'].push(label);
}

function copyTemplateIfMissing(source, target, label, changes) {
  if (existsSync(target)) {
    changes.kept.push(label);
    return;
  }
  writeText(target, readFileSync(source, 'utf8'));
  changes.created.push(label);
}

function writeIfMissing(path, content, label, changes) {
  if (existsSync(path)) {
    changes.kept.push(label);
    return;
  }
  writeText(path, content);
  changes.created.push(label);
}

function unique(values) {
  return [...new Set(values.filter(Boolean))];
}

function printResult(result, emit) {
  emit('career-ops setup complete.');
  emit('Readiness:');
  emit(`- Search workflows: ${result.status.scan_ready ? 'ready' : 'not ready'}`);
  emit(`- Document generation: ${result.status.document_ready ? 'ready' : 'not ready'}`);
  if (result.changes.created.length > 0) {
    emit(`Created: ${result.changes.created.join(', ')}`);
  }
  if (result.changes.replaced.length > 0) {
    emit(`Replaced: ${result.changes.replaced.join(', ')}`);
  }
  if (result.changes.kept.length > 0) {
    emit(`Kept existing: ${result.changes.kept.join(', ')}`);
  }
  emit('Remaining actions:');
  if (result.remaining_actions.length === 0) {
    emit('- None.');
  } else {
    result.remaining_actions.forEach(action => emit(`- ${action}`));
  }
  emit('Application submission remains manual. Portal credentials were not collected.');
}

export async function runSetup(
  options,
  {
    root = ROOT,
    systemRoot = ROOT,
    input = process.stdin,
    output = process.stdout,
    emit = line => console.log(line),
  } = {},
) {
  const projectRoot = resolve(root);
  const templates = {
    profile: readYaml(join(systemRoot, 'config', 'profile.template.yml'), 'Profile template'),
    documents: readYaml(
      join(systemRoot, 'config', 'documents.template.yml'),
      'Documents template',
    ),
    portals: readYaml(join(systemRoot, 'templates', 'portals.template.yml'), 'Portals template'),
  };
  const answers = options.nonInteractive
    ? collectNonInteractive(options, templates)
    : await collectInteractive(options, templates, { input, output });
  validateAnswers(answers);

  const profile = buildProfile(templates.profile, answers.importedProfile, answers);
  const profileValidation = validateProfile(profile);
  if (!profileValidation.valid) {
    throw new Error(`Profile is incomplete: ${profileValidation.errors.join(' ')}`);
  }
  const documents = buildDocuments(templates.documents, answers);
  const jobScanSource = answers.preset === 'security'
    ? join(systemRoot, 'presets', 'security.yml')
    : join(systemRoot, 'templates', 'job-scan.template.yml');
  const jobScan = buildJobScan(readYaml(jobScanSource, 'Job-scan preset'), answers);
  const portals = buildPortals(templates.portals, answers);
  const targets = targetState(projectRoot, answers.resume);
  const conflicts = targets.filter(target => existsSync(target.absolute));
  if (conflicts.length > 0 && !answers.replace) {
    throw new Error(
      `Refusing to overwrite existing private files: ${conflicts.map(item => item.path).join(', ')}. Re-run with --replace after reviewing them.`,
    );
  }

  const changes = {
    created: [],
    replaced: [],
    kept: [],
    actions_required: [],
  };
  for (const dir of [
    'config',
    'inputs',
    'data',
    'reports',
    'output',
    'jds',
    'interview-prep',
    'batch/tracker-additions',
    'modes',
  ]) {
    mkdirSync(join(projectRoot, dir), { recursive: true });
  }

  writeCore(join(projectRoot, 'config', 'profile.yml'), profile, 'config/profile.yml', changes);
  writeCore(
    join(projectRoot, 'config', 'documents.yml'),
    documents,
    'config/documents.yml',
    changes,
  );
  writeCore(
    join(projectRoot, 'config', 'job-scan.yml'),
    jobScan,
    'config/job-scan.yml',
    changes,
  );
  writeCore(join(projectRoot, 'portals.yml'), portals, 'portals.yml', changes);
  writeCore(
    join(projectRoot, 'modes', '_profile.md'),
    buildProfileContext(profile),
    'modes/_profile.md',
    changes,
  );

  copyTemplateIfMissing(
    join(systemRoot, 'templates', 'evidence-library.example.md'),
    join(projectRoot, 'article-digest.md'),
    'article-digest.md',
    changes,
  );
  copyTemplateIfMissing(
    join(systemRoot, 'templates', 'story-bank.example.md'),
    join(projectRoot, 'interview-prep', 'story-bank.md'),
    'interview-prep/story-bank.md',
    changes,
  );
  writeIfMissing(
    join(projectRoot, 'data', 'applications.md'),
    '# Applications Tracker\n\n| # | Date | Company | Role | Score | Status | PDF | Report | Notes |\n|---|------|---------|------|-------|--------|-----|--------|-------|\n',
    'data/applications.md',
    changes,
  );
  writeIfMissing(
    join(projectRoot, 'data', 'pipeline.md'),
    '# Job Pipeline\n\n## Pendientes\n\n## Procesadas\n',
    'data/pipeline.md',
    changes,
  );

  if (answers.resume) {
    importResume(answers.resume, changes, projectRoot, { replace: answers.replace });
  }

  const status = getOnboardingStatus(projectRoot);
  const remainingActions = unique([
    ...changes.actions_required,
    ...status.errors,
    ...status.document_errors,
  ]);
  const result = {
    status,
    changes,
    remaining_actions: remainingActions,
  };
  printResult(result, emit);
  return result;
}

async function main() {
  const runtime = runtimeContext(import.meta.url, {setup:true});
  const options = parseSetupArgs(runtime.args);
  if (options.help) {
    console.log(usage());
    return;
  }
  lockRuntime(runtime);
  await runSetup(options, {root:runtime.workspaceRoot,systemRoot:runtime.engineRoot});
}

if (resolve(process.argv[1] || '') === fileURLToPath(import.meta.url)) {
  main().catch(error => {
    console.error(`setup.mjs failed: ${error.message}`);
    process.exit(1);
  });
}
