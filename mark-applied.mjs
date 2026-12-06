#!/usr/bin/env node
import { runtimeContext, lockRuntime, childEnvironment, workspaceFile } from './lib/runtime-context.mjs';
/**
 * Match staged application folders to tracker rows and mark Evaluated as Applied.
 *
 * Writes are opt-in:
 *   node mark-applied.mjs
 *   node mark-applied.mjs --dry-run
 *   node mark-applied.mjs --apply
 *   node mark-applied.mjs --apply --date 2026-04-30
 */

import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { loadCandidateConfig } from './lib/candidate-config.mjs';

const RUNTIME = runtimeContext(import.meta.url);
const ENGINE_ROOT = RUNTIME.engineRoot;
const PROJECT_ROOT = RUNTIME.workspaceRoot;

function normalize(value) {
  return value.toLocaleLowerCase()
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function similarity(left, right) {
  const a = normalize(left);
  const b = normalize(right);
  if (a === b) return 1;
  const aTokens = new Set(a.split(' ').filter(word => word.length > 2));
  const bTokens = new Set(b.split(' ').filter(word => word.length > 2));
  const intersection = [...aTokens].filter(word => bTokens.has(word)).length;
  const union = new Set([...aTokens, ...bTokens]).size;
  return union === 0 ? 0 : intersection / union;
}

export function parseFolderName(name) {
  const contract = name.match(/^(.+?)\s+-\s+\[C\]\s+(.+)$/i);
  if (contract) return { company: contract[1].trim(), role: contract[2].trim() };
  const regular = name.match(/^(.+?)\s+-\s+(.+)$/);
  if (regular) return { company: regular[1].trim(), role: regular[2].trim() };
  return { company: name.trim(), role: '' };
}

function parseTrackerRow(line, lineIdx) {
  if (!line.startsWith('| ') || line.startsWith('| #') || line.startsWith('|---')) {
    return null;
  }
  const cells = line.split('|');
  if (cells.length < 8) return null;
  return {
    lineIdx,
    line,
    cells,
    company: cells[3].trim(),
    role: cells[4].trim(),
    status: cells[6].trim(),
  };
}

function findMatch(lines, company, role, claimedRows) {
  const matches = [];
  for (let index = 0; index < lines.length; index++) {
    if (claimedRows.has(index)) continue;
    const row = parseTrackerRow(lines[index], index);
    if (!row) continue;
    const companyScore = similarity(company, row.company);
    const roleScore = similarity(role, row.role);
    const score = (companyScore + roleScore) / 2;
    if (score < 0.4) continue;
    matches.push({
      ...row,
      score,
      exactCompany: normalize(company) === normalize(row.company),
      exactRole: normalize(role) === normalize(row.role),
    });
  }
  matches.sort((left, right) => (
    Number(right.exactCompany) - Number(left.exactCompany)
    || Number(right.exactRole) - Number(left.exactRole)
    || right.score - left.score
    || left.lineIdx - right.lineIdx
  ));
  return matches[0] || null;
}

export function updateAppliedStatuses(content, folderNames) {
  const lines = content.split('\n');
  const updatedLines = [...lines];
  const changes = [];
  const unmatched = [];
  const skipped = [];
  const claimedRows = new Set();

  for (const folder of [...folderNames].sort((a, b) => a.localeCompare(b))) {
    const { company, role } = parseFolderName(folder);
    const match = findMatch(lines, company, role, claimedRows);
    if (!match) {
      unmatched.push(folder);
      continue;
    }
    claimedRows.add(match.lineIdx);

    if (match.status.toLocaleLowerCase() !== 'evaluated') {
      skipped.push({ folder, company: match.company, role: match.role, status: match.status });
      continue;
    }

    const cells = updatedLines[match.lineIdx].split('|');
    const statusCell = cells[6].match(/^(\s*)evaluated(\s*)$/i);
    if (!statusCell) {
      unmatched.push(`${folder} (status column not found)`);
      continue;
    }
    cells[6] = `${statusCell[1]}Applied${statusCell[2]}`;
    const original = updatedLines[match.lineIdx];
    updatedLines[match.lineIdx] = cells.join('|');
    changes.push({
      folder,
      company: match.company,
      role: match.role,
      from: original,
      to: updatedLines[match.lineIdx],
      lineIdx: match.lineIdx,
    });
  }

  return {
    content: updatedLines.join('\n'),
    changes,
    unmatched,
    skipped,
  };
}

function getStagedFolders(stagingRoot) {
  if (!fs.existsSync(stagingRoot)) {
    throw new Error(`Configured staging directory not found: ${stagingRoot}`);
  }
  return fs.readdirSync(stagingRoot, { withFileTypes: true })
    .filter(entry => entry.isDirectory())
    .map(entry => entry.name);
}

function getDateArg(args) {
  const equalsArg = args.find(arg => arg.startsWith('--date='));
  if (equalsArg) return equalsArg.slice('--date='.length);
  const index = args.indexOf('--date');
  if (index >= 0) return args[index + 1] || '';
  return new Date().toISOString().slice(0, 10);
}

async function main() {
  lockRuntime(RUNTIME, {write:RUNTIME.args.includes('--apply')&&!RUNTIME.args.includes('--dry-run')});
  const config = loadCandidateConfig(PROJECT_ROOT);
  const args = RUNTIME.args;
  const apply = args.includes('--apply');
  const dryRun = args.includes('--dry-run');
  const date = getDateArg(args);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) {
    throw new Error('--date must use YYYY-MM-DD.');
  }

  const applicationsPath = [
    path.join(PROJECT_ROOT, 'data', 'applications.md'),
    path.join(PROJECT_ROOT, 'applications.md'),
  ].find(candidate => fs.existsSync(candidate));
  if (!applicationsPath) throw new Error('Application tracker not found.');

  const folders = getStagedFolders(config.paths.staging_root);
  const original = fs.readFileSync(applicationsPath, 'utf8');
  const result = updateAppliedStatuses(original, folders);

  console.log(`\n=== mark-applied.mjs — ${date} ===`);
  console.log(`Staged folders:     ${folders.length}`);
  console.log(`Matches to update:  ${result.changes.length}`);
  console.log(`Unmatched:          ${result.unmatched.length}`);

  for (const item of result.skipped) {
    console.log(`  SKIP (already ${item.status}): ${item.company} / ${item.role}`);
  }
  if (result.changes.length > 0) {
    console.log('\nChanges:');
    for (const change of result.changes) {
      console.log(`  ✓ ${change.company} / ${change.role}  [Evaluated → Applied]`);
    }
  }
  if (result.unmatched.length > 0) {
    console.log('\nCould not match:');
    for (const item of result.unmatched) console.log(`  ? ${item}`);
  }

  if (!apply || dryRun) {
    console.log('\nNo changes written. Run with --apply to write.');
    return;
  }
  if (result.changes.length === 0) {
    console.log('\nNo Evaluated entries found matching staged folders.');
    return;
  }

  fs.writeFileSync(applicationsPath, result.content, 'utf8');
  console.log(`\n✓ Written ${result.changes.length} status updates to ${applicationsPath}`);
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main().catch(error => {
    console.error(error.message || error);
    process.exit(1);
  });
}
