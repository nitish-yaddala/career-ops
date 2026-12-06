#!/usr/bin/env node
import { runtimeContext, lockRuntime, childEnvironment, workspaceFile } from './lib/runtime-context.mjs';
/**
 * jd-quality-gate.mjs -- Phase 3b: filter bad JDs before AI evaluation.
 *
 * Runs after fetch-jds.mjs, before jd-evaluator agents. Scans every file in
 * jds/ and marks pipeline.md entries as [!] when the fetched content is:
 *   - Too short  (< 300 chars of body text)
 *   - A "job removed / position filled" page
 *   - Blank / whitespace only
 *
 * Also deletes the bad jds/ file so it never occupies an evaluator batch slot.
 *
 * Usage:
 *   node jd-quality-gate.mjs            # filter all jds/ files
 *   node jd-quality-gate.mjs --dry-run  # report only, no writes
 */

import fs   from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const RUNTIME = runtimeContext(import.meta.url);
const ENGINE_ROOT = RUNTIME.engineRoot;
const __dirname = RUNTIME.workspaceRoot;
const PIPELINE  = path.join(__dirname, 'data/pipeline.md');
const JDS_DIR   = path.join(__dirname, 'jds');
const DRY_RUN   = RUNTIME.args.includes('--dry-run');
lockRuntime(RUNTIME, {write: !DRY_RUN});

const MIN_TEXT_LENGTH = 300;

const DEAD_PATTERNS = [
  /this job (is|has been) (no longer |)available/i,
  /this (position|posting|job|role) (is|has been) (closed|filled|removed|expired)/i,
  /job (is )?no longer (available|open)/i,
  /this posting has (expired|been removed)/i,
  /job listing (was |has been |)removed/i,
  /position has been filled/i,
  /no longer accepting applications/i,
  /^404/,
  /page not found/i,
];

if (!fs.existsSync(JDS_DIR)) {
  console.log('jds/ directory not found -- nothing to gate');
  process.exit(0);
}

const files = fs.readdirSync(JDS_DIR).filter(f => f.endsWith('.md'));
if (files.length === 0) {
  console.log('No JD files found in jds/ -- nothing to gate');
  process.exit(0);
}

let pipeline = fs.readFileSync(PIPELINE, 'utf8');

let checked = 0, passed = 0, filtered = 0;
const filteredEntries = [];

for (const file of files) {
  const filePath = workspaceFile(RUNTIME,'jds',file);
  const raw = fs.readFileSync(filePath, 'utf8');
  checked++;

  // Extract URL from file header line: **URL:** https://...
  const urlMatch = raw.match(/^\*\*URL:\*\*\s*(https?:\/\/[^\s]+)/m);
  const url = urlMatch?.[1]?.trim() || null;

  // Extract body text -- everything after the --- separator
  const sepIdx = raw.indexOf('\n---\n');
  const text   = (sepIdx >= 0 ? raw.slice(sepIdx + 5) : raw).trim();

  // Quality checks
  let failReason = null;

  if (text.length < MIN_TEXT_LENGTH) {
    failReason = `text too short (${text.length} chars < ${MIN_TEXT_LENGTH})`;
  } else {
    const sample = text.slice(0, 800);
    for (const pat of DEAD_PATTERNS) {
      if (pat.test(sample)) {
        failReason = `dead posting: "${sample.slice(0, 70).replace(/\n/g, ' ').trim()}..."`;
        break;
      }
    }
  }

  if (!failReason) {
    passed++;
    continue;
  }

  // Failed quality gate
  filtered++;
  filteredEntries.push({ file, url, reason: failReason });
  console.log(`  [!] ${file} -- ${failReason}`);

  if (!DRY_RUN) {
    // Update pipeline.md: [ ] -> [!] with quality-gate annotation
    if (url) {
      // Use plain string replace — URL is a literal, no regex needed
      const freshMarker = `- [ ] ${url}`;
      if (pipeline.includes(freshMarker)) {
        pipeline = pipeline.replace(freshMarker, `- [!] ${url} | quality-gate: ${failReason}`);
      }
    }
    // Delete the bad jds/ file -- frees batch slot
    fs.unlinkSync(filePath);
  }
}

if (!DRY_RUN && filtered > 0) {
  fs.writeFileSync(PIPELINE, pipeline);
}

console.log('');
console.log('QUALITY GATE COMPLETE');
console.log(`Checked:  ${checked}`);
console.log(`Passed:   ${passed} -- ready for evaluation`);
console.log(`Filtered: ${filtered} -- marked [!] in pipeline.md, jds/ files removed`);
if (filteredEntries.length > 0) {
  console.log('Filtered entries:');
  filteredEntries.forEach(e => console.log(`  [!] ${e.file} -- ${e.reason}`));
}

process.exit(filtered > 0 ? 1 : 0);
