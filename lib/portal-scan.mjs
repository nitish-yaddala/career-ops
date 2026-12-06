import fs from 'node:fs';
import { workspaceFile, sourceMatches, sourceLocationMatches } from './runtime-context.mjs';
import { appendScanHistory } from './scan-history.mjs';
import { atomicWriteFile } from '../pipeline-updater.mjs';
import { readPortalListings } from './portal-reader.mjs';

function previouslySeen(context) {
  const urls = new Set();
  for (const name of ['data/pipeline.md', 'data/scan-history.tsv', 'data/applications.md']) {
    const file = workspaceFile(context, name);
    if (!fs.existsSync(file)) continue;
    for (const match of fs.readFileSync(file, 'utf8').matchAll(/https?:\/\/[^\s|<>]+/g)) urls.add(match[0]);
  }
  return urls;
}

export async function scanPortal(runtime, resolved, portal) {
  const context = { ...runtime, source: { resolved } };
  const { jobs, pages, truncated } = await readPortalListings(portal);
  const seen = previouslySeen(context);
  const now = new Date();
  const minimumDate = new Date(now.getTime() - (resolved.config.scan?.days ?? 7) * 86_400_000).toISOString().slice(0, 10);
  const selected = jobs.filter(job => !seen.has(job.url)
    && sourceMatches(context, job.title, job.company)
    && (!job.location || resolved.locations.some(location => sourceLocationMatches(context, job.location, location)) || !resolved.locations.length)
    && (!job.date || job.date >= minimumDate));

  if (selected.length) {
    const pipeline = workspaceFile(context, 'data/pipeline.md');
    const history = workspaceFile(context, 'data/scan-history.tsv');
    const existing = fs.readFileSync(pipeline, 'utf8');
    const label = `portal-${portal.id}`;
    const rows = selected.map(job =>
      `- [ ] ${job.url}  <!-- ${job.company || 'Unknown company'} — ${job.title} | ${job.location || 'Unknown location'} | ${label} -->`
    );
    atomicWriteFile(pipeline, existing + `\n\n# Portal scan — ${portal.id}\n\n` + rows.join('\n') + '\n');
    const header = fs.existsSync(history) && fs.statSync(history).size > 0
      ? '' : 'url\ttitle\tcompany\tlocation\tpostedDate\tsource\tscannedAt\n';
    appendScanHistory(history, header + selected.map(job =>
      [job.url, job.title, job.company, job.location, job.date, label, now.toISOString()].join('\t')
    ).join('\n') + '\n');
  }
  return {
    status: 'complete', method: portal.recipe.kind, pages,
    listings_seen: jobs.length, added: selected.length, truncated
  };
}
