#!/usr/bin/env node
import { runtimeContext, lockRuntime, childEnvironment, workspaceFile } from './lib/runtime-context.mjs';

import { spawnSync } from 'child_process';
import {
  existsSync,
  mkdirSync,
  readFileSync,
  writeFileSync,
} from 'fs';
import { dirname, isAbsolute, join, resolve } from 'path';
import { fileURLToPath } from 'url';
import yaml from 'js-yaml';
import {
  getOnboardingStatus,
  readYamlFile,
  validateJobScan,
  validatePortals,
  validateProfile,
} from './lib/config.mjs';
import { resolveJobScanConfig, scannerEnvironment } from './lib/job-scan-config.mjs';
import { safeChildEnvironment } from './lib/safe-child-environment.mjs';

const RUNTIME = runtimeContext(import.meta.url);
const ENGINE_ROOT = RUNTIME.engineRoot;
const ROOT = RUNTIME.workspaceRoot;
const DEFAULT_CONFIG = join(ROOT, 'config', 'job-scan.yml');
const PIPELINE_PATH = join(ROOT, 'data', 'pipeline.md');

function usage() {
  return `job-scan

Usage:
  node job-scan.mjs status [--json]
  node job-scan.mjs configure [--preset general|security] [--pipeline discovery_only|career_ops|project] [--replace]
  node job-scan.mjs plan [--json]
  node job-scan.mjs scan [--dry-run]

The scan command runs enabled built-in scanners and the profile's tested portal recipes.
It never submits an application, logs into a portal, or starts recurring work.`;
}

function parseArgs(argv) {
  const args = [...argv];
  const command = args[0] && !args[0].startsWith('--') ? args.shift() : 'status';
  const options = {
    config: DEFAULT_CONFIG,
    dryRun: false,
    json: false,
    pipeline: null,
    preset: 'general',
    replace: false,
  };

  for (let index = 0; index < args.length; index++) {
    const arg = args[index];
    if (arg === '--config') {
      const value = args[++index];
      if (!value) throw new Error('--config requires a path.');
      options.config = workspaceFile(RUNTIME, value);
    } else if (arg === '--dry-run') {
      options.dryRun = true;
    } else if (arg === '--json') {
      options.json = true;
    } else if (arg === '--replace') {
      options.replace = true;
    } else if (arg === '--preset') {
      const value = args[++index];
      if (!['general', 'security'].includes(value)) {
        throw new Error('--preset must be general or security.');
      }
      options.preset = value;
    } else if (arg === '--pipeline') {
      const value = args[++index];
      if (!['discovery_only', 'career_ops', 'project'].includes(value)) {
        throw new Error('--pipeline must be discovery_only, career_ops, or project.');
      }
      options.pipeline = value;
    } else if (arg === '--help' || arg === '-h') {
      options.help = true;
    } else {
      throw new Error(`Unknown argument: ${arg}`);
    }
  }
  return { command, options };
}

function loadValidated(path, label, validator) {
  const { value, error } = readYamlFile(path);
  if (error) throw new Error(`${label} YAML is invalid: ${error}`);
  const validation = validator(value);
  if (!validation.valid) throw new Error(`${label} is incomplete: ${validation.errors.join(' ')}`);
  return value;
}

function configure(options) {
  if (options.config !== DEFAULT_CONFIG) {
    throw new Error('configure writes only config/job-scan.yml inside the project.');
  }
  if (existsSync(options.config) && !options.replace) {
    throw new Error(`${options.config} already exists; use --replace to update it explicitly.`);
  }

  const profile = loadValidated(
    join(ROOT, 'config', 'profile.yml'),
    'Candidate profile',
    validateProfile,
  );
  const portals = loadValidated(join(ROOT, 'portals.yml'), 'Portal configuration', validatePortals);
  const source = options.preset === 'security'
    ? join(ENGINE_ROOT, 'presets', 'security.yml')
    : join(ENGINE_ROOT, 'templates', 'job-scan.template.yml');
  const { value: config, error } = readYamlFile(source);
  if (error) throw new Error(`Preset YAML is invalid: ${error}`);

  config.search.queries = profile.target_roles.primary;
  config.search.locations = profile.search_preferences?.target_locations?.length > 0
    ? profile.search_preferences.target_locations
    : [profile.candidate?.location, profile.location?.country].filter(Boolean);
  config.title_filter.positive = portals.title_filter?.positive?.length > 0
    ? portals.title_filter.positive
    : profile.target_roles.primary;
  config.title_filter.negative = [...new Set([
    ...(config.title_filter.negative || []),
    ...(portals.title_filter?.negative || []),
  ])];

  const preferences = profile.search_preferences?.portal_preferences || {};
  const generalPreferences = new Set(preferences.general || []);
  const excludedPreferences = new Set(preferences.excluded || []);
  const hasGeneralPreferences = generalPreferences.size > 0;
  const wantsPortal = id =>
    !excludedPreferences.has(id) && (!hasGeneralPreferences || generalPreferences.has(id));
  const atsPreferences = ['company_careers', 'greenhouse', 'lever', 'ashby', 'workday'];
  for (const source of config.sources) {
    if (source.id === 'linkedin') source.enabled = wantsPortal('linkedin');
    if (source.id === 'ats_companies') {
      source.enabled = atsPreferences.some(id => wantsPortal(id));
    }
    if (source.id === 'hiringcafe' && generalPreferences.has('hiringcafe')) {
      source.enabled = wantsPortal('hiringcafe');
    }
  }
  for (const source of config.manual_sources) {
    source.enabled = wantsPortal(source.id);
  }

  const remoteContext = [
    profile.search_preferences?.remote_policy,
    ...config.search.locations,
  ].filter(Boolean).join(' ').toLowerCase();
  const wantsRemote = remoteContext.includes('remote') || remoteContext.includes('flexible');
  if (options.preset === 'security' && !wantsRemote) {
    const remoteOnly = new Set([
      'remotive_security',
      'remoteok_security',
      'weworkremotely_security',
    ]);
    for (const source of config.sources) {
      if (remoteOnly.has(source.id)) source.enabled = false;
    }
  }

  if (options.pipeline) config.pipeline.after_scan = options.pipeline;
  const validation = validateJobScan(config);
  if (!validation.valid) {
    throw new Error(`Generated job-scan configuration is invalid: ${validation.errors.join(' ')}`);
  }

  mkdirSync(dirname(options.config), { recursive: true });
  writeFileSync(
    options.config,
    '# Candidate-specific job-scan configuration. Keep this file private.\n'
      + yaml.dump(config, { lineWidth: 100, noRefs: true }),
    'utf8',
  );
  return {
    status: 'configured',
    config: options.config,
    preset: config.preset,
    pipeline: config.pipeline.after_scan,
  };
}

function countFresh() {
  if (!existsSync(PIPELINE_PATH)) return 0;
  return (readFileSync(PIPELINE_PATH, 'utf8').match(/^- \[ \]/gm) || []).length;
}

function plan(options) {
  const resolved = resolveJobScanConfig(ROOT, options.config);
  return {
    preset: resolved.config.preset,
    queries: resolved.queries,
    locations: resolved.locations,
    automated_sources: resolved.scanners.filter(source => source.enabled).map(source => ({
      id: source.id,
      label: source.label,
      category: source.category,
      browser_fallback: source.browser_fallback === true,
    })),
    disabled_sources: resolved.scanners.filter(source => !source.enabled).map(source => source.id),
    manual_links: resolved.manual_links,
    pipeline: resolved.config.pipeline,
  };
}

function printPlan(result) {
  console.log(`Preset: ${result.preset}`);
  console.log(`Queries: ${result.queries.join(', ')}`);
  console.log(`Locations: ${result.locations.join(', ') || 'Any'}`);
  console.log('Automated sources:');
  for (const source of result.automated_sources) {
    console.log(`- ${source.id}: ${source.label}${source.browser_fallback ? ' (browser fallback)' : ''}`);
  }
  console.log('Manual broad-source links:');
  for (const link of result.manual_links) {
    console.log(`- ${link.label}: ${link.query} | ${link.location || 'Any'} | ${link.url}`);
  }
  console.log(`After scan: ${result.pipeline.after_scan}; application submission: manual`);
}

function runScanner(scanner, env) {
  const scriptName=scanner.id==='ats_companies'&&!RUNTIME.legacy&&existsSync(workspaceFile(RUNTIME,'config/legacy-company-inventory.json'))?'company-careers-scanner.mjs':scanner.script;
  const scriptPath = join(ENGINE_ROOT, scriptName);
  if (!existsSync(scriptPath)) {
    return { id: scanner.id, ok: false, error: `Missing scanner: ${scanner.script}` };
  }

  console.log(`\n--- ${scanner.label} (${scanner.id}) ---`);
  const result = spawnSync(process.execPath, [scriptPath], {
    cwd: ROOT,
    env: childEnvironment(RUNTIME, env),
    encoding: 'utf8',
    maxBuffer: 20 * 1024 * 1024,
  });
  if (result.stdout) process.stdout.write(result.stdout);
  if (result.stderr) process.stderr.write(result.stderr);
  if (result.error) return { id: scanner.id, ok: false, error: result.error.message };
  const line=(result.stdout||'').split('\n').filter(line=>line.startsWith('CAREER_OPS_SOURCE_RESULT ')).at(-1);
  let sourceOutcome=null;
  if(line)try{sourceOutcome=JSON.parse(line.slice('CAREER_OPS_SOURCE_RESULT '.length));}catch{return {id:scanner.id,ok:false,error:'Scanner returned an invalid source outcome.'};}
  const ok=result.status===0&&(!sourceOutcome||sourceOutcome.status==='complete');
  return {id:scanner.id,ok,source_outcome:sourceOutcome,error:ok?null:(sourceOutcome?.errors?.map(item=>item.error).join('; ')||`Exited with status ${result.status}`)};
}

function runDedup() {
  const script = join(ENGINE_ROOT, 'dedup-pipeline.mjs');
  if (!existsSync(script)) return { ok: false, error: 'dedup-pipeline.mjs is missing.' };
  const result = spawnSync(process.execPath, [script, '--apply'], {
    cwd: ROOT,
    env: childEnvironment(RUNTIME),
    encoding: 'utf8',
    maxBuffer: 20 * 1024 * 1024,
  });
  if (result.stdout) process.stdout.write(result.stdout);
  if (result.stderr) process.stderr.write(result.stderr);
  if (result.error) return { ok: false, error: result.error.message };
  return {
    ok: result.status === 0,
    error: result.status === 0 ? null : `Exited with status ${result.status}`,
  };
}

async function scan(options) {
  const onboarding = getOnboardingStatus(ROOT);
  if (!onboarding.scan_ready) {
    throw new Error(`Onboarding is incomplete: ${onboarding.errors.join(' ')}`);
  }
  const scanPlan = plan(options);
  if (options.dryRun) {
    printPlan(scanPlan);
    console.log('Dry run: no network requests or local pipeline writes were made.');
    return { ...scanPlan, dry_run: true };
  }

  const runtimeLock = lockRuntime(RUNTIME);
  const resolved = resolveJobScanConfig(ROOT, options.config);
  const enabled = resolved.scanners.filter(source => source.enabled);
  const before = countFresh();
  const env = {...scannerEnvironment(resolved), ...(runtimeLock ? {CAREER_OPS_LOCK_TOKEN:runtimeLock.token} : {})};
  const results = [];

  for (const scanner of enabled) {
    let result;
    if (scanner.portal) {
      try {
        const { scanPortal } = await import('./lib/portal-scan.mjs');
        const sourceOutcome = await scanPortal(RUNTIME, resolved, scanner.portal);
        console.log(`Portal ${scanner.id}: ${sourceOutcome.added} added from ${sourceOutcome.listings_seen} listings${sourceOutcome.truncated ? ' (page or listing limit reached)' : ''}.`);
        result = { id: scanner.id, ok: true, source_outcome: sourceOutcome };
      } catch (error) {
        console.error(`Portal ${scanner.id}: ${error.message}`);
        result = { id: scanner.id, ok: false, error: error.message, manual_url: scanner.portal.url };
      }
    } else {
      result = runScanner(scanner, env);
    }
    results.push(result);
    if (!result.ok && resolved.config.scan.continue_on_error !== true) break;
  }

  let dedup = { ok: true, skipped: true };
  if (resolved.config.scan.deduplicate === true) {
    dedup = runDedup();
  }
  const after = countFresh();
  const failures = results.filter(result => !result.ok);
  const summary = {
    status: failures.length === 0 && dedup.ok ? 'complete' : 'partial',
    preset: resolved.config.preset,
    scanners_run: results.filter(result => result.ok).map(result => result.id),
    scanners_failed: failures,
    dedup,
    fresh_before: before,
    fresh_after: after,
    net_new_fresh: after - before,
    manual_links: resolved.manual_links,
    pipeline: resolved.config.pipeline,
  };

  console.log('\nSCAN COMPLETE');
  console.log(`Scripts succeeded: ${summary.scanners_run.join(', ') || 'none'}`);
  console.log(`Scripts failed: ${failures.map(result => result.id).join(', ') || 'none'}`);
  console.log(`New [ ] entries added: ${summary.net_new_fresh}`);
  console.log(`Next step: ${summary.pipeline.after_scan}; application submission remains manual.`);
  if (summary.status !== 'complete') process.exitCode = 1;
  return summary;
}

function status(options) {
  const onboarding = getOnboardingStatus(ROOT);
  let scanConfig = null;
  if (onboarding.scan_ready) {
    try {
      scanConfig = plan(options);
    } catch (error) {
      onboarding.ready = false;
      onboarding.errors.push(`job_scan: ${error.message}`);
    }
  }
  return { onboarding, scan: scanConfig };
}

async function main() {
  const { command, options } = parseArgs(RUNTIME.args);
  if (options.help) {
    console.log(usage());
    return;
  }

  let result;
  if (command === 'configure') {
    lockRuntime(RUNTIME);
    result = configure(options);
  } else if (command === 'status') {
    result = status(options);
  } else if (command === 'plan') {
    result = plan(options);
  } else if (command === 'scan') {
    result = await scan(options);
  } else {
    throw new Error(`Unknown command: ${command}`);
  }

  if (options.json) {
    console.log(JSON.stringify(result, null, 2));
  } else if (command === 'plan') {
    printPlan(result);
  } else if (command === 'status') {
    console.log(`Onboarding ready: ${result.onboarding.ready ? 'yes' : 'no'}`);
    for (const error of result.onboarding.errors) console.log(`- ${error}`);
    if (result.scan) printPlan(result.scan);
  } else if (command === 'configure') {
    console.log(`Configured ${result.preset} preset at ${result.config}.`);
  }
}

main().catch(error => {
  console.error(`job-scan.mjs failed: ${error.message}`);
  process.exitCode = 1;
});
