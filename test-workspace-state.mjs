import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { acquireWorkspaceLock, atomicJson, readJson, fileHash, assertRunIdentity } from './lib/workspace-state.mjs';
const root=fs.mkdtempSync(path.join(os.tmpdir(),'career-state-'));
try {
  const context={workspaceRoot:root,profileId:'alpha'};
  const lock=acquireWorkspaceLock(context);
  assert.throws(()=>acquireWorkspaceLock(context),/busy/i);
  const child=acquireWorkspaceLock(context,{token:lock.token}); child.release();
  assert.throws(()=>acquireWorkspaceLock(context,{token:'wrong'}),/busy/i);
  atomicJson(root,'data/runs/example.json',{profile_id:'alpha',run_id:'example',value:1});
  const saved=readJson(root,'data/runs/example.json');
  assert.equal(saved.value,1); assertRunIdentity(saved,context,'example');
  assert.throws(()=>assertRunIdentity(saved,{...context,profileId:'beta'},'example'),/profile/i);
  assert.throws(()=>atomicJson(root,'../escape.json',{}),/inside|outside/i);
  const before=fileHash(path.join(root,'data/runs/example.json'));
  atomicJson(root,'data/runs/example.json',{...saved,value:2});
  assert.notEqual(fileHash(path.join(root,'data/runs/example.json')),before);
  assert.equal(fs.readdirSync(path.join(root,'data/runs')).some(n=>n.endsWith('.tmp')),false);
  lock.release(); acquireWorkspaceLock(context).release();
  console.log('Workspace state tests passed.');
} finally {fs.rmSync(root,{recursive:true,force:true});}
