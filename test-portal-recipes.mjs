import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { spawnSync } from 'node:child_process';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { test } from 'node:test';
import yaml from 'js-yaml';
import { readPortalListings } from './lib/portal-reader.mjs';
import { isPublicPortalAddress } from './lib/portal-public-http.mjs';
import { validateRecipe, portalUrl } from './lib/portal-config.mjs';
import { createProfile, resolveWorkspaceContext } from './lib/workspace-context.mjs';
import { runSetup } from './setup.mjs';

const engine = path.dirname(fileURLToPath(import.meta.url));
const boardUrl = 'https://jobs.example.org/openings';
const portal = { id: 'example', url: boardUrl, company: 'Example', enabled: true };
const listings = `<article class="opening"><h2>Product Designer</h2><a href="/jobs/123">Read</a><span class="place">Portland, OR</span></article>
<article class="opening"><h2>Software Engineer</h2><a href="/jobs/456">Read</a></article>`;
const htmlRecipe = { kind: 'html', card: '.opening', fields: { title: 'h2', url: 'a', location: '.place' } };
const feed = '<rss version="2.0"><channel><title>Example jobs</title><item><title>Product Designer</title><link>https://jobs.example.org/jobs/123</link></item></channel></rss>';

test('learns supported public formats and preserves actual listing fields', async () => {
  const rss = await readPortalListings(portal, { learn: true, read: async () => ({ text: feed }) });
  assert.equal(rss.recipe.kind, 'rss');
  assert.equal(rss.jobs[0].url, 'https://jobs.example.org/jobs/123');
  const page = '<script type="application/ld+json">' + JSON.stringify({
    '@graph': [{ '@type': 'JobPosting', title: 'Designer', url: '/jobs/321', hiringOrganization: { name: 'Fictional' } }]
  }) + '</script>';
  const structured = await readPortalListings(portal, { learn: true, read: async () => ({ text: page }) });
  assert.equal(structured.recipe.kind, 'jobposting');
  assert.equal(structured.jobs[0].company, 'Fictional');
  const greenhouse = await readPortalListings({ ...portal, url: 'https://job-boards.greenhouse.io/example' }, {
    learn: true,
    read: async url => {
      assert.equal(url.href, 'https://boards-api.greenhouse.io/v1/boards/example/jobs');
      return { text: JSON.stringify({ jobs: [{ title: 'Designer', absolute_url: 'https://job-boards.greenhouse.io/example/jobs/12' }] }) };
    }
  });
  assert.equal(greenhouse.recipe.kind, 'greenhouse');
  assert.equal(greenhouse.jobs.length, 1);
  await assert.rejects(readPortalListings(portal, { learn: true, read: async () => ({ text: '<p>Please sign in</p>' }) }), /No supported listing format/);
});

test('validates saved mappings, detects drift and reliably handles bounded pagination', async () => {
  const read = async url => ({
    text: url.pathname.endsWith('2')
      ? listings.replace('/jobs/123', '/jobs/789')
      : listings + '<a class="next" href="/openings/2">Next</a>'
  });
  const recipe = { ...htmlRecipe, next: 'a.next', max_pages: 2 };
  const result = await readPortalListings(portal, { recipe, read });
  assert.equal(result.pages, 2);
  assert.equal(result.jobs.length, 3);
  await assert.rejects(readPortalListings(portal, {
    recipe,
    read: async () => ({ text: listings + '<a class="next" href="https://other.example.org/next">Next</a>' })
  }), /same origin|registered portal origin/);
  await assert.rejects(readPortalListings(portal, { recipe, read: async () => ({ text: '<p>Changed</p>' }) }), /no valid job links/i);
  const mapping = { kind: 'json', items: 'jobs', fields: { title: 'title', url: 'href' } };
  const empty = await readPortalListings(portal, { recipe: mapping, read: async () => ({ text: '{"jobs":[]}' }) });
  assert.deepEqual(empty.jobs, []);
  await assert.rejects(readPortalListings(portal, {
    recipe: mapping, learn: true, read: async () => ({ text: '{"jobs":[]}' })
  }), /needs at least one/);
});

test('accepts only public inputs and keeps page-provided links in approved hosts', async () => {
  assert.throws(() => portalUrl('https://127.0.0.1/jobs'));
  assert.throws(() => portalUrl('https://jobs.example.org/?access_token=invalid'));
  assert.throws(() => portalUrl('http://jobs.example.org/jobs'));
  for (const address of ['127.0.0.1', '10.1.2.3', '169.254.1.1', '100.64.0.1', '::1', '::ffff:192.168.0.1', 'fd00::1']) {
    assert.equal(isPublicPortalAddress(address), false, address);
  }
  assert.equal(isPublicPortalAddress('8.8.8.8'), true);
  assert.throws(() => validateRecipe({ ...htmlRecipe, command: 'unsupported' }), /Unexpected/);
  assert.throws(() => validateRecipe({ kind: 'json', items: '__proto__', fields: { title: 'x', url: 'url' } }));
  const foreign = listings.replaceAll('href="/jobs/', 'href="https://publisher.example.net/jobs/');
  const read = async () => ({ text: foreign });
  await assert.rejects(readPortalListings(portal, { recipe: htmlRecipe, read }), /no valid job links/i);
  const approved = await readPortalListings({ ...portal, job_host: 'publisher.example.net' }, { recipe: htmlRecipe, read });
  assert.equal(approved.jobs.length, 2);
});

test('normal CLI learns a recipe and a later scan uses it only for its own profile', { timeout: 45_000 }, async () => {
  const id = 'portal-fixture-' + process.pid;
  const otherId = id + '-two';
  const profiles = [];
  const temp = fs.mkdtempSync(path.join(os.tmpdir(), 'career-portal-fixture-'));
  const preload = path.join(temp, 'transport.mjs');
  const trace = path.join(temp, 'requests.txt');
  fs.writeFileSync(preload, `
    import https from 'node:https';
    import fs from 'node:fs';
    import { Readable } from 'node:stream';
    import { EventEmitter } from 'node:events';
    https.get = (url, options, receive) => {
      fs.appendFileSync(${JSON.stringify(trace)}, url.href + '\\n');
      const request = new EventEmitter();
      request.destroy = error => request.emit('error', error);
      const robots = url.pathname === '/robots.txt';
      const body = robots
        ? 'User-agent: *\\nDisallow: /blocked\\n'
        : ${JSON.stringify(listings)};
      const response = Readable.from([Buffer.from(body)]);
      response.statusCode = 200;
      response.headers = { 'content-type': 'text/html' };
      queueMicrotask(() => receive(response));
      return request;
    };
  `);
  function cli(script, args, success = true) {
    const run = spawnSync(process.execPath, [
      '--import', pathToFileURL(preload).href, path.join(engine, script), ...args
    ], { cwd: engine, encoding: 'utf8', timeout: 15_000 });
    assert.equal(run.error, undefined);
    assert.equal(run.status, success ? 0 : 1, run.stderr + run.stdout);
    if (!success) return run.stderr;
    return JSON.parse(run.stdout.slice(run.stdout.indexOf('{')));
  }
  const commands = (args, success) => cli('career-ops.mjs', ['portal', ...args, '--profile', id], success);
  const scans = (args = []) => cli('job-scan.mjs', ['scan', '--profile', id, '--json', ...args]);
  try {
    for (const name of [id, otherId]) {
      await createProfile(engine, name);
      const { workspaceRoot } = resolveWorkspaceContext(engine, { argv: ['--profile', name], env: {} });
      profiles.push(workspaceRoot);
      await runSetup({
        nonInteractive: true, replace: true, name: 'Fictional Candidate', roles: ['Product Designer'],
        locations: ['Portland, OR'], workMode: 'hybrid', preset: 'general', email: 'fictional@example.test',
        pdf: true, coverLetter: false, docx: false, evidence: false, headerLocation: 'candidate'
      }, { root: workspaceRoot, systemRoot: engine, emit() {} });
      const scanConfigPath = path.join(workspaceRoot, 'config/job-scan.yml');
      const config = yaml.load(fs.readFileSync(scanConfigPath, 'utf8'));
      for (const source of [...config.sources, ...config.manual_sources]) source.enabled = false;
      config.scan.deduplicate = false;
      fs.writeFileSync(scanConfigPath, yaml.dump(config));
    }
    const [root, other] = profiles;
    assert.equal(commands(['add', 'example', '--url', boardUrl]).status, 'manual');
    assert.equal(scans(['--dry-run']).manual_links[0].source, 'portal-example');
    assert.equal(fs.existsSync(trace), false);
    const relative = 'inputs/fixture-recipe.json';
    fs.mkdirSync(path.join(root, 'inputs'), { recursive: true });
    fs.writeFileSync(path.join(root, relative), JSON.stringify(htmlRecipe));
    assert.equal(commands(['learn', 'example', '--recipe', relative]).method, 'html');
    assert.equal(commands(['test', 'example']).sample_count, 2);
    assert.deepEqual(cli('career-ops.mjs', ['portal', 'list', '--profile', otherId]).portals, []);
    assert.deepEqual(scans().scanners_run, ['portal-example']);
    assert.equal(scans().net_new_fresh, 0, 'Repeat scan must not enqueue a duplicate.');
    const result = fs.readFileSync(path.join(root, 'data/pipeline.md'), 'utf8');
    assert.match(result, /jobs\/123/);
    assert.doesNotMatch(result, /jobs\/456/);
    assert.doesNotMatch(fs.readFileSync(path.join(other, 'data/pipeline.md'), 'utf8'), /jobs\/123/);
    const configFile = path.join(root, 'config/portal-recipes.json');
    commands(['add', 'blocked', '--url', 'https://jobs.example.org/blocked']);
    const before = fs.readFileSync(configFile, 'utf8');
    assert.match(commands(['learn', 'blocked', '--recipe', relative], false), /crawl rules disallow/);
    assert.equal(fs.readFileSync(configFile, 'utf8'), before);
    assert.doesNotMatch(fs.readFileSync(trace, 'utf8'), /\/blocked/);
    assert.equal(commands(['update', 'example', '--job-host', 'publisher.example.net']).status, 'manual');
    assert.equal(scans(['--dry-run']).automated_sources.length, 0);
  } finally {
    for (const root of profiles) {
      assert.equal(path.dirname(root), path.join(engine, 'profiles'));
      fs.rmSync(root, { recursive: true, force: true });
    }
    fs.rmSync(temp, { recursive: true, force: true });
  }
});
