import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import assert from 'node:assert/strict';
import {fileURLToPath} from 'node:url';
import {spawnSync} from 'node:child_process';
import yaml from 'js-yaml';
import {initializeMasterResume,importMasterResume,loadMasterResume,updateMasterResume,reviewMasterResume,confirmMasterResume} from './lib/master-resume.mjs';

const engine=path.dirname(fileURLToPath(import.meta.url));
const fixture=fs.mkdtempSync(path.join(os.tmpdir(),'career-runtime-symlink-'));
function write(root,name,value){const file=path.join(root,name);fs.mkdirSync(path.dirname(file),{recursive:true});fs.writeFileSync(file,typeof value==='string'?value:yaml.dump(value));}
try {
  for(const directory of ['lib','schemas'])fs.cpSync(path.join(engine,directory),path.join(fixture,directory),{recursive:true});
  fs.copyFileSync(path.join(engine,'pre-research-gate.mjs'),path.join(fixture,'pre-research-gate.mjs'));
  fs.symlinkSync(path.join(engine,'node_modules'),path.join(fixture,'node_modules'),process.platform==='win32'?'junction':'dir');
  const root=path.join(fixture,'profiles','alpha'),other=path.join(fixture,'profiles','beta');
  write(root,'workspace.json',JSON.stringify({schema_version:1,profile_id:'alpha'}));
  write(root,'config/profile.yml',{candidate:{full_name:'Fictional Symlink Candidate',email:'fixture@example.test',location:'Fictional City'},target_roles:{primary:['Product Designer']},location:{country:'Canada'},search_preferences:{target_locations:['Ontario']}});
  write(root,'config/documents.yml',{schema_version:1,paths:{output_root:'output',staging_root:'output/staging',interview_root:'interview-prep'},artifacts:{pdf:false,docx:false,cover_letter:false},evidence:{enabled:false,source_path:'article-digest.md',title:'Selected Work'},presentation:{header_location:'candidate'}});
  initializeMasterResume(root);write(root,'source.md','Built a fictional scheduling service and checked staff task completion.');
  const {source}=importMasterResume(root,path.join(root,'source.md'));const master=loadMasterResume(root);
  master.projects.push({id:'project-scheduling',name:'Fictional scheduling service',context:'independent',purpose:'Route staff tasks',contribution:'Implemented routing',methods:['JavaScript'],outcome:'Staff checked task completion',original_wording:'Built a fictional scheduling service and checked staff task completion.',source_refs:[{source_id:source.id,locator:'all'}],confirmation:{state:'draft',revision:1},disclosure:{state:'public'}});
  updateMasterResume(root,master);reviewMasterResume(root);confirmMasterResume(root,{candidateConfirmed:true,statement:'Fictional candidate confirmed the complete reviewed inventory.'});
  const url='https://fictional.example.test/foreign',canary='FOREIGN-JD-PRIVATE-MARKER';
  write(root,'data/pipeline.md',`- [→] ${url} | Fictional Co | Product Designer\n`);
  write(other,'jds/private.md',`**URL:** ${url}\n\n---\n${canary}\n`);
  const foreign=path.join(other,'jds/private.md'),alias=path.join(root,'jds/foreign.md');fs.mkdirSync(path.dirname(alias),{recursive:true});
  let available=true;try{fs.symlinkSync(foreign,alias,'file');}catch(error){if(process.platform!=='win32'||error.code!=='EPERM')throw error;available=false;console.log('Native file symlink regression unavailable: Windows denied link creation; run this test in WSL.');}
  if(available) {
    const run=()=>spawnSync(process.execPath,[path.join(fixture,'pre-research-gate.mjs'),'--profile','alpha','--dry-run'],{cwd:root,encoding:'utf8',timeout:120000,env:{...process.env,CAREER_OPS_ENGINE_ROOT:fixture,CAREER_OPS_WORKSPACE_ROOT:root,CAREER_OPS_PROFILE_ID:'alpha'}});
    const map=run();assert.notEqual(map.status,null,map.error?.message);assert.notEqual(map.status,0);assert.match(map.stderr,/symlink|inside|outside/i);assert.doesNotMatch(map.stdout,new RegExp(canary));
    fs.unlinkSync(alias);write(root,'jds/foreign.md',`**URL:** ${url}\n\n---\nCandidate-local description.\n`);
    write(fixture,'swap-jd-after-map.mjs',`import fs from 'node:fs';import path from 'node:path';const root=process.env.CAREER_OPS_WORKSPACE_ROOT,alias=path.join(root,'jds','foreign.md'),foreign=path.join(path.dirname(root),'beta','jds','private.md'),original=fs.readFileSync;let mapped=false,swapped=false;fs.readFileSync=function(file,...args){const result=original.call(fs,file,...args);if(path.resolve(String(file))===alias)mapped=true;if(mapped&&!swapped&&path.resolve(String(file))===path.join(root,'cv.md')){swapped=true;fs.unlinkSync(alias);fs.symlinkSync(foreign,alias,'file');fs.writeFileSync(path.join(root,'data','swap-confirmed.json'),JSON.stringify({flipped_after_map:true}));}return result;};`);
    const script=path.join(fixture,'pre-research-gate.mjs');fs.writeFileSync(script,fs.readFileSync(script,'utf8').replace("import { runtimeContext","import './swap-jd-after-map.mjs';\nimport { runtimeContext"));
    const consume=run();assert.notEqual(consume.status,null,consume.error?.message);assert.notEqual(consume.status,0);assert.match(consume.stderr,/symlink|inside|outside/i);assert.doesNotMatch(consume.stdout,new RegExp(canary));assert.equal(JSON.parse(fs.readFileSync(path.join(root,'data/swap-confirmed.json'))).flipped_after_map,true);
    console.log('Native JD symlink regressions passed: initial map and changed-link consumption.');
  }
} finally {fs.rmSync(fixture,{recursive:true,force:true});}
