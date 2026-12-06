import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {runHookAction} from './hook-dispatch.mjs';
const temporaryRoot=process.env.CAREER_OPS_HOOK_TEST_TEMP_ROOT||os.tmpdir();
const root=fs.mkdtempSync(path.join(temporaryRoot,'career-hook-'));
try{
  const alpha=path.join(root,'profiles','alpha'),beta=path.join(root,'profiles','beta');
  for(const [id,dir]of [['alpha',alpha],['beta',beta]]){fs.mkdirSync(path.join(dir,'data'),{recursive:true});fs.writeFileSync(path.join(dir,'workspace.json'),JSON.stringify({schema_version:1,profile_id:id}));fs.writeFileSync(path.join(dir,'cv.md'),id+' original master');}
  fs.mkdirSync(path.join(root,'data'));fs.writeFileSync(path.join(root,'cv.md'),'legacy original master');
  const calls=[],execute=async request=>{calls.push(request);return {status:0};};
  let result=await runHookAction(root,'pre-pipeline',{tool_input:{file_path:path.join(alpha,'data','pipeline.md')}},{env:{},execute});
  assert.equal(result.profile_id,'alpha');assert.equal(calls[0].context.workspaceRoot,alpha);assert.ok(calls[0].args.includes('--apply'));
  await runHookAction(root,'pre-pipeline',{tool_input:{file_path:path.join(beta,'data','pipeline.md.bak')}},{env:{},execute});assert.equal(calls.length,1);
  result=await runHookAction(root,'cv-protect',{tool_input:{file_path:path.join(alpha,'cv.md')}},{env:{},execute});assert.equal(result.status,2);
  if(process.platform==='win32'||/^\/mnt\/[a-z]\//i.test(root)){
    result=await runHookAction(root,'cv-protect',{tool_input:{file_path:path.join(root,'PROFILES','ALPHA','CV.md')}},{env:{},execute});assert.equal(result.status,2,'Windows filename and profile case aliases must preserve CV protection');
    await runHookAction(root,'pre-pipeline',{tool_input:{file_path:path.join(root,'PROFILES','ALPHA','DATA','PIPELINE.md')}},{env:{},execute});assert.equal(calls.at(-1).context.profileId,'alpha');calls.pop();
    result=await runHookAction(root,'cv-protect',{cwd:alpha,tool_input:{file_path:'CV.md'}},{env:{},execute});assert.equal(result.status,2,'Relative aliases use the actual workspace filesystem');
  }
  result=await runHookAction(root,'cv-protect',{tool_input:{file_path:path.join(alpha,'new','cv.md')}},{env:{},execute});assert.equal(result.status,0);
  await runHookAction(root,'post-write-verify',{tool_input:{file_path:path.join(beta,'output','Company','Role','resume.md')}},{env:{},execute});assert.equal(calls.at(-1).context.workspaceRoot,beta);
  await runHookAction(root,'session-end',{}, {env:{},execute});assert.equal(calls.length,2);
  await assert.rejects(()=>runHookAction(root,'session-end',{cwd:path.join(root,'profiles')},{env:{},execute}),/profile.*workspace|profile.*ID/i);assert.equal(calls.length,2);
  await runHookAction(root,'session-end',{cwd:alpha},{env:{},execute});assert.equal(calls.at(-1).context.workspaceRoot,alpha);
  assert.equal(fs.readFileSync(path.join(root,'cv.md'),'utf8'),'legacy original master');
  console.log('Existing hook routing tests passed: exact read/write targets, master protection and explicit session context.');
}finally{assert.ok(root.startsWith(path.resolve(temporaryRoot)+path.sep));fs.rmSync(root,{recursive:true,force:true});}
