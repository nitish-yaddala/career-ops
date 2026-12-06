import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {chromium} from 'playwright';
import {runWorkflow,readRun} from './lib/stage-runner.mjs';
import {acquireWorkspaceLock} from './lib/workspace-state.mjs';
const root=fs.mkdtempSync(path.join(os.tmpdir(),'career-renderer-workflow-'));
const dir=path.join(root,'output/test'),context={engineRoot:root,workspaceRoot:root,profileId:'fictional',legacy:false};
fs.mkdirSync(path.join(root,'config'),{recursive:true});fs.mkdirSync(dir,{recursive:true});
fs.writeFileSync(path.join(root,'config/profile.yml'),'candidate:\n  full_name: Fictional Candidate\n  email: fictional@example.test\n  location: Remote\ntarget_roles:\n  primary: [Product Designer]\nlocation:\n  country: United States\n');
fs.writeFileSync(path.join(root,'config/documents.yml'),'schema_version: 1\npaths:\n  output_root: output\n  staging_root: output/staging\n  interview_root: interview-prep\nartifacts:\n  pdf: true\n  docx: false\n  cover_letter: false\nevidence:\n  enabled: false\n  title: Selected Work\n  source_path: article-digest.md\npresentation:\n  header_location: candidate\n');
const resume='# Fictional Candidate\n\n**Product Designer | Remote**\nfictional@example.test\n\n## Summary\nFictional design work with documented source evidence.\n\n## Skills\nResearch: Interviews | Design: Prototypes\n';
for(const [file,text]of Object.entries({'cv.md':resume,'output/test/resume.md':resume,'output/test/jd.md':'Fictional product design role requiring source-grounded research and design. '.repeat(8),'output/test/evaluation.md':'Source-grounded fictional role evaluation for a controlled lifecycle fixture.','output/test/evaluation.json':JSON.stringify({decision:'PASS',role_type:'FULL_TIME',reason:'Fictional candidate meets this controlled lifecycle fixture.',sources:['jd.md']}),'output/test/research-card.md':'Controlled fictional research source: https://example.test/job','output/test/match-matrix.md':'Fictional design evidence mapped to documented role requirements.'}))fs.writeFileSync(path.join(root,file),text);
const originalLaunch=chromium.launch;let closes=0;
chromium.launch=async()=>({on(){},isConnected(){return true;},async newContext(){return {async newPage(){return {async goto(){},async pdf({path:target}){fs.writeFileSync(target,'synthetic lifecycle artifact');}};},async close(){}};},async close(){closes++;throw new Error('Synthetic browser-close failure');}});
try{
 const run=await runWorkflow(context,{from:'render',through:'render',roles:[{id:'test-role',url:'https://example.test/job',directory:'output/test'}]},{readiness:()=>({ready:true,errors:[]})});
 assert.equal(run.roles[0].stages.render.status,'complete','Artifact operation finished before session cleanup');
 assert.equal(run.status,'failed','Cleanup failure must prevent completed workflow status');
 assert.match(run.errors.join(' '),/Renderer cleanup failed: Synthetic browser-close failure/);
 assert.equal(readRun(context,run.run_id).status,'failed');assert.equal(closes,1);
 const lock=acquireWorkspaceLock(context);lock.release();
 console.log('Workflow renderer cleanup failure persists failure and releases lock.');
}finally{chromium.launch=originalLaunch;assert.equal(path.dirname(root),os.tmpdir());fs.rmSync(root,{recursive:true,force:true});}
