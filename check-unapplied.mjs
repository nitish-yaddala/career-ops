#!/usr/bin/env node
import { runtimeContext, lockRuntime, childEnvironment, workspaceFile } from './lib/runtime-context.mjs';
/**
 * Verify the configured application staging directory.
 *
 * Usage:
 *   node check-unapplied.mjs
 *   node check-unapplied.mjs --fix
 */

import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { loadCandidateConfig } from './lib/candidate-config.mjs';

const RUNTIME = runtimeContext(import.meta.url);
const ENGINE_ROOT = RUNTIME.engineRoot;
const PROJECT_ROOT = RUNTIME.workspaceRoot;

export function inspectStaging(config, { fix = false } = {}) {
  const base = config.paths.staging_root;
  if (!fs.existsSync(base)) {
    throw new Error(`Configured staging directory not found: ${base}`);
  }

  const entries = fs.readdirSync(base, { withFileTypes: true });
  const looseFiles = entries.filter(entry => entry.isFile());
  const subfolders = entries.filter(entry => entry.isDirectory());
  const unsupported = entries.filter(entry => !entry.isFile() && !entry.isDirectory());
  let issues = 0;

  console.log(`\nStaging Health Check — ${base}`);
  console.log('─'.repeat(60));
  console.log(`Subfolders: ${subfolders.length} | Loose files: ${looseFiles.length}`);

  if (looseFiles.length > 0) {
    console.log(`\n⚠️  LOOSE FILES in staging root (${looseFiles.length}):`);
    for (const entry of looseFiles) {
      console.log(`   ${entry.name}`);
      issues++;
      if (fix) {
        fs.unlinkSync(path.join(base, entry.name));
        console.log('   → deleted');
      }
    }
    if (!fix) console.log('   Run with --fix to delete only these loose files.');
  }

  if (unsupported.length > 0) {
    console.log(`\n⚠️  UNSUPPORTED entries (${unsupported.length}); no changes made:`);
    for (const entry of unsupported) {
      console.log(`   ${entry.name}`);
      issues++;
    }
  }

  const missingPdf = [];
  const empty = [];
  const healthy = [];
  for (const folder of subfolders) {
    const dir = path.join(base, folder.name);
    const contents = fs.readdirSync(dir);
    if (contents.length === 0) {
      empty.push(folder.name);
      issues++;
      continue;
    }
    const resumePdf = contents.find(file => (
      file.toLocaleLowerCase().endsWith('.pdf')
      && file.toLocaleLowerCase().includes('resume')
    ));
    if (!resumePdf) {
      missingPdf.push(folder.name);
      issues++;
    } else {
      healthy.push({ folder: folder.name, resumePdf });
    }
  }

  if (empty.length > 0) {
    console.log(`\n⚠️  EMPTY subfolders (${empty.length}); directories are never deleted:`);
    for (const name of empty) console.log(`   ${name}`);
  }

  if (missingPdf.length > 0) {
    console.log(`\n⚠️  MISSING PDF resume (${missingPdf.length}):`);
    for (const name of missingPdf) {
      const files = fs.readdirSync(path.join(base, name)).join(', ');
      console.log(`   ${name}`);
      console.log(`     Contents: ${files || '(empty)'}`);
    }
    const outputExample = path.join(
      path.relative(config.root, config.paths.output_root),
      'Company',
      'Role',
    );
    console.log(`\n   To fix: node generate-html-pdf.mjs "${outputExample}"`);
  }

  if (healthy.length > 0) {
    console.log(`\n✅ Healthy folders (${healthy.length}):`);
    for (const item of healthy) {
      const size = Math.round(
        fs.statSync(path.join(base, item.folder, item.resumePdf)).size / 1024,
      );
      console.log(`   ${item.folder} — ${item.resumePdf} (${size}KB)`);
    }
  }

  console.log(`\n${issues === 0 ? '✅ All clean.' : `⚠️  ${issues} issue(s) found.`}`);
  if (issues > 0 && !fix) console.log('Run with --fix to remove loose files only.');
  return { issues, looseFiles: looseFiles.map(entry => entry.name), empty, missingPdf };
}

async function main() {
  lockRuntime(RUNTIME, {write: RUNTIME.args.includes('--fix')});
  const config = loadCandidateConfig(PROJECT_ROOT);
  inspectStaging(config, { fix: RUNTIME.args.includes('--fix') });
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main().catch(error => {
    console.error(error.message || error);
    process.exit(1);
  });
}
