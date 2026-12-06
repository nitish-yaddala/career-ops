import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import crypto from 'node:crypto';
import {spawnSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
import {inspectPolicyDependencies} from './lib/policy-dependencies.mjs';
const engine=path.dirname(fileURLToPath(import.meta.url));
const temp=fs.mkdtempSync(path.join(os.tmpdir(),'career-export-'));
function exportCopy(source,destination){return spawnSync(process.execPath,[path.join(source,'portable-export.mjs'),'--output',destination],{cwd:source,encoding:'utf8',timeout:120000,maxBuffer:10*1024*1024});}
try {
  const clean=path.join(temp,'clean');const first=exportCopy(engine,clean);assert.equal(first.status,0,first.stderr);
  // The portable copy reuses installed dependencies for this offline integration test.
  const modules=path.join(clean,'node_modules');fs.symlinkSync(path.join(engine,'node_modules'),modules,process.platform==='win32'?'junction':'dir');
  const created=spawnSync(process.execPath,[path.join(clean,'career-ops.mjs'),'profile','create','portable-person','--preset','security'],{cwd:clean,encoding:'utf8',timeout:30000});assert.equal(created.status,0,created.stderr);
  assert.ok(fs.existsSync(path.join(clean,'profiles/portable-person/master-resume.yml')),'Portable engine initializes the comprehensive master contract');
  const intake=spawnSync(process.execPath,[path.join(clean,'master-resume.mjs'),'questions','--profile','portable-person','--json'],{cwd:clean,encoding:'utf8',timeout:30000});assert.equal(intake.status,0,intake.stderr);assert.match(intake.stdout,/master resume|career.history/i);
  const runtime=spawnSync(process.execPath,[path.join(clean,'test-profile-runtime.mjs')],{cwd:clean,encoding:'utf8',timeout:180000,maxBuffer:10*1024*1024});assert.equal(runtime.status,0,runtime.stderr+runtime.stdout);
  const candidate=path.join(clean,'profiles','example','config');fs.mkdirSync(candidate,{recursive:true});
  const canary='PrivatePerson'+crypto.randomBytes(12).toString('hex');
  fs.writeFileSync(path.join(candidate,'profile.yml'),`candidate:\n  full_name: ${canary}\n  email: ${canary.toLowerCase()}@example.test\n`);
  fs.writeFileSync(path.join(clean,'profiles','example','cv.md'),canary+' private factual inventory');
  const output=path.join(temp,'second');const safe=exportCopy(clean,output);assert.equal(safe.status,0,safe.stderr);
  assert.equal(fs.existsSync(path.join(output,'profiles')),false);
  assert.equal(fs.existsSync(path.join(output,'config/legacy-company-inventory.json')),false);
  const manifest=JSON.parse(fs.readFileSync(path.join(output,'SOURCE-MANIFEST.json')));
  const sourceDependencies=inspectPolicyDependencies(engine),exportDependencies=inspectPolicyDependencies(output);
  assert.deepEqual(exportDependencies.missing,sourceDependencies.missing,'Export preserves shared policy reference availability');
  for(const reference of sourceDependencies.references.filter(reference=>reference.available))assert.ok(manifest.files.some(file=>file.path==='skills/resume/'+reference.reference&&file.sha256===reference.sha256),'Export includes the actual shared reference revision');
  assert.ok(manifest.files.some(f=>f.path==='schemas/master-resume.schema.json'));
  assert.ok(manifest.files.some(f=>f.path==='career-ops.mjs'));
  assert.equal(JSON.stringify(manifest).includes(canary),false);
  const externalReference=path.join(temp,'external-reference');fs.mkdirSync(externalReference);fs.writeFileSync(path.join(externalReference,'action-verbs.md'),'External shared reference fixture.');
  const referenceLink=path.join(clean,'skills','resume','references'),referenceBackup=path.join(clean,'skills','resume','references-saved');
  const hadReferences=fs.existsSync(referenceLink);if(hadReferences)fs.renameSync(referenceLink,referenceBackup);
  fs.symlinkSync(externalReference,referenceLink,process.platform==='win32'?'junction':'dir');
  const linked=exportCopy(clean,path.join(temp,'linked-reference'));assert.notEqual(linked.status,0);assert.match(linked.stderr,/symlink/i);fs.unlinkSync(referenceLink);
  if(hadReferences)fs.renameSync(referenceBackup,referenceLink);
  fs.appendFileSync(path.join(clean,'README.md'),'\n'+canary+'\n');
  const rejected=path.join(temp,'rejected');const bad=exportCopy(clean,rejected);
  assert.notEqual(bad.status,0);assert.match(bad.stderr,/candidate name|identity/i);assert.equal(bad.stderr.includes(canary),false);
  assert.equal(fs.existsSync(rejected),false);
  console.log('Profile export tests passed: excluded workspaces, parent symlinks, and identity contamination in allowed files.');
} finally {fs.rmSync(temp,{recursive:true,force:true});}
