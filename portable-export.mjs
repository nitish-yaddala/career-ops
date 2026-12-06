#!/usr/bin/env node

import {
  chmodSync,
  copyFileSync,
  existsSync,
  lstatSync,
  mkdirSync,
  readFileSync,
  readdirSync,
  rmSync,
  writeFileSync,
} from 'fs';
import { createHash } from 'crypto';
import { execFileSync } from 'child_process';
import { homedir, userInfo } from 'os';
import { basename, dirname, isAbsolute, join, relative, resolve, sep } from 'path';
import { fileURLToPath } from 'url';
import yaml from 'js-yaml';

const ROOT = dirname(fileURLToPath(import.meta.url));
const DEFAULT_OUTPUT = join(ROOT, 'dist', 'career-ops-portable');

const ALLOWED_TRACKED_ROOT_FILES = new Set([
  '.gitignore',
  'AGENTS.md',
  'analyze-patterns.mjs',
  'check-liveness.mjs',
  'CITATION.cff',
  'CLAUDE.md',
  'cv-sync-check.mjs',
  'DATA_CONTRACT.md',
  'dedup-tracker.mjs',
  'doctor.mjs',
  'followup-cadence.mjs',
  'LEGAL_DISCLAIMER.md',
  'LICENSE',
  'liveness-core.mjs',
  'merge-tracker.mjs',
  'normalize-statuses.mjs',
  'package.json',
  'README.md',
  'SECURITY.md',
  'START-HERE.md',
  'SUPPORT.md',
  'verify-pipeline.mjs',
  'VERSION',
]);

const ALLOWED_TRACKED_EXACT = new Set([
  '.claude/skills/career-ops/SKILL.md',
  'data/.gitkeep',
  'docs/CUSTOMIZATION.md',
  'docs/SETUP.md',
  'jds/.gitkeep',
  'modes/_profile.template.md',
  'modes/_shared.md',
  'modes/apply.md',
  'modes/interview-prep.md',
  'modes/pdf.md',
  'modes/pipeline.md',
  'modes/scan.md',
  'output/.gitkeep',
  'reports/.gitkeep',
  'templates/states.yml',
]);

const ALLOWED_TRACKED_PREFIXES = [
  'fonts/',
];

const EXTRA_FILES = [
  'docs/PORTAL-RECIPES.md',
  '.agents/skills/portal-learning/SKILL.md',
  '.claude/skills/portal-learning/SKILL.md',
  'lib/portal-config.mjs',
  'lib/portal-command.mjs',
  'lib/portal-public-http.mjs',
  'lib/portal-reader.mjs',
  'lib/portal-scan.mjs',
  'test-portal-recipes.mjs',
  'career-ops.mjs',
  'hook-dispatch.mjs',
  'master-resume.mjs',
  'lib/workspace-context.mjs',
  'lib/workspace-state.mjs',
  'lib/runtime-context.mjs',
  'lib/scan-history.mjs',
  'lib/profile-migration.mjs',
  'lib/master-resume.mjs',
  'lib/stage-runner.mjs',
  'lib/stage-operations.mjs',
  'lib/renderer-session.mjs',
  'lib/agent-handoff.mjs',
  'lib/docx-review.mjs',
  'lib/policy-dependencies.mjs',
  'schemas/master-resume.schema.json',
  'templates/master-resume.template.yml',
  'docs/MASTER-RESUME.md',
  'docs/PROFILES.md',
  'test-workspace-context.mjs',
  'test-workspace-state.mjs',
  'test-master-resume.mjs',
  'test-structured-employers.mjs',
  'test-verifier-company.mjs',
  'test-render-order.mjs',
  'test-section-pagination.mjs',
  'test-render-paths.mjs',
  'test-fetch-normalization.mjs',
  'test-stage-runner.mjs',
  'test-renderer-session.mjs',
  'test-renderer-workflow.mjs',
  'test-agent-handoff.mjs',
  'test-handoff-runtime.mjs',
  'test-stage-regressions.mjs',
  'test-history-boundary.mjs',
  'test-contract-routing.mjs',
  'test-profile-runtime.mjs',
  'test-profile-runtime-symlinks.mjs',
  'test-profile-e2e.mjs',
  'test-profile-export.mjs',
  'test-profile-migration.mjs',
  'test-docx-review.mjs',
  'test-policy-dependencies.mjs',
  'test-hook-routing.mjs',
  '.agents/skills/career-ops/SKILL.md',
  '.agents/skills/job-scan/SKILL.md',
  '.agents/skills/source-command-dedup/SKILL.md',
  '.agents/skills/source-command-scan/SKILL.md',
  '.agents/skills/source-command-self-learn/SKILL.md',
  '.claude/agents/cover-letter-writer.md',
  '.claude/agents/humanize.md',
  '.claude/agents/interview-prep-refresh.md',
  '.claude/agents/interview-prep.md',
  '.claude/agents/jd-evaluator.md',
  '.claude/agents/jd-fetcher.md',
  '.claude/agents/jd-haiku-screener.md',
  '.claude/agents/portal-scanner.md',
  '.claude/agents/pre-research.md',
  '.claude/agents/resume-writer-contract.md',
  '.claude/agents/resume-writer.md',
  '.claude/agents/verifier-fixer-contract.md',
  '.claude/agents/verifier-fixer-ft.md',
  '.claude/agents/verifier-fixer.md',
  '.claude/commands/dedup.md',
  '.claude/commands/pipeline.md',
  '.claude/commands/scan.md',
  '.claude/commands/self-learn.md',
  '.claude/commands/verify.md',
  '.claude/commands/wave.md',
  '.claude/rules/pipeline-eval.md',
  '.claude/rules/resume-generation.md',
  '.claude/skills/job-scan/SKILL.md',
  '.codex/agents/cover-letter-writer.toml',
  '.codex/agents/humanize.toml',
  '.codex/agents/jd-evaluator.toml',
  '.codex/agents/jd-fetcher.toml',
  '.codex/agents/jd-haiku-screener.toml',
  '.codex/agents/portal-scanner.toml',
  '.codex/agents/verifier-fixer-contract.toml',
  '.codex/agents/verifier-fixer-ft.toml',
  '.codex/agents/verifier-fixer.toml',
  'START-HERE.md',
  'aboutdfir-scan.mjs',
  'alberta-scan.mjs',
  'allegiscyber-scan.mjs',
  'builtin-scan.mjs',
  'candidate-context.mjs',
  'company-auto-register.mjs',
  'company-careers-scanner.mjs',
  'check-unapplied.mjs',
  'config/documents.template.yml',
  'config/profile.template.yml',
  'dedup-pipeline.mjs',
  'dice-scan.mjs',
  'docs/JOB-SCAN.md',
  'docs/PORTABILITY.md',
  'fetch-jds.mjs',
  'generate-html-pdf.mjs',
  'generate-pdf.mjs',
  'generate-resume-docx.mjs',
  'hiringcafe-scan.mjs',
  'hn-hiring-scan.mjs',
  'htb-jobs-scan.mjs',
  'inputs/.gitkeep',
  'lib/candidate-config.mjs',
  'lib/config.mjs',
  'lib/job-scan-config.mjs',
  'lib/safe-child-environment.mjs',
  'isecjobs-scan.mjs',
  'jd-prefilter.mjs',
  'jd-quality-gate.mjs',
  'job-scan.mjs',
  'jobbank-scan.mjs',
  'jobicy-scan.mjs',
  'linkedin-scan.mjs',
  'manitoba-scan.mjs',
  'mark-applied.mjs',
  'nb-scan.mjs',
  'nl-scan.mjs',
  'nova-scotia-scan.mjs',
  'ontario-scan.mjs',
  'onboard.mjs',
  'package-lock.json',
  'pei-scan.mjs',
  'pipeline-updater.mjs',
  'PORTABLE_SCHEMA',
  'portable-export.mjs',
  'pre-research-gate.mjs',
  'presets/security.yml',
  'qc-scan.mjs',
  'remoteok-scan.mjs',
  'remotive-scan.mjs',
  'sask-scan.mjs',
  'scan.mjs',
  'setup.mjs',
  'skills/resume/application-answers.md',
  'skills/resume/candidate-context.md',
  'skills/resume/cover-letter.md',
  'skills/resume/render-contract.js',
  'skills/resume/resume-layout-contract.md',
  'skills/resume/resume-layout.md',
  'skills/resume/resume-tailoring-contract-role.md',
  'skills/resume/resume-tailoring.md',
  'skills/resume/resume-workflow.md',
  'staffing-scanner.mjs',
  'templates/evidence-library.example.md',
  'templates/job-scan.template.yml',
  'templates/portals.template.yml',
  'templates/story-bank.example.md',
  'test-all.mjs',
  'test-document-tooling.mjs',
  'test-portable-prompts.mjs',
  'verify-cover-letter.mjs',
  'verify-resume-contract.mjs',
  'verify-resume.mjs',
  'verify-visual.mjs',
  'weworkremotely-scan.mjs',
  'workbc-scan.mjs',
  'yc-scan.mjs',
  'modes/onboarding.md',
  'modes/research-phase.md',
  'modes/self-learning.md',
];

const BLOCKED_EXACT = new Set([
  '.envrc',
  '.claude/settings.json',
  '.claude/settings.local.json',
  '.codex/hooks.json',
  'article-digest.md',
  'cv.md',
  'interview-prep/story-bank.md',
  'modes/_profile.md',
  'modes/_scan-profile.md',
  'portals.yml',
  'config/documents.yml',
  'config/profile.yml',
  'config/job-scan.yml',
  'config/profile-contact.json',
  'config/work-authorization.md',
  'config/legacy-company-inventory.json',
  'config/portal-recipes.json',
  'master-resume.yml',
  'examples/ats-normalization-test.md',
]);

const BLOCKED_PREFIXES = [
  'profiles/',
  '.superpowers/',
  '.claude/memory/',
  '.claude/hooks/',
  '.codex/hooks/',
  'applications/',
  'batch/logs/',
  'batch/tracker-additions/merged/',
  'data/',
  'inputs/',
  'interview-prep/',
  'jds/',
  'node_modules/',
  'output/',
  'reports/',
];

const ALLOWED_PLACEHOLDERS = new Set([
  'data/.gitkeep',
  'inputs/.gitkeep',
  'jds/.gitkeep',
  'output/.gitkeep',
  'reports/.gitkeep',
]);

const REQUIRED_FILES = new Set([
  ...ALLOWED_TRACKED_ROOT_FILES,
  ...ALLOWED_TRACKED_EXACT,
  ...EXTRA_FILES,
  'fonts/dm-sans-latin-ext.woff2',
  'fonts/dm-sans-latin.woff2',
  'fonts/space-grotesk-latin-ext.woff2',
  'fonts/space-grotesk-latin.woff2',
]);
const OPTIONAL_REFERENCES = ['library-schema.md','action-verbs.md','branching-questions.md','matching-strategies.md','humanizer.md','multi-job-workflow.md','ats-keywords.md','impact-examples.md'].map(name => `skills/resume/references/${name}`);

const TEXT_EXTENSIONS = new Set([
  '',
  '.cmd',
  '.css',
  '.go',
  '.html',
  '.js',
  '.json',
  '.md',
  '.mjs',
  '.ps1',
  '.py',
  '.sh',
  '.toml',
  '.tsv',
  '.txt',
  '.yaml',
  '.yml',
]);

function escapeRegExp(value) {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function candidateIdentityPatterns() {
  const profilePaths = [join(ROOT, 'config', 'profile.yml')];
  const profilesRoot = join(ROOT, 'profiles');
  if (existsSync(profilesRoot)) {
    if (lstatSync(profilesRoot).isSymbolicLink()) throw new Error('Cannot inspect symlinked private profiles for export.');
    for (const entry of readdirSync(profilesRoot, { withFileTypes: true })) {
      if (entry.isSymbolicLink()) throw new Error('Cannot inspect symlinked private profile for export.');
      if (entry.isDirectory()) profilePaths.push(join(profilesRoot, entry.name, 'config', 'profile.yml'));
    }
  }
  const patterns = [];
  const seen = new Set();
  const addLiteral = (label, rawValue) => {
    if (typeof rawValue !== 'string') return;
    const value = rawValue.trim();
    if (value.length < 4 || seen.has(value.toLocaleLowerCase())) return;
    seen.add(value.toLocaleLowerCase());
    patterns.push({
      label,
      regex: new RegExp(escapeRegExp(value), 'i'),
    });
  };

  for (const profilePath of profilePaths) {
    if (!existsSync(profilePath)) continue;
    if (lstatSync(profilePath).isSymbolicLink()) throw new Error('Cannot inspect symlinked private profile configuration.');
    let profile;
    try { profile = yaml.load(readFileSync(profilePath, 'utf8')); }
    catch { throw new Error('Cannot inspect private profile before export: invalid configuration.'); }
    const candidate = profile?.candidate;
    if (!candidate || typeof candidate !== 'object' || Array.isArray(candidate)) continue;
    addLiteral('configured candidate name', candidate.full_name);
    addLiteral('configured candidate email', candidate.email);

  const phone = typeof candidate.phone === 'string'
    ? candidate.phone.replace(/\D/g, '')
    : '';
  if (phone.length >= 7) {
    patterns.push({
      label: 'configured candidate phone',
      regex: new RegExp(phone.split('').join('[^0-9]*')),
    });
  }

  for (const [label, rawValue] of [
    ['configured LinkedIn identity', candidate.linkedin],
    ['configured portfolio identity', candidate.portfolio_url],
    ['configured GitHub identity', candidate.github],
  ]) {
    addLiteral(label, rawValue);
    if (typeof rawValue === 'string') {
      addLiteral(label, rawValue.trim().replace(/^https?:\/\/(?:www\.)?/i, ''));
    }
  }
  }

  return patterns;
}

function localIdentityPatterns() {
  const values = new Set();
  try {
    values.add(userInfo().username);
  } catch {
    // Continue with path-derived values.
  }
  values.add(basename(homedir()));

  const windowsUser = ROOT.match(/[\\/]Users[\\/]([^\\/]+)/i);
  if (windowsUser) values.add(windowsUser[1]);

  const ignored = new Set(['admin', 'default', 'home', 'public', 'root', 'runner', 'user', 'users']);
  return [...values]
    .map(value => value?.trim())
    .filter(value => value && value.length >= 4 && !ignored.has(value.toLowerCase()))
    .map(value => ({
      label: 'local user identifier',
      regex: new RegExp(`(^|[^A-Za-z0-9])${escapeRegExp(value)}(?=$|[^A-Za-z0-9])`, 'i'),
    }));
}

const PRIVATE_PATTERNS = [
  ...localIdentityPatterns(),
  ...candidateIdentityPatterns(),
  { label: 'absolute Windows user path', regex: /C:\\Users\\/i },
  { label: 'absolute WSL user path', regex: /\/mnt\/c\/Users\//i },
  { label: 'absolute Linux home path', regex: /\/home\/[^/\s`)"']+\//i },
  { label: 'absolute macOS user path', regex: /\/Users\/[^/\s`)"']+\//i },
  { label: 'private key', regex: /-----BEGIN [A-Z ]*PRIVATE KEY-----/ },
  { label: 'GitHub token', regex: /\b(?:ghp_|github_pat_)[A-Za-z0-9_]{20,}\b/ },
  { label: 'cloud access key', regex: /\bAKIA[0-9A-Z]{16}\b/ },
  { label: 'generic API key', regex: /\bsk-[A-Za-z0-9]{24,}\b/ },
  { label: 'bidirectional or zero-width control', regex: /[\u200B-\u200F\u202A-\u202E\u2066-\u2069\uFEFF]/ },
];
const DETECTOR_FILES = new Set([
  'portable-export.mjs',
  'test-all.mjs',
  'test-portable-prompts.mjs',
]);
const SELF_REFERENTIAL_CHECKS = new Set([
  'absolute Windows user path',
  'absolute WSL user path',
  'absolute Linux home path',
  'absolute macOS user path',
]);

function parseArgs(argv) {
  let output = DEFAULT_OUTPUT;
  for (let index = 0; index < argv.length; index++) {
    const arg = argv[index];
    if (arg === '--output') {
      const value = argv[++index];
      if (!value) throw new Error('--output requires a path.');
      output = resolve(value);
      continue;
    }
    if (arg === '--help' || arg === '-h') {
      console.log('Usage: node portable-export.mjs [--output PATH]');
      process.exit(0);
    }
    throw new Error(`Unknown argument: ${arg}`);
  }
  return { output: resolve(output) };
}

function git(args) {
  return execFileSync('git', ['-C', ROOT, ...args], { encoding: 'utf8' }).trim();
}

function existingManifest() {
  const path = join(ROOT, 'SOURCE-MANIFEST.json');
  if (!existsSync(path)) return null;
  try {
    return JSON.parse(readFileSync(path, 'utf8'));
  } catch {
    throw new Error('SOURCE-MANIFEST.json is invalid.');
  }
}

function normalizePath(path) {
  return path.replaceAll('\\', '/').replace(/^\.\//, '');
}

function isBlocked(path) {
  if (ALLOWED_PLACEHOLDERS.has(path)) return false;
  return BLOCKED_EXACT.has(path) || BLOCKED_PREFIXES.some(prefix => path.startsWith(prefix));
}

function isAllowedTrackedPath(path) {
  return ALLOWED_TRACKED_ROOT_FILES.has(path)
    || ALLOWED_TRACKED_EXACT.has(path)
    || ALLOWED_TRACKED_PREFIXES.some(prefix => path.startsWith(prefix));
}

function trackedFiles() {
  if (existsSync(join(ROOT, '.git'))) {
    const output = execFileSync('git', ['-C', ROOT, 'ls-files', '-z'], {
      stdio: ['ignore', 'pipe', 'ignore'],
    });
    return output.toString('utf8').split('\0').filter(Boolean).map(normalizePath);
  }

  const manifest = existingManifest();
  if (!manifest || !Array.isArray(manifest.files)) {
    throw new Error('Export requires a Git worktree or a valid SOURCE-MANIFEST.json.');
  }
  return manifest.files.map(file => normalizePath(file.path));
}

function collectFiles() {
  const missing = [...REQUIRED_FILES].filter(path => !existsSync(join(ROOT, path)));
  if (missing.length > 0) {
    throw new Error(`Required portable files are missing: ${missing.join(', ')}`);
  }

  const files = new Set([
    ...trackedFiles().filter(isAllowedTrackedPath),
    ...EXTRA_FILES,
    ...OPTIONAL_REFERENCES.filter(path => existsSync(join(ROOT, path))),
  ]);
  return [...files]
    .filter(path => !isBlocked(path))
    .filter(path => existsSync(join(ROOT, path)))
    .sort();
}

function validateRelativePath(path) {
  if (isAbsolute(path) || path.split('/').includes('..')) {
    throw new Error(`Unsafe export path: ${path}`);
  }
}

function extension(path) {
  const base = path.split('/').at(-1);
  const index = base.lastIndexOf('.');
  return index === -1 ? '' : base.slice(index).toLowerCase();
}

function inspectText(path, content) {
  for (const pattern of PRIVATE_PATTERNS) {
    if (DETECTOR_FILES.has(path) && SELF_REFERENTIAL_CHECKS.has(pattern.label)) {
      continue;
    }
    if (pattern.regex.test(content)) {
      throw new Error(`${pattern.label} found in portable file: ${path}`);
    }
  }
}

function sha256(path) {
  return createHash('sha256').update(readFileSync(path)).digest('hex');
}

function ensureSafeOutput(output) {
  const rootWithSep = ROOT.endsWith(sep) ? ROOT : ROOT + sep;
  if (output === ROOT || ROOT.startsWith(output + sep)) {
    throw new Error('Output cannot be the source directory or one of its parents.');
  }
  if (existsSync(output)) {
    throw new Error('Output path already exists; choose a new empty path.');
  }
  if (output.startsWith(rootWithSep) && relative(ROOT, output).startsWith('..')) {
    throw new Error('Invalid output path.');
  }
}

function sourceIdentity() {
  if (existsSync(join(ROOT, '.git'))) {
    return {
      commit: git(['rev-parse', 'HEAD']),
      modified: git(['status', '--porcelain', '--untracked-files=no']).length > 0,
    };
  }

  const manifest = existingManifest();
  return {
    commit: manifest?.source_commit || 'unknown',
    modified: 'unknown',
  };
}

function copyPortableFile(path, output) {
  validateRelativePath(path);
  const source = join(ROOT, path);
  let component = ROOT;
  for (const segment of path.split('/')) {
    component = join(component, segment);
    if (lstatSync(component).isSymbolicLink()) throw new Error(`Symlinks are not allowed in portable source paths: ${path}`);
  }
  const stat = lstatSync(source);
  if (stat.isSymbolicLink()) {
    throw new Error(`Symlinks are not allowed in portable output: ${path}`);
  }
  if (!stat.isFile()) {
    throw new Error(`Portable source is not a regular file: ${path}`);
  }

  const textContent = TEXT_EXTENSIONS.has(extension(path))
    ? readFileSync(source, 'utf8')
    : null;
  if (textContent !== null) inspectText(path, textContent);

  const target = join(output, path);
  mkdirSync(dirname(target), { recursive: true });
  copyFileSync(source, target);
  const mode = textContent?.startsWith('#!') ? 0o755 : 0o644;
  chmodSync(target, mode);
  return {
    path,
    sha256: sha256(target),
    size: stat.size,
  };
}

function main() {
  const { output } = parseArgs(process.argv.slice(2));
  ensureSafeOutput(output);
  mkdirSync(output, { recursive: true });

  try {
    const files = collectFiles().map(path => copyPortableFile(path, output));
    const source = sourceIdentity();
    const manifest = {
      format: 2,
      generated_at: new Date().toISOString(),
      source_commit: source.commit,
      source_worktree_modified: source.modified,
      privacy_model: 'explicit system-file allowlist; user layer excluded',
      primary_skill: 'job-scan',
      included_workflow: 'career-ops',
      files,
    };
    writeFileSync(
      join(output, 'SOURCE-MANIFEST.json'),
      JSON.stringify(manifest, null, 2) + '\n',
      'utf8',
    );

    console.log(JSON.stringify({
      status: 'exported',
      output,
      files: files.length,
      source_commit: manifest.source_commit,
    }));
  } catch (error) {
    rmSync(output, { recursive: true, force: true });
    throw error;
  }
}

try {
  main();
} catch (error) {
  console.error(`portable-export.mjs failed: ${error.message}`);
  process.exit(1);
}
