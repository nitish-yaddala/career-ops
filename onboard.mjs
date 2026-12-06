#!/usr/bin/env node
import { runtimeContext, lockRuntime } from './lib/runtime-context.mjs';

import {
  copyFileSync,
  existsSync,
  mkdirSync,
  rmSync,
  writeFileSync,
} from 'fs';
import { dirname, extname, join, resolve } from 'path';
import { fileURLToPath } from 'url';
import {
  getOnboardingStatus,
  readYamlFile,
  validatePortals,
  validateProfile,
} from './lib/config.mjs';

const ROOT = dirname(fileURLToPath(import.meta.url));
const SUPPORTED_TEXT_RESUMES = new Set(['.md', '.txt']);
const SUPPORTED_IMPORT_RESUMES = new Set(['.pdf', '.doc', '.docx', '.rtf', '.odt']);

function usage() {
  return `career-ops onboarding

Usage:
  node onboard.mjs status [--json]
  node onboard.mjs init [--resume PATH] [--profile PATH] [--portals PATH] [--preset general|security] [--json]

The init command never overwrites existing user files. PDF and document
resumes are copied to inputs/master-resume.<ext> for agent extraction.
Markdown and text resumes are copied directly to cv.md. It also creates the
private document, evidence, and story-bank foundations when missing.`;
}

function parseArgs(argv) {
  const args = [...argv];
  let command = 'status';
  if (args[0] && !args[0].startsWith('--')) {
    command = args.shift();
  }

  const options = { json: false, preset: 'general' };
  for (let index = 0; index < args.length; index++) {
    const arg = args[index];
    if (arg === '--json') {
      options.json = true;
      continue;
    }
    if (['--resume', '--profile', '--profile-file', '--portals'].includes(arg)) {
      const value = args[++index];
      if (!value) throw new Error(`${arg} requires a path.`);
      options[arg==='--profile-file'?'profile':arg.slice(2)] = value;
      continue;
    }
    if (arg === '--preset') {
      const value = args[++index];
      if (!['general', 'security'].includes(value)) {
        throw new Error('--preset must be general or security.');
      }
      options.preset = value;
      continue;
    }
    if (arg === '--help' || arg === '-h') {
      options.help = true;
      continue;
    }
    throw new Error(`Unknown argument: ${arg}`);
  }

  return { command, options };
}

function ensureParent(path) {
  mkdirSync(dirname(path), { recursive: true });
}

function writeIfMissing(path, content, label, changes) {
  if (existsSync(path)) {
    changes.skipped.push(label);
    return;
  }
  ensureParent(path);
  writeFileSync(path, content, 'utf8');
  changes.created.push(label);
}

function copyIfMissing(source, target, label, changes) {
  if (existsSync(target)) {
    changes.skipped.push(label);
    return false;
  }
  ensureParent(target);
  copyFileSync(source, target);
  changes.created.push(label);
  return true;
}

function validateYamlSource(sourcePath, validator, label) {
  const source = resolve(sourcePath);
  if (!existsSync(source)) throw new Error(`${label} file not found.`);

  const { value, error } = readYamlFile(source);
  if (error) throw new Error(`${label} YAML is invalid: ${error}`);

  const result = validator(value);
  if (!result.valid) {
    throw new Error(`${label} is incomplete: ${result.errors.join(' ')}`);
  }
  return source;
}

export function resumeImportTarget(root, sourcePath) {
  const source = resolve(sourcePath);
  if (!existsSync(source)) throw new Error('Resume file not found.');

  const extension = extname(source).toLowerCase();
  if (SUPPORTED_TEXT_RESUMES.has(extension)) {
    return { source, target: join(root, 'cv.md'), label: 'cv.md', extension };
  }

  if (!SUPPORTED_IMPORT_RESUMES.has(extension)) {
    throw new Error(`Unsupported resume format: ${extension || '(none)'}`);
  }

  return {
    source,
    target: join(root, 'inputs', `master-resume${extension}`),
    label: `inputs/master-resume${extension}`,
    extension,
  };
}

export function importResume(sourcePath, changes, root = ROOT, { replace = false } = {}) {
  const resume = resumeImportTarget(root, sourcePath);
  if (resume.source === resolve(resume.target)) {
    changes.skipped?.push(resume.label);
    changes.kept?.push(resume.label);
    return;
  }
  if (existsSync(resume.target)) {
    if (!replace) {
      const message = resume.label === 'cv.md'
        ? 'cv.md already exists; onboarding will not overwrite it.'
        : 'A master resume import already exists; onboarding will not overwrite it.';
      throw new Error(message);
    }
    rmSync(resume.target, { force: true });
  }
  ensureParent(resume.target);
  copyFileSync(resume.source, resume.target);
  changes[replace ? 'replaced' : 'created']?.push(resume.label);

  if (!SUPPORTED_TEXT_RESUMES.has(resume.extension)) {
    changes.actions_required.push('Convert the imported master resume to cv.md without inventing facts.');
  }
}

export function initializeOnboarding(options, root = ROOT, systemRoot = root) {
  const changes = {
    created: [],
    imported: [],
    replaced: [],
    skipped: [],
    actions_required: [],
  };

  for (const dir of [
    'inputs',
    'data',
    'reports',
    'output',
    'jds',
    'interview-prep',
    'batch/tracker-additions',
  ]) {
    mkdirSync(join(root, dir), { recursive: true });
  }

  if (options.profile) {
    const source = validateYamlSource(options.profile, validateProfile, 'Profile');
    const target = join(root, 'config', 'profile.yml');
    if (!copyIfMissing(source, target, 'config/profile.yml', changes)) {
      throw new Error('config/profile.yml already exists; onboarding will not overwrite it.');
    }
    changes.imported.push('profile');
  } else {
    copyIfMissing(
      join(systemRoot, 'config', 'profile.template.yml'),
      join(root, 'config', 'profile.yml'),
      'config/profile.yml',
      changes,
    );
  }

  copyIfMissing(
    join(systemRoot, 'config', 'documents.template.yml'),
    join(root, 'config', 'documents.yml'),
    'config/documents.yml',
    changes,
  );

  if (options.portals) {
    const source = validateYamlSource(options.portals, validatePortals, 'Portals configuration');
    const target = join(root, 'portals.yml');
    if (!copyIfMissing(source, target, 'portals.yml', changes)) {
      throw new Error('portals.yml already exists; onboarding will not overwrite it.');
    }
    changes.imported.push('portals');
  } else {
    copyIfMissing(
      join(systemRoot, 'templates', 'portals.template.yml'),
      join(root, 'portals.yml'),
      'portals.yml',
      changes,
    );
  }

  copyIfMissing(
    options.preset === 'security'
      ? join(systemRoot, 'presets', 'security.yml')
      : join(systemRoot, 'templates', 'job-scan.template.yml'),
    join(root, 'config', 'job-scan.yml'),
    'config/job-scan.yml',
    changes,
  );
  copyIfMissing(
    join(systemRoot, 'modes', '_profile.template.md'),
    join(root, 'modes', '_profile.md'),
    'modes/_profile.md',
    changes,
  );
  copyIfMissing(
    join(systemRoot, 'templates', 'story-bank.example.md'),
    join(root, 'interview-prep', 'story-bank.md'),
    'interview-prep/story-bank.md',
    changes,
  );
  copyIfMissing(
    join(systemRoot, 'templates', 'evidence-library.example.md'),
    join(root, 'article-digest.md'),
    'article-digest.md',
    changes,
  );

  writeIfMissing(
    join(root, 'data', 'applications.md'),
    '# Applications Tracker\n\n| # | Date | Company | Role | Score | Status | PDF | Report | Notes |\n|---|------|---------|------|-------|--------|-----|--------|-------|\n',
    'data/applications.md',
    changes,
  );
  writeIfMissing(
    join(root, 'data', 'pipeline.md'),
    '# Job Pipeline\n\n## Pendientes\n\n## Procesadas\n',
    'data/pipeline.md',
    changes,
  );
  writeIfMissing(join(root, 'inputs', '.gitkeep'), '', 'inputs/.gitkeep', changes);

  if (options.resume) {
    importResume(options.resume, changes, root);
    changes.imported.push('resume');
  }

  return {
    command: 'init',
    changes,
    status: getOnboardingStatus(root),
  };
}

function printHuman(result) {
  if (result.command === 'init') {
    console.log('career-ops onboarding initialized.');
    if (result.changes.created.length > 0) {
      console.log(`Created: ${result.changes.created.join(', ')}`);
    }
    if (result.changes.skipped.length > 0) {
      console.log(`Kept existing: ${result.changes.skipped.join(', ')}`);
    }
  }

  console.log(`Ready: ${result.status.ready ? 'yes' : 'no'}`);
  console.log(`Document generation ready: ${result.status.document_ready ? 'yes' : 'no'}`);
  for (const error of result.status.errors) console.log(`- ${error}`);
  for (const error of result.status.document_errors) console.log(`- document_readiness: ${error}`);
  for (const action of result.changes?.actions_required || []) console.log(`- ${action}`);
}

function main() {
  const runtime = runtimeContext(import.meta.url, {setup:true});
  const { command, options } = parseArgs(runtime.args);
  if (options.help) {
    console.log(usage());
    return;
  }

  let result;
  if (command === 'status') {
    result = { command: 'status', status: getOnboardingStatus(runtime.workspaceRoot) };
  } else if (command === 'init') {
    lockRuntime(runtime);
    result = initializeOnboarding(options, runtime.workspaceRoot, runtime.engineRoot);
  } else {
    throw new Error(`Unknown command: ${command}`);
  }

  if (options.json) {
    console.log(JSON.stringify(result, null, 2));
  } else {
    printHuman(result);
  }
}

if (resolve(process.argv[1] || '') === fileURLToPath(import.meta.url)) {
  try {
    main();
  } catch (error) {
    console.error(`onboard.mjs failed: ${error.message}`);
    process.exit(1);
  }
}
