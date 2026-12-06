#!/usr/bin/env node
import { runtimeContext, lockRuntime, childEnvironment, workspaceFile, acquireMutationLock } from './lib/runtime-context.mjs';
// Atomic targeted line updates for data/pipeline.md.

import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const RUNTIME = runtimeContext(import.meta.url);
const ENGINE_ROOT = RUNTIME.engineRoot;
const PROJECT_ROOT = RUNTIME.workspaceRoot;
const PIPELINE_PATH = path.join(PROJECT_ROOT, 'data', 'pipeline.md');

function applyOneUpdate(raw, { url, from = '[ ]', to, append = '' }) {
  if (!url || !to) throw new Error('--url and --to are required');
  const marker = `- ${from}`;
  let matches = 0;
  const lines = raw.split('\n').map(line => {
    if (!line.includes(url) || !line.includes(marker)) return line;
    matches++;
    let updated = line.replace(marker, `- ${to}`);
    if (append) {
      const suffix = append.trim();
      const trimmed = updated.trimEnd();
      updated = trimmed.includes(suffix) ? trimmed : `${trimmed} ${suffix}`;
    }
    return updated;
  });
  if (matches === 0) {
    throw new Error(`No line matches url="${url}" with marker "- ${from}"`);
  }
  return { content: lines.join('\n'), matches };
}

export function applyPipelineUpdates(raw, updates) {
  if (!Array.isArray(updates) || updates.length === 0) {
    throw new Error('At least one pipeline update is required.');
  }
  let content = raw;
  const results = [];
  for (const update of updates) {
    const result = applyOneUpdate(content, update);
    content = result.content;
    results.push({ update, matches: result.matches });
  }
  return { content, results };
}

export function atomicWriteFile(filePath, content) {
  const directory = path.dirname(filePath);
  const base = path.basename(filePath);
  const tempPath = path.join(
    directory,
    `.${base}.${process.pid}.${Date.now()}.tmp`,
  );
  const mode = fs.statSync(filePath).mode;
  let descriptor;
  try {
    descriptor = fs.openSync(tempPath, 'wx', mode);
    fs.writeFileSync(descriptor, content, 'utf8');
    fs.fsyncSync(descriptor);
    fs.closeSync(descriptor);
    descriptor = undefined;
    fs.renameSync(tempPath, filePath);
  } catch (error) {
    if (descriptor !== undefined) fs.closeSync(descriptor);
    if (fs.existsSync(tempPath)) fs.unlinkSync(tempPath);
    throw error;
  }
}

export function updatePipelineFile(filePath, updates, options = {}) {
  const mutation = acquireMutationLock(filePath,options);
  try {
  const original = fs.readFileSync(filePath, 'utf8');
  const result = applyPipelineUpdates(original, updates);
  atomicWriteFile(filePath, result.content);
  return result;
  } finally { mutation.release(); }
}

function getArg(args, name) {
  const index = args.indexOf(`--${name}`);
  return index >= 0 ? args[index + 1] : null;
}

async function main() {
  lockRuntime(RUNTIME, {write: true});
  const args = RUNTIME.args;
  const batchFile = getArg(args, 'batch-file');
  let updates;
  if (batchFile) {
    updates = JSON.parse(fs.readFileSync(workspaceFile(RUNTIME,batchFile), 'utf8'));
    if (!Array.isArray(updates)) throw new Error('batch-file must be a JSON array');
  } else {
    const url = getArg(args, 'url');
    const to = getArg(args, 'to');
    if (!url || !to) {
      throw new Error(
        'Usage:\n'
        + '  node pipeline-updater.mjs --url "<fragment>" --to "[→]" [--from "[ ]"] [--append "| suffix"]\n'
        + '  node pipeline-updater.mjs --batch-file updates.json',
      );
    }
    updates = [{
      url,
      from: getArg(args, 'from') ?? '[ ]',
      to,
      append: getArg(args, 'append') ?? '',
    }];
  }

  const result = updatePipelineFile(PIPELINE_PATH, updates);
  for (const item of result.results) {
    const { url, from = '[ ]', to } = item.update;
    const preview = url.length > 60 ? `${url.slice(0, 57)}...` : url;
    console.log(`OK  [${from}] → [${to}]  ${preview} (${item.matches})`);
  }
  if (batchFile) console.log(`Batch done: ${result.results.length}/${updates.length} updated`);
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main().catch(error => {
    console.error(`ERROR: ${error.message || error}`);
    process.exit(1);
  });
}
