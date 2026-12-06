#!/usr/bin/env node

/**
 * test-all.mjs — Comprehensive test suite for career-ops
 *
 * Run before merging any PR or pushing changes.
 * Tests: syntax, scripts, dashboard, data contract, personal data, paths.
 *
 * Usage:
 *   node test-all.mjs           # Run all tests
 *   node test-all.mjs --quick   # Skip dashboard build (faster)
 */

import { execSync } from 'child_process';
import {
  existsSync,
  mkdtempSync,
  mkdirSync,
  readFileSync,
  readdirSync,
  rmSync,
  statSync,
  writeFileSync,
} from 'fs';
import { tmpdir } from 'os';
import { dirname, join } from 'path';
import { fileURLToPath, pathToFileURL } from 'url';
import yaml from 'js-yaml';
import {
  readYamlFile,
  validateJobScan,
  validatePortals,
  validateProfile,
} from './lib/config.mjs';
import {
  assertArtifactReady,
  deriveExpectedEmployerNames,
  loadCandidateConfig,
  resolveProjectWritePath,
  validateDocumentsConfig,
} from './lib/candidate-config.mjs';
import { resolveJobScanConfig, SCANNER_REGISTRY } from './lib/job-scan-config.mjs';
import { safeChildEnvironment } from './lib/safe-child-environment.mjs';
import { initializeOnboarding } from './onboard.mjs';
import { parseSetupArgs, runSetup } from './setup.mjs';

const __dirname = dirname(fileURLToPath(import.meta.url));
const ROOT = __dirname;
const QUICK = process.argv.includes('--quick');
const CANDIDATE_ONLY = process.argv.includes('--candidate-config');

let passed = 0;
let failed = 0;
let warnings = 0;

function pass(msg) { console.log(`  ✅ ${msg}`); passed++; }
function fail(msg) { console.log(`  ❌ ${msg}`); failed++; }
function warn(msg) { console.log(`  ⚠️  ${msg}`); warnings++; }

function run(cmd, opts = {}) {
  try {
    return execSync(cmd, { cwd: ROOT, encoding: 'utf-8', timeout: 30000, ...opts }).trim();
  } catch (e) {
    return null;
  }
}

function fileExists(path) { return existsSync(join(ROOT, path)); }
function readFile(path) { return readFileSync(join(ROOT, path), 'utf-8'); }

const ignoreRules = readFile('.gitignore')
  .split('\n')
  .map(line => line.trim())
  .filter(line => line && !line.startsWith('#') && !line.startsWith('!'));

function coveredByIgnoreFile(path) {
  return ignoreRules.some(rule => {
    if (rule.endsWith('/*')) return path.startsWith(rule.slice(0, -1));
    return path === rule;
  });
}

function privatePathIsIgnored(path) {
  const checkedByGit = existsSync(join(ROOT, '.git'))
    && run(`git check-ignore --no-index -- "${path}"`) !== null;
  return checkedByGit || coveredByIgnoreFile(path);
}

function findText(root, needle) {
  const matches = [];
  const lowerNeedle = needle.toLowerCase();

  function visit(path) {
    for (const entry of readdirSync(path)) {
      const fullPath = join(path, entry);
      const stat = statSync(fullPath);
      if (stat.isDirectory()) {
        visit(fullPath);
      } else if (readFileSync(fullPath).toString('utf8').toLowerCase().includes(lowerNeedle)) {
        matches.push(fullPath);
      }
    }
  }

  visit(root);
  return matches;
}

async function runCandidateFoundationTests() {
  console.log('\nCandidate/configuration foundation tests\n');
  const documentsTemplate = readYamlFile(join(ROOT, 'config', 'documents.template.yml'));
  if (!documentsTemplate.error && validateDocumentsConfig(documentsTemplate.value).valid) {
    pass('Document template validates');
  } else {
    fail(`Document template is invalid: ${documentsTemplate.error || validateDocumentsConfig(documentsTemplate.value).errors.join(' ')}`);
  }

  for (const badPath of ['/outside-project', '../outside-project', 'C:\\outside-project']) {
    const unsafe = structuredClone(documentsTemplate.value);
    unsafe.paths.output_root = badPath;
    if (!validateDocumentsConfig(unsafe).valid) {
      pass(`Document template rejects unsafe path: ${badPath}`);
    } else {
      fail(`Document template accepted unsafe path: ${badPath}`);
    }
  }
  const executable = structuredClone(documentsTemplate.value);
  executable.command = 'run-something';
  if (!validateDocumentsConfig(executable).valid) {
    pass('Document configuration rejects executable settings');
  } else {
    fail('Document configuration accepted an executable setting');
  }

  const fixture = join(ROOT, '.test-work', `candidate-config-${process.pid}`);
  rmSync(fixture, { recursive: true, force: true });
  mkdirSync(fixture, { recursive: true });

  try {
    let traversalRejected = false;
    try {
      resolveProjectWritePath(fixture, '../escape', 'test path');
    } catch {
      traversalRejected = true;
    }
    if (traversalRejected) pass('Resolved write paths reject traversal');
    else fail('Resolved write path accepted traversal');

    const onboardRoot = join(fixture, 'onboard');
    initializeOnboarding({ preset: 'general' }, onboardRoot, ROOT);
    const onboardFiles = [
      'config/documents.yml',
      'config/job-scan.yml',
      'article-digest.md',
      'interview-prep/story-bank.md',
    ];
    if (onboardFiles.every(file => existsSync(join(onboardRoot, file)))) {
      pass('First-run onboarding creates document, evidence, story, and scan foundations');
    } else {
      fail('First-run onboarding missed a private foundation file');
    }
    writeFileSync(join(onboardRoot, 'article-digest.md'), 'preserve this private evidence\n', 'utf8');
    initializeOnboarding({ preset: 'security' }, onboardRoot, ROOT);
    if (readFileSync(join(onboardRoot, 'article-digest.md'), 'utf8') === 'preserve this private evidence\n') {
      pass('Onboarding never overwrites an existing private evidence file');
    } else {
      fail('Onboarding overwrote an existing private evidence file');
    }

    const fictionalCv = `# Fictional Candidate

This resume fixture contains enough factual text to exercise setup and employer
derivation without using any real candidate information.

## Professional Experience

### Northwind Observatory — Reliability Engineer
- Improved a documented internal process.

### Contoso Research Cooperative | Operations Analyst
- Built a documented reporting workflow.

### Principal Developer at Fabrikam Workshop
- Delivered a documented service improvement.

## Education

Fictional program information.
`;
    const sourceResume = join(fixture, 'source-resume.md');
    writeFileSync(sourceResume, fictionalCv, 'utf8');
    const output = [];
    const result = await runSetup(
      {
        nonInteractive: true,
        replace: false,
        name: 'Morgan Example',
        roles: ['Reliability Engineer', 'Operations Analyst'],
        locations: ['Remote', 'Example Region'],
        workMode: 'remote',
        preset: 'general',
        email: 'morgan@example.test',
        phone: '',
        linkedin: '',
        portfolio: '',
        github: '',
        resume: sourceResume,
        pdf: true,
        docx: false,
        coverLetter: true,
        evidence: 'auto',
        headerLocation: 'target',
      },
      {
        root: fixture,
        systemRoot: ROOT,
        emit: line => output.push(line),
      },
    );
    if (
      result.status.scan_ready
      && result.status.document_ready
      && output.includes('- Search workflows: ready')
      && output.includes('- Document generation: ready')
    ) {
      pass('Non-interactive setup reports deterministic readiness');
    } else {
      fail('Non-interactive setup did not report expected readiness');
    }
    if (output.at(-1)?.includes('Application submission remains manual')) {
      pass('Setup preserves manual submission and credential boundaries');
    } else {
      fail('Setup output omitted the manual submission boundary');
    }

    const parsedLocations = parseSetupArgs([
      '--locations',
      'Chicago, IL;Remote',
    ]).locations;
    if (
      parsedLocations.length === 2
      && parsedLocations[0] === 'Chicago, IL'
      && parsedLocations[1] === 'Remote'
    ) {
      pass('Setup accepts semicolon-separated city/region locations');
    } else {
      fail(`Setup split a city/region location incorrectly: ${parsedLocations.join(' | ')}`);
    }

    const childEnvironment = safeChildEnvironment(
      { JOB_SCAN_ACTIVE: '1' },
      [],
      { PATH: '/safe/bin', CAREER_OPS_TEST_SECRET: 'must-not-pass' },
    );
    if (
      childEnvironment.PATH === '/safe/bin'
      && childEnvironment.JOB_SCAN_ACTIVE === '1'
      && childEnvironment.CAREER_OPS_TEST_SECRET === undefined
    ) {
      pass('Scanner child processes exclude unrelated environment secrets');
    } else {
      fail('Scanner child environment inherited an unrelated value');
    }

    let overwriteRejected = false;
    try {
      await runSetup(
        {
          nonInteractive: true,
          replace: false,
          name: 'Morgan Example',
          roles: ['Reliability Engineer'],
          locations: ['Remote'],
          workMode: 'remote',
          preset: 'general',
        },
        { root: fixture, systemRoot: ROOT, emit: () => {} },
      );
    } catch (error) {
      overwriteRejected = error.message.includes('--replace');
    }
    if (overwriteRejected) pass('Setup refuses overwrite without --replace');
    else fail('Setup overwrote or ambiguously rejected existing private files');

    const candidate = loadCandidateConfig(fixture, { artifact: 'pdf', requireCv: true });
    if (
      candidate.header.name === 'Morgan Example'
      && candidate.header.location === 'Remote'
      && candidate.paths.output_root === join(fixture, 'output')
    ) {
      pass('Candidate runtime exposes normalized header and safe output paths');
    } else {
      fail('Candidate runtime returned unexpected normalized data');
    }

    const scanConfig = resolveJobScanConfig(fixture);
    const enabledScanners = scanConfig.scanners.filter(source => source.enabled).map(source => source.id);
    if (
      enabledScanners.includes('ats_companies')
      && enabledScanners.includes('linkedin')
      && scanConfig.manual_links.some(link => link.source === 'indeed')
    ) {
      pass('Existing general job-scan resolution remains intact');
    } else {
      fail('Candidate setup changed the existing general job-scan behavior');
    }

    const securityFixture = join(fixture, 'security-recipient');
    await runSetup(
      {
        nonInteractive: true,
        replace: false,
        name: 'Riley Example',
        roles: ['Cloud Governance Lead'],
        locations: ['Berlin, Germany'],
        workMode: 'hybrid',
        preset: 'security',
      },
      { root: securityFixture, systemRoot: ROOT, emit: () => {} },
    );
    const securityJobScan = readYamlFile(
      join(securityFixture, 'config', 'job-scan.yml'),
    ).value;
    if (
      securityJobScan.search.queries.length === 1
      && securityJobScan.search.queries[0] === 'Cloud Governance Lead'
      && securityJobScan.search.locations[0] === 'Berlin, Germany'
      && securityJobScan.search.workplace_types[0] === 'hybrid'
      && securityJobScan.title_filter.positive[0] === 'Cloud Governance Lead'
      && securityJobScan.sources.find(source => source.id === 'builtin_security')?.enabled === true
    ) {
      pass('Security setup keeps specialist boards but uses recipient search targets');
    } else {
      fail('Security setup retained preset-specific role or location assumptions');
    }

    const employers = deriveExpectedEmployerNames(fictionalCv);
    const expectedEmployers = [
      'Northwind Observatory',
      'Contoso Research Cooperative',
      'Fabrikam Workshop',
    ];
    if (
      employers.length === expectedEmployers.length
      && expectedEmployers.every(employer => employers.includes(employer))
      && candidate.cv.expected_employers.length === expectedEmployers.length
    ) {
      pass('Employer derivation handles every fictional CV employer without a fixed count');
    } else {
      fail(`Employer derivation returned: ${employers.join(', ')}`);
    }

    const pandocStyleCv = `**PROFESSIONAL EXPERIENCE**

**Northwind Studio --- Customer Platform** Jan 2022 -- Present

*Product Designer*

**Blue Maple Labs** Jan 2020 -- Dec 2021

*Design Researcher*

**EDUCATION**
`;
    const pandocEmployers = deriveExpectedEmployerNames(pandocStyleCv);
    if (
      pandocEmployers.length === 2
      && pandocEmployers.includes('Northwind Studio')
      && pandocEmployers.includes('Blue Maple Labs')
    ) {
      pass('Employer derivation supports Pandoc-style bold CV sections');
    } else {
      fail(`Pandoc employer derivation returned: ${pandocEmployers.join(', ')}`);
    }

    const markdownCompoundCv = `## PROFESSIONAL EXPERIENCE

**Paper Kite Company --- Senior Supply Chain Analyst** | January 2022 - Present

**Northwind Bicycle Cooperative --- Operations Analyst** | June 2019 - December 2021

**January 2018 - December 2020**

**Delivered major platform rewrite - cut latency by 40% company-wide**

## EDUCATION
`;
    const markdownCompoundEmployers = deriveExpectedEmployerNames(markdownCompoundCv);
    if (
      markdownCompoundEmployers.length === 2
      && markdownCompoundEmployers.includes('Paper Kite Company')
      && markdownCompoundEmployers.includes('Northwind Bicycle Cooperative')
    ) {
      pass('Employer derivation supports bold company-role headings in Markdown sections');
    } else {
      fail(`Markdown compound employer derivation returned: ${markdownCompoundEmployers.join(', ')}`);
    }

    const missingIdentityRoot = join(fixture, 'missing-identity');
    mkdirSync(join(missingIdentityRoot, 'config'), { recursive: true });
    writeFileSync(
      join(missingIdentityRoot, 'config', 'profile.yml'),
      readFile('config/profile.template.yml'),
      'utf8',
    );
    writeFileSync(
      join(missingIdentityRoot, 'config', 'documents.yml'),
      readFile('config/documents.template.yml'),
      'utf8',
    );
    let missingIdentityRejected = false;
    try {
      loadCandidateConfig(missingIdentityRoot);
    } catch (error) {
      missingIdentityRejected = error.message.includes('candidate.full_name');
    }
    if (missingIdentityRejected) pass('Candidate runtime fails closed without identity');
    else fail('Candidate runtime accepted missing identity');

    const missingContactRoot = join(fixture, 'missing-contact');
    mkdirSync(join(missingContactRoot, 'config'), { recursive: true });
    const missingContactProfile = readYamlFile(join(fixture, 'config', 'profile.yml')).value;
    missingContactProfile.candidate.email = '';
    missingContactProfile.candidate.phone = '';
    writeFileSync(
      join(missingContactRoot, 'config', 'profile.yml'),
      yaml.dump(missingContactProfile),
      'utf8',
    );
    writeFileSync(
      join(missingContactRoot, 'config', 'documents.yml'),
      readFile('config/documents.template.yml'),
      'utf8',
    );
    const missingContact = loadCandidateConfig(missingContactRoot);
    let missingContactRejected = false;
    try {
      assertArtifactReady(missingContact, 'pdf');
    } catch (error) {
      missingContactRejected = error.message.includes('candidate.email or candidate.phone');
    }
    if (!missingContact.document_readiness.valid && missingContactRejected) {
      pass('Requested documents fail clearly when direct contact data is missing');
    } else {
      fail('Missing contact data did not block requested document generation');
    }
  } catch (error) {
    fail(`Candidate foundation fixture crashed: ${error.message}`);
  } finally {
    rmSync(fixture, { recursive: true, force: true });
  }

  const privateFiles = [
    'config/profile.yml',
    'config/documents.yml',
    'config/job-scan.yml',
    'cv.md',
    'article-digest.md',
    'interview-prep/story-bank.md',
    'data/applications.md',
    'output/generated.pdf',
  ];
  for (const file of privateFiles) {
    if (privatePathIsIgnored(file)) {
      pass(`Private file is ignored: ${file}`);
    } else {
      fail(`Private file is not ignored: ${file}`);
    }
  }

  const newSystemFiles = [
    'lib/candidate-config.mjs',
    'lib/safe-child-environment.mjs',
    'config/documents.template.yml',
    'setup.mjs',
    'templates/evidence-library.example.md',
  ];
  const sourceUser = ROOT.match(/[\\/]Users[\\/]([^\\/]+)/i)?.[1];
  const leakedIdentifiers = newSystemFiles.filter(file => {
    const content = readFile(file);
    return content.includes(ROOT)
      || content.includes('/mnt/c/Users/')
      || content.includes('C:\\Users\\')
      || (sourceUser && content.toLocaleLowerCase().includes(sourceUser.toLocaleLowerCase()));
  });
  if (leakedIdentifiers.length === 0) {
    pass('New system files contain no source-user identifiers or absolute user paths');
  } else {
    fail(`New system files contain personal path data: ${leakedIdentifiers.join(', ')}`);
  }
}

if (CANDIDATE_ONLY) {
  await runCandidateFoundationTests();
  console.log('\n' + '='.repeat(50));
  console.log(`Results: ${passed} passed, ${failed} failed, ${warnings} warnings`);
  process.exit(failed > 0 ? 1 : 0);
}

console.log('\n🧪 career-ops test suite\n');

// ── 1. SYNTAX CHECKS ────────────────────────────────────────────

console.log('1. Syntax checks');

const gitMjs = run('git ls-files "*.mjs"');
let trackedMjs = (gitMjs || '').split('\n').filter(Boolean);
if (!gitMjs && fileExists('SOURCE-MANIFEST.json')) {
  try {
    const manifest = JSON.parse(readFile('SOURCE-MANIFEST.json'));
    trackedMjs = manifest.files.map(file => file.path).filter(path => path.endsWith('.mjs'));
  } catch {
    trackedMjs = [];
  }
}
trackedMjs = trackedMjs.filter(path => !path.includes('/'));
const mjsFiles = [...new Set([
  ...trackedMjs,
  ...Object.values(SCANNER_REGISTRY).map(scanner => scanner.script),
  'dedup-pipeline.mjs',
  'job-scan.mjs',
  'lib/candidate-config.mjs',
  'lib/config.mjs',
  'lib/job-scan-config.mjs',
  'onboard.mjs',
  'portable-export.mjs',
  'setup.mjs',
])];
for (const f of mjsFiles) {
  const result = run(`node --check ${f}`);
  if (result !== null) {
    pass(`${f} syntax OK`);
  } else {
    fail(`${f} has syntax errors`);
  }
}

// ── 2. SCRIPT EXECUTION ─────────────────────────────────────────

console.log('\n2. Script execution (graceful on empty data)');

const scripts = [
  { name: 'cv-sync-check.mjs', expectExit: 1, allowFail: true }, // fails without cv.md (normal in repo)
  { name: 'onboard.mjs status --json', expectExit: 0 },
];

for (const { name, allowFail } of scripts) {
  const result = run(`node ${name} 2>&1`);
  if (result !== null) {
    pass(`${name} runs OK`);
  } else if (allowFail) {
    warn(`${name} exited with error (expected without user data)`);
  } else {
    fail(`${name} crashed`);
  }
}

const profileTemplate = readYamlFile(join(ROOT, 'config/profile.template.yml'));
const profileExample = readYamlFile(join(ROOT, 'config/profile.example.yml'));
const portalsTemplate = readYamlFile(join(ROOT, 'templates/portals.template.yml'));
const portalsExample = readYamlFile(join(ROOT, 'templates/portals.example.yml'));
const jobScanTemplate = readYamlFile(join(ROOT, 'templates/job-scan.template.yml'));
const securityPreset = readYamlFile(join(ROOT, 'presets/security.yml'));

if (!profileTemplate.error && !validateProfile(profileTemplate.value).valid) {
  pass('Blank profile template is correctly incomplete');
} else {
  fail('Blank profile template should not pass readiness validation');
}
if (!profileExample.error && validateProfile(profileExample.value).valid) {
  pass('Fictional profile example validates');
} else {
  fail('Fictional profile example is invalid');
}
if (!portalsTemplate.error && !validatePortals(portalsTemplate.value).valid) {
  pass('Blank portal template is correctly incomplete');
} else {
  fail('Blank portal template should not pass readiness validation');
}
if (!portalsExample.error && validatePortals(portalsExample.value).valid) {
  pass('Fictional portal example validates');
} else {
  fail('Fictional portal example is invalid');
}
if (!jobScanTemplate.error && validateJobScan(jobScanTemplate.value).valid) {
  pass('General job-scan template validates');
} else {
  fail('General job-scan template is invalid');
}
if (!securityPreset.error && validateJobScan(securityPreset.value).valid) {
  pass('Security job-scan preset validates');
} else {
  fail('Security job-scan preset is invalid');
}

const commandInjectionConfig = structuredClone(jobScanTemplate.value);
commandInjectionConfig.sources[0].script = 'arbitrary.mjs';
if (!validateJobScan(commandInjectionConfig).valid) {
  pass('Job-scan configuration rejects script injection');
} else {
  fail('Job-scan configuration accepted a configurable script path');
}

let configFixture = null;
try {
  configFixture = mkdtempSync(join(tmpdir(), 'job-scan-config-'));
  mkdirSync(join(configFixture, 'config'), { recursive: true });
  writeFileSync(
    join(configFixture, 'config', 'profile.yml'),
    yaml.dump(profileExample.value),
    'utf8',
  );
  writeFileSync(join(configFixture, 'portals.yml'), yaml.dump(portalsExample.value), 'utf8');
  writeFileSync(
    join(configFixture, 'config', 'job-scan.yml'),
    yaml.dump(jobScanTemplate.value),
    'utf8',
  );
  const resolved = resolveJobScanConfig(configFixture);
  const enabled = resolved.scanners.filter(source => source.enabled).map(source => source.id);
  const manual = new Set(resolved.manual_links.map(link => link.source));
  if (enabled.length === 2 && enabled.includes('ats_companies') && enabled.includes('linkedin')) {
    pass('General preset enables only configurable ATS and LinkedIn automation');
  } else {
    fail(`General preset enabled unexpected scanners: ${enabled.join(', ')}`);
  }
  if (['indeed', 'glassdoor', 'google_jobs'].every(source => manual.has(source))) {
    pass('General preset includes Indeed, Glassdoor, and Google Jobs links');
  } else {
    fail('General preset is missing a broad manual source');
  }
} catch (error) {
  fail(`Job-scan resolution test crashed: ${error.message}`);
} finally {
  if (configFixture) rmSync(configFixture, { recursive: true, force: true });
}

const missingScannerScripts = Object.values(SCANNER_REGISTRY)
  .map(scanner => scanner.script)
  .filter(script => !fileExists(script));
if (missingScannerScripts.length === 0) {
  pass('Every registered scanner script exists');
} else {
  fail(`Missing registered scanner scripts: ${missingScannerScripts.join(', ')}`);
}

const requiredBroadSources = [
  'linkedin',
  'indeed',
  'glassdoor',
  'google_jobs',
  'company_careers',
  'greenhouse',
  'lever',
  'ashby',
  'workday',
];
const broadSources = [
  ...(portalsTemplate.value?.source_preferences?.general || []),
  ...(portalsTemplate.value?.source_preferences?.ats || []),
].filter(source => source.enabled !== false).map(source => source.id);
if (requiredBroadSources.every(source => broadSources.includes(source))) {
  pass('Broad cross-career portal defaults are enabled');
} else {
  fail('Broad cross-career portal defaults are incomplete');
}
const remoteSources = portalsTemplate.value?.source_preferences?.remote || [];
const specialistSources = portalsTemplate.value?.source_preferences?.specialist || [];
if (remoteSources.every(source => source.enabled === false) && specialistSources.length === 0) {
  pass('Remote and specialist portals remain opt-in');
} else {
  fail('Remote or specialist portals are enabled by default');
}

// ── 3. LIVENESS CLASSIFICATION ──────────────────────────────────

console.log('\n3. Liveness classification');

try {
  const { classifyLiveness } = await import(pathToFileURL(join(ROOT, 'liveness-core.mjs')).href);

  const expiredChromeApply = classifyLiveness({
    finalUrl: 'https://example.com/jobs/closed-role',
    bodyText: 'Company Careers\nApply\nThe job you are looking for is no longer open.',
    applyControls: [],
  });
  if (expiredChromeApply.result === 'expired') {
    pass('Expired pages are not revived by nav/footer "Apply" text');
  } else {
    fail(`Expired page misclassified as ${expiredChromeApply.result}`);
  }

  const activeWorkdayPage = classifyLiveness({
    finalUrl: 'https://example.workday.com/job/123',
    bodyText: [
      '663 JOBS FOUND',
      'Senior AI Engineer',
      'Join our applied AI team to ship production systems, partner with customers, and own delivery across evaluation, deployment, and reliability.',
    ].join('\n'),
    applyControls: ['Apply for this Job'],
  });
  if (activeWorkdayPage.result === 'active') {
    pass('Visible apply controls still keep real job pages active');
  } else {
    fail(`Active job page misclassified as ${activeWorkdayPage.result}`);
  }
} catch (e) {
  fail(`Liveness classification tests crashed: ${e.message}`);
}

// ── 4. DASHBOARD BUILD ──────────────────────────────────────────

if (!QUICK) {
  console.log('\n4. Dashboard build');
  const goBuild = run('cd dashboard && go build -o /tmp/career-dashboard-test . 2>&1');
  if (goBuild !== null) {
    pass('Dashboard compiles');
  } else {
    fail('Dashboard build failed');
  }
} else {
  console.log('\n4. Dashboard build (skipped --quick)');
}

// ── 5. DATA CONTRACT ────────────────────────────────────────────

console.log('\n5. Data contract validation');

// Check system files exist
const systemFiles = [
  'CLAUDE.md', 'VERSION', 'PORTABLE_SCHEMA', 'DATA_CONTRACT.md',
  'modes/_shared.md', 'modes/_profile.template.md', 'modes/onboarding.md',
  'modes/oferta.md', 'modes/pdf.md', 'modes/scan.md',
  'templates/states.yml', 'templates/cv-template.html',
  'templates/portals.template.yml', 'templates/evidence-library.example.md',
  'config/profile.template.yml', 'config/documents.template.yml',
  'templates/job-scan.template.yml', 'presets/security.yml',
  'lib/candidate-config.mjs', 'lib/config.mjs', 'lib/job-scan-config.mjs',
  'job-scan.mjs', 'onboard.mjs', 'setup.mjs', 'portable-export.mjs',
  '.claude/skills/career-ops/SKILL.md',
  '.claude/skills/job-scan/SKILL.md',
  '.agents/skills/job-scan/SKILL.md',
];

for (const f of systemFiles) {
  if (fileExists(f)) {
    pass(`System file exists: ${f}`);
  } else {
    fail(`Missing system file: ${f}`);
  }
}

// Check user files are NOT tracked (gitignored)
const userFiles = [
  'cv.md', 'article-digest.md', 'config/profile.yml', 'config/documents.yml',
  'config/job-scan.yml',
  'inputs/master-resume.pdf',
  'modes/_profile.md', 'modes/_scan-profile.md', 'portals.yml',
];
for (const f of userFiles) {
  if (privatePathIsIgnored(f)) {
    pass(`User file gitignored: ${f}`);
  } else {
    fail(`User file is not gitignored: ${f}`);
  }
}

// ── 6. PERSONAL DATA LEAK CHECK ─────────────────────────────────

console.log('\n6. Portable export and privacy boundary');

let portableTemp = null;
let portablePath = null;
try {
  portableTemp = mkdtempSync(join(tmpdir(), 'career-ops-portable-'));
  portablePath = join(portableTemp, 'export');
  const exportResult = run(`node portable-export.mjs --output "${portablePath}"`);
  if (exportResult && fileExists('portable-export.mjs')) {
    pass('Portable export completes');
  } else {
    fail('Portable export failed');
  }

  const forbiddenUserFiles = [
    'cv.md',
    'article-digest.md',
    'portals.yml',
    'config/profile.yml',
    'config/documents.yml',
    'config/job-scan.yml',
    'modes/_profile.md',
    'modes/_scan-profile.md',
    'interview-prep/story-bank.md',
  ];
  for (const file of forbiddenUserFiles) {
    if (!existsSync(join(portablePath, file))) {
      pass(`Portable export excludes: ${file}`);
    } else {
      fail(`Portable export leaked user file: ${file}`);
    }
  }

  if (existsSync(join(portablePath, 'SOURCE-MANIFEST.json'))) {
    pass('Portable export contains hash manifest');
  } else {
    fail('Portable export missing hash manifest');
  }

  const requiredJobScanFiles = [
    '.agents/skills/job-scan/SKILL.md',
    '.agents/skills/source-command-scan/SKILL.md',
    '.claude/commands/scan.md',
    '.claude/skills/job-scan/SKILL.md',
    'job-scan.mjs',
    'templates/job-scan.template.yml',
    'presets/security.yml',
    'company-auto-register.mjs',
    'company-careers-scanner.mjs',
  ];
  for (const file of requiredJobScanFiles) {
    if (existsSync(join(portablePath, file))) {
      pass(`Portable export includes job-scan: ${file}`);
    } else {
      fail(`Portable export missing job-scan file: ${file}`);
    }

    const portableScannerScripts = [
      ...new Set(Object.values(SCANNER_REGISTRY).map(scanner => scanner.script)),
      'dedup-pipeline.mjs',
    ];
    for (const file of portableScannerScripts) {
      if (existsSync(join(portablePath, file))) {
        pass(`Portable export includes scanner: ${file}`);
      } else {
        fail(`Portable export missing scanner: ${file}`);
      }
    }

    const excludedLegacyScanners = [
      'config/legacy-company-inventory.json',
      'pipeline-run.mjs',
    ];
    for (const file of excludedLegacyScanners) {
      if (!existsSync(join(portablePath, file))) {
        pass(`Portable export excludes legacy scanner authority: ${file}`);
      } else {
        fail(`Portable export included legacy scanner authority: ${file}`);
      }
    }
  }

  const windowsUser = ROOT.match(/[\\/]Users[\\/]([^\\/]+)/i)?.[1];
  if (windowsUser) {
    const identityLeaks = findText(portablePath, windowsUser);
    if (identityLeaks.length === 0) {
      pass('Portable export excludes the source user identifier');
    } else {
      fail(`Portable export leaked source user identifier in ${identityLeaks.length} file(s)`);
    }
  }
} catch (error) {
  fail(`Portable export test crashed: ${error.message}`);
}

// ── 7. ABSOLUTE PATH CHECK ──────────────────────────────────────

console.log('\n7. Absolute path check');

const absPathResult = portablePath && existsSync(portablePath)
  ? run(
      `grep -rnE 'C:\\\\Users\\\\|/mnt/c/Users/|/Users/' --include="*.mjs" --include="*.sh" --include="*.md" --include="*.go" --include="*.yml" --include="*.yaml" --include="*.toml" . 2>/dev/null`,
      { cwd: portablePath },
    )
  : null;
const unexpectedAbsPaths = absPathResult
  ? absPathResult.split('\n').filter(Boolean).filter(
      line => !line.startsWith('./test-all.mjs:') && !line.startsWith('./portable-export.mjs:'),
    )
  : [];
if (unexpectedAbsPaths.length === 0) {
  pass('No absolute user paths in portable files');
} else {
  for (const line of unexpectedAbsPaths) {
    fail(`Absolute path: ${line.slice(0, 100)}`);
  }
}

if (portableTemp) {
  rmSync(portableTemp, { recursive: true, force: true });
}

// ── 8. MODE FILE INTEGRITY ──────────────────────────────────────

console.log('\n8. Mode file integrity');

const expectedModes = [
  '_shared.md', '_profile.template.md', 'onboarding.md', 'oferta.md', 'pdf.md', 'scan.md',
  'batch.md', 'apply.md', 'auto-pipeline.md', 'contacto.md', 'deep.md',
  'ofertas.md', 'pipeline.md', 'project.md', 'tracker.md', 'training.md',
];

for (const mode of expectedModes) {
  if (fileExists(`modes/${mode}`)) {
    pass(`Mode exists: ${mode}`);
  } else {
    fail(`Missing mode: ${mode}`);
  }
}

// Check _shared.md references _profile.md
const shared = readFile('modes/_shared.md');
if (shared.includes('_profile.md')) {
  pass('_shared.md references _profile.md');
} else {
  fail('_shared.md does NOT reference _profile.md');
}

const roleDrivenFiles = [
  'batch/batch-prompt.md',
  'modes/_shared.md',
  'modes/oferta.md',
  'modes/de/_shared.md',
  'modes/de/angebot.md',
  'modes/fr/_shared.md',
  'modes/fr/offre.md',
  'modes/ja/_shared.md',
  'modes/ja/kyujin.md',
  'modes/pt/_shared.md',
  'modes/pt/oferta.md',
  'modes/ru/_shared.md',
  'modes/ru/oferta.md',
];
const fixedRoleDefaults = [
  'AI Platform / LLMOps Engineer',
  'Agentic Workflows / Automation',
  'Technical AI Product Manager',
  'AI Transformation Lead',
];
const fixedRoleFiles = roleDrivenFiles.filter(file =>
  fixedRoleDefaults.some(pattern => readFile(file).includes(pattern))
);
if (fixedRoleFiles.length === 0) {
  pass('Runtime prompts use profile-defined roles instead of fixed professions');
} else {
  fail(`Fixed profession defaults remain in: ${fixedRoleFiles.join(', ')}`);
}

// ── 9. CLAUDE.md INTEGRITY ──────────────────────────────────────

console.log('\n9. CLAUDE.md integrity');

const claude = readFile('CLAUDE.md');
const requiredSections = [
  'Data Contract', 'Update Check', 'Ethical Use',
  'Offer Verification', 'Canonical States', 'TSV Format',
  'First Run', 'Onboarding',
];

for (const section of requiredSections) {
  if (claude.includes(section)) {
    pass(`CLAUDE.md has section: ${section}`);
  } else {
    fail(`CLAUDE.md missing section: ${section}`);
  }
}

// ── 10. VERSION FILE ─────────────────────────────────────────────

console.log('\n10. Version file');

if (fileExists('VERSION')) {
  const version = readFile('VERSION').trim();
  if (/^\d+\.\d+\.\d+$/.test(version)) {
    pass(`VERSION is valid semver: ${version}`);
  } else {
    fail(`VERSION is not valid semver: "${version}"`);
  }
} else {
  fail('VERSION file missing');
}

// ── SUMMARY ─────────────────────────────────────────────────────

console.log('\n' + '='.repeat(50));
console.log(`📊 Results: ${passed} passed, ${failed} failed, ${warnings} warnings`);

if (failed > 0) {
  console.log('🔴 TESTS FAILED — do NOT push/merge until fixed\n');
  process.exit(1);
} else if (warnings > 0) {
  console.log('🟡 Tests passed with warnings — review before pushing\n');
  process.exit(0);
} else {
  console.log('🟢 All tests passed — safe to push/merge\n');
  process.exit(0);
}
