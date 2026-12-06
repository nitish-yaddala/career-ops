import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {inspectPolicyDependencies} from './lib/policy-dependencies.mjs';
const root=fs.mkdtempSync(path.join(os.tmpdir(),'career-policy-'));
try{
  const dir=path.join(root,'skills','resume');fs.mkdirSync(dir,{recursive:true});
  fs.writeFileSync(path.join(dir,'workflow.md'),'Read references/guide.md and references/../../private.md.');
  assert.deepEqual(inspectPolicyDependencies(root).missing,['references/../../private.md','references/guide.md']);
  fs.mkdirSync(path.join(dir,'references'));fs.writeFileSync(path.join(dir,'references','guide.md'),'Shared authoritative guidance.');
  const result=inspectPolicyDependencies(root);assert.equal(result.references.find(edge=>edge.reference==='references/guide.md').available,true);assert.deepEqual(result.missing,['references/../../private.md']);
  console.log('Policy dependency inventory tests passed.');
}finally{assert.ok(root.startsWith(path.resolve(os.tmpdir())+path.sep));fs.rmSync(root,{recursive:true,force:true});}
