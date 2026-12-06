#!/usr/bin/env node
import { runtimeContext, lockRuntime, childEnvironment, workspaceFile } from './lib/runtime-context.mjs';
import { getMasterResumeStatus } from './lib/master-resume.mjs';

import { existsSync } from 'fs';
import { dirname, relative, resolve } from 'path';
import { fileURLToPath } from 'url';
import {
  CandidateConfigError,
  loadCandidateConfig,
} from './lib/candidate-config.mjs';

const RUNTIME = runtimeContext(import.meta.url);
const ENGINE_ROOT = RUNTIME.engineRoot;
const ROOT = RUNTIME.workspaceRoot;

function usage() {
  console.log(`Usage:
  node candidate-context.mjs --json
  node candidate-context.mjs --status [--json]

--json    Emit the canonical agent context as JSON and fail closed when it is not ready.
--status  Report readiness errors for onboarding without failing the process.`);
}

function pathValue(root, absolute) {
  return {
    relative: relative(root, absolute).replaceAll('\\', '/'),
    absolute,
  };
}

function optionalPath(root, relativePath) {
  const absolute = resolve(root, relativePath);
  return {
    ...pathValue(root, absolute),
    present: existsSync(absolute),
  };
}

function buildContext(config) {
  const root = config.root;
  const requestedArtifacts = config.document_readiness.requested_artifacts;
  const documentsRequested = requestedArtifacts.length > 0;
  const errors = [
    ...(config.cv.present ? [] : ['Missing private factual resume: cv.md.']),
    ...(config.master.ready ? [] : config.master.errors),
    ...(documentsRequested ? config.document_readiness.errors : []),
  ];

  return {
    schema_version: 1,
    workspace: {profile_id:RUNTIME.profileId, legacy:RUNTIME.legacy, engine_root:RUNTIME.engineRoot, workspace_root:root},
    master: config.master,
    ready: errors.length === 0,
    errors,
    warnings: config.warnings,
    project: pathValue(root, root),
    sources: {
      profile: optionalPath(root, 'config/profile.yml'),
      documents: optionalPath(root, 'config/documents.yml'),
      master: optionalPath(root, 'master-resume.yml'),
      intake: optionalPath(root, 'data/intake.json'),
      cv: {
        ...pathValue(root, config.cv.path),
        present: config.cv.present,
      },
      evidence: {
        relative: config.evidence.source_path,
        absolute: config.evidence.resolved_source_path,
        present: config.evidence.available,
      },
      stories: [
        optionalPath(root, 'interview-prep/story-bank.md'),
        optionalPath(root, 'data/story-bank.md'),
      ],
    },
    contact: config.contact,
    header: config.header,
    targets: {
      roles: config.profile.target_roles ?? {},
      narrative: config.profile.narrative ?? {},
      preferences: config.profile.search_preferences ?? {},
      location: config.profile.location ?? {},
      compensation: config.profile.compensation ?? {},
    },
    expected_employers: config.cv.expected_employers,
    artifacts: config.artifacts,
    evidence: {
      include: config.evidence.include,
      enabled: config.evidence.enabled,
      title: config.evidence.title,
      source: {
        relative: config.evidence.source_path,
        absolute: config.evidence.resolved_source_path,
      },
      available: config.evidence.available,
    },
    paths: {
      output_root: pathValue(root, config.paths.output_root),
      staging_root: pathValue(root, config.paths.staging_root),
      interview_root: pathValue(root, config.paths.interview_root),
    },
    document_readiness: {
      requested: documentsRequested,
      requested_artifacts: requestedArtifacts,
      ready: config.document_readiness.valid && config.cv.present && config.master.ready,
      errors: config.document_readiness.errors,
      warnings: config.document_readiness.warnings,
    },
  };
}

function printHuman(context) {
  console.log(`Workspace: ${RUNTIME.legacy ? 'legacy root (intake unreviewed)' : RUNTIME.profileId}`);
  console.log(`Candidate context: ${context.ready ? 'ready' : 'not ready'}`);
  if (context.sources?.cv) {
    console.log(`CV: ${context.sources.cv.present ? 'ready' : 'missing'}`);
  }
  if (context.document_readiness?.requested_artifacts) {
    console.log(`Requested artifacts: ${context.document_readiness.requested_artifacts.join(', ') || 'none'}`);
  }
  for (const error of context.errors) console.log(`ERROR: ${error}`);
  for (const warning of context.warnings) console.log(`WARN: ${warning}`);
}

function errorStatus(error) {
  const details = error instanceof CandidateConfigError && error.details.length > 0
    ? error.details
    : [error.message];
  return {
    schema_version: 1,
    workspace: {profile_id:RUNTIME.profileId,legacy:RUNTIME.legacy,engine_root:RUNTIME.engineRoot,workspace_root:ROOT},
    master: getMasterResumeStatus(ROOT),
    sources: {profile:optionalPath(ROOT,'config/profile.yml'),documents:optionalPath(ROOT,'config/documents.yml'),cv:optionalPath(ROOT,'cv.md'),master:optionalPath(ROOT,'master-resume.yml'),intake:optionalPath(ROOT,'data/intake.json')},
    ready: false,
    errors: details,
    warnings: [],
  };
}

function main() {
  const args = new Set(RUNTIME.args);
  if (args.has('--help') || args.has('-h')) {
    usage();
    return;
  }

  const statusMode = args.has('--status');
  const jsonMode = args.has('--json');
  const supported = new Set(['--status', '--json']);
  const unknown = [...args].filter(arg => !supported.has(arg));
  if (unknown.length > 0) {
    throw new CandidateConfigError(`Unknown argument(s): ${unknown.join(', ')}.`);
  }

  try {
    const config = loadCandidateConfig(ROOT, { requireCv: false });
    const context = buildContext(config);
    if (jsonMode) console.log(JSON.stringify(context, null, 2));
    else printHuman(context);

    if (!statusMode && !context.ready) {
      throw new CandidateConfigError(
        `Candidate context is not ready: ${context.errors.join(' ')}`,
        context.errors,
      );
    }
  } catch (error) {
    if (statusMode) {
      const context = errorStatus(error);
      if (jsonMode) console.log(JSON.stringify(context, null, 2));
      else printHuman(context);
      return;
    }
    throw error;
  }
}

try {
  main();
} catch (error) {
  console.error(error.message);
  if (error instanceof CandidateConfigError) {
    for (const detail of error.details) console.error(`- ${detail}`);
  }
  process.exitCode = 1;
}
