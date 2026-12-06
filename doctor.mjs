#!/usr/bin/env node
import { runtimeContext, lockRuntime, childEnvironment, workspaceFile } from './lib/runtime-context.mjs';

import { existsSync, mkdirSync, readdirSync } from 'fs';
import { dirname, join } from 'path';
import { fileURLToPath } from 'url';
import { getOnboardingStatus } from './lib/config.mjs';

const RUNTIME = runtimeContext(import.meta.url);
const ENGINE_ROOT = RUNTIME.engineRoot;
const ROOT = RUNTIME.workspaceRoot;
const isTTY = process.stdout.isTTY;
const green = value => isTTY ? `\x1b[32m${value}\x1b[0m` : value;
const red = value => isTTY ? `\x1b[31m${value}\x1b[0m` : value;
const yellow = value => isTTY ? `\x1b[33m${value}\x1b[0m` : value;
const dim = value => isTTY ? `\x1b[2m${value}\x1b[0m` : value;

function pass(label) {
  return { pass: true, label };
}

function fail(label, fix) {
  return { pass: false, label, fix };
}

function checkNodeVersion() {
  const major = Number.parseInt(process.versions.node.split('.')[0], 10);
  return major >= 18
    ? pass(`Node.js >= 18 (v${process.versions.node})`)
    : fail(`Node.js >= 18 (found v${process.versions.node})`, 'Install Node.js 18 or later.');
}

function checkDependencies() {
  return existsSync(join(ENGINE_ROOT, 'node_modules'))
    ? pass('Dependencies installed')
    : fail('Dependencies not installed', 'Run: npm install');
}

async function checkPlaywright() {
  try {
    const { chromium } = await import('playwright');
    return existsSync(chromium.executablePath())
      ? pass('Playwright Chromium installed')
      : fail('Playwright Chromium not installed', 'Run: npx playwright install chromium');
  } catch {
    return fail('Playwright Chromium not installed', 'Run: npx playwright install chromium');
  }
}

function checkFonts() {
  const fontsDir = join(ENGINE_ROOT, 'fonts');
  if (!existsSync(fontsDir)) {
    return fail('Fonts directory not found', 'Restore the fonts/ directory.');
  }
  try {
    return readdirSync(fontsDir).length > 0
      ? pass('Fonts directory ready')
      : fail('Fonts directory is empty', 'Restore the bundled font files.');
  } catch {
    return fail('Fonts directory is unreadable', 'Check its filesystem permissions.');
  }
}

function checkDirectory(name) {
  const path = workspaceFile(RUNTIME, name);
  if (existsSync(path)) return pass(`${name}/ directory ready`);
  return fail(`${name}/ directory is missing`, `Create ${name}/ through setup.`);
}

function onboardingChecks() {
  const status = getOnboardingStatus(ROOT);
  const labels = {
    master: 'Confirmed master intake',
    resume: 'Master resume configured',
    profile: 'Candidate profile configured',
    documents: 'Document output choices configured',
    document_readiness: 'Application document generation ready',
    profile_context: 'Role framing configured',
    portals: 'Portal sources configured',
    job_scan: 'Job-scan preset configured',
  };

  const checks = Object.entries(status.components).map(([name, component]) => {
    if (component.valid) {
      const countSuffix = component.counts
        ? ` (${component.counts.enabled_queries} queries, ${component.counts.enabled_companies} companies)`
        : '';
      return {
        ...pass(`${labels[name]}${countSuffix}`),
        warnings: component.warnings,
      };
    }

    if (component.blocking === false) {
      return {
        ...pass(`${labels[name]} (not yet ready)`),
        warnings: [...component.errors, ...component.warnings],
      };
    }
    return fail(labels[name], component.errors);
  });

  return { status, checks };
}

async function main() {
  console.log('\ncareer-ops doctor');
  console.log('=================\n');

  const onboarding = onboardingChecks();
  const checks = [
    checkNodeVersion(),
    checkDependencies(),
    await checkPlaywright(),
    ...onboarding.checks,
    checkFonts(),
    checkDirectory('inputs'),
    checkDirectory('data'),
    checkDirectory('output'),
    checkDirectory('reports'),
    checkDirectory('jds'),
    checkDirectory('batch/tracker-additions'),
  ];

  let failures = 0;
  let warnings = 0;
  for (const result of checks) {
    if (result.pass) {
      console.log(`${green('PASS')} ${result.label}`);
      for (const warning of result.warnings || []) {
        warnings++;
        console.log(`  ${yellow('WARN')} ${warning}`);
      }
      continue;
    }

    failures++;
    console.log(`${red('FAIL')} ${result.label}`);
    const fixes = Array.isArray(result.fix) ? result.fix : [result.fix];
    for (const hint of fixes.filter(Boolean)) {
      console.log(`  ${dim('-> ' + hint)}`);
    }
  }

  console.log('');
  if (failures > 0) {
    console.log(`Result: ${failures} blocking issue${failures === 1 ? '' : 's'} found.`);
    console.log('Run `npm run setup` or `node onboard.mjs status` before using the workflow.');
    process.exit(1);
  }

  console.log(`Result: ready${warnings > 0 ? ` with ${warnings} warning${warnings === 1 ? '' : 's'}` : ''}.`);
}

main().catch(error => {
  console.error(`doctor.mjs failed: ${error.message}`);
  process.exit(1);
});
