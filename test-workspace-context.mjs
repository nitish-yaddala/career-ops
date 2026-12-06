import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { resolveWorkspaceContext, createProfile, listProfiles, workspaceEnvironment } from './lib/workspace-context.mjs';

const engine = path.dirname(fileURLToPath(import.meta.url));
const scratch = fs.mkdtempSync(path.join(os.tmpdir(), 'career-workspace-'));
try {
  const cleanEnv = {};
  assert.equal(resolveWorkspaceContext(engine,{argv:[],env:cleanEnv}).legacy,true);
  assert.throws(()=>resolveWorkspaceContext(engine,{argv:[],env:cleanEnv,requireProfile:true}),/profile/i);
  for(const id of ['../other','/outside','C:\\outside','CON','a/b','a\\b','a..b']) {
    assert.throws(()=>resolveWorkspaceContext(engine,{argv:['--profile',id],env:cleanEnv}),/profile/i);
  }
  assert.throws(()=>resolveWorkspaceContext(engine,{argv:['--profile','missing'],env:cleanEnv}),/exist|unknown/i);
  fs.mkdirSync(path.join(scratch,'profiles','alpha'),{recursive:true});
  fs.mkdirSync(path.join(scratch,'profiles','beta'),{recursive:true});
  for(const id of ['alpha','beta']) fs.writeFileSync(path.join(scratch,'profiles',id,'workspace.json'),JSON.stringify({schema_version:1,profile_id:id}));
  const alpha=resolveWorkspaceContext(scratch,{argv:['status','--profile','alpha','--json'],env:cleanEnv});
  const beta=resolveWorkspaceContext(scratch,{argv:['--profile=beta'],env:cleanEnv});
  assert.deepEqual(alpha.args,['status','--json']);
  assert.notEqual(alpha.workspaceRoot,beta.workspaceRoot);
  const child=workspaceEnvironment(alpha,{EXTRA:'allowed'});
  assert.equal(child.CAREER_OPS_PROFILE_ID,'alpha');
  assert.equal(resolveWorkspaceContext(scratch,{argv:[],env:child}).profileId,'alpha');
  assert.throws(()=>resolveWorkspaceContext(scratch,{argv:['--profile','beta'],env:child}),/conflict/i);
  assert.throws(()=>resolveWorkspaceContext(scratch,{argv:['--profile','alpha','--profile','alpha'],env:cleanEnv}),/once|duplicate/i);
  assert.throws(()=>resolveWorkspaceContext(scratch,{argv:[],env:{CAREER_OPS_WORKSPACE_ROOT:alpha.workspaceRoot}}),/incomplete|profile/i);
  assert.deepEqual(listProfiles(scratch),['alpha','beta']);
  assert.throws(()=>workspaceEnvironment(alpha,{CAREER_OPS_PROFILE_ID:'beta'}),/override|conflict/i);
  const escape=path.join(scratch,'outside'); fs.mkdirSync(escape);
  fs.symlinkSync(escape,path.join(scratch,'profiles','escaped'),process.platform==='win32'?'junction':'dir');
  assert.throws(()=>resolveWorkspaceContext(scratch,{argv:['--profile','escaped'],env:cleanEnv}),/symlink|outside|escape/i);
  const internal=path.join(scratch,'internal');fs.mkdirSync(internal);fs.writeFileSync(path.join(internal,'workspace.json'),JSON.stringify({schema_version:1,profile_id:'alias'}));
  fs.symlinkSync(internal,path.join(scratch,'profiles','alias'),process.platform==='win32'?'junction':'dir');
  assert.throws(()=>resolveWorkspaceContext(scratch,{argv:['--profile','alias'],env:cleanEnv}),/symlink/i);
  assert.throws(()=>createProfile(scratch,'alpha'),/exist/i);
  console.log('Workspace context tests passed.');
} finally {fs.rmSync(scratch,{recursive:true,force:true});}
