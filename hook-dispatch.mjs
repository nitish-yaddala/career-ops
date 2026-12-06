#!/usr/bin/env node
import fs from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {spawnSync} from 'node:child_process';
import {resolveWorkspaceContext,assertWorkspacePath,workspaceEnvironment} from './lib/workspace-context.mjs';
import {safeChildEnvironment} from './lib/safe-child-environment.mjs';

function nativePath(value){
  if(process.platform==='win32'&&/^\/mnt\/[a-z]\//i.test(value))return value[5].toUpperCase()+':'+value.slice(6).replaceAll('/','\\');
  if(process.platform!=='win32'&&/^[a-z]:[\\/]/i.test(value))return '/mnt/'+value[0].toLowerCase()+'/'+value.slice(3).replaceAll('\\','/');
  return value;
}
const foldedPath=value=>process.platform==='win32'||/^\/mnt\/[a-z]\//i.test(value);
const fileName=value=>foldedPath(value)?path.basename(value).toLowerCase():path.basename(value);
function engineRelative(engine,full){
  if(!foldedPath(engine))return path.relative(engine,full);
  const relative=path.relative(engine.toLowerCase(),full.toLowerCase());
  if(relative==='..'||relative.startsWith('..'+path.sep)||path.isAbsolute(relative))return relative;
  return full.split(path.sep).slice(engine.split(path.sep).length).join(path.sep);
}
function targetContext(engine,target,env){
  let full=path.resolve(nativePath(target));const relative=engineRelative(engine,full);
  if(relative==='..'||relative.startsWith('..'+path.sep)||path.isAbsolute(relative))throw new Error('Hook target is outside this engine and its workspaces.');
  const parts=relative.split(path.sep),folded=foldedPath(engine),profileContainer=(folded?parts[0].toLowerCase():parts[0])==='profiles';
  if(profileContainer&&!parts[1])throw new Error('The profiles container is not a candidate workspace; select a profile ID.');
  const profile=profileContainer?(folded?parts[1].toLowerCase():parts[1]):null;
  const context=resolveWorkspaceContext(engine,{argv:profile?['--profile',profile]:[],env});
  full=path.join(context.workspaceRoot,...(profile?parts.slice(2):parts));
  assertWorkspacePath(context.workspaceRoot,full);return {context,target:full};
}
async function defaultExecutor({context,script,args,kind,target},env){
  if(kind==='verify'){
    const {loadCandidateConfig}=await import('./lib/candidate-config.mjs');const config=loadCandidateConfig(context.workspaceRoot,{requireCv:true});
    const directory=path.dirname(target),evaluation=assertWorkspacePath(context.workspaceRoot,path.join(directory,'evaluation.json'));
    let roleType=/^\[C\]/i.test(path.basename(directory))?'CONTRACT':context.legacy?'FULL_TIME':'UNKNOWN';
    if(fs.existsSync(evaluation))roleType=JSON.parse(fs.readFileSync(evaluation,'utf8')).role_type;
    if(!['CONTRACT','FULL_TIME'].includes(roleType))throw new Error('Hook verification requires the explicit evaluated role type.');
    if(fileName(target)==='cover-letter.md'){
      const {verifyCoverLetterDirectory}=await import('./verify-cover-letter.mjs');return {status:verifyCoverLetterDirectory(directory,{...config,role_type:roleType})?1:0};
    }
    const api=roleType==='CONTRACT'?await import('./verify-resume-contract.mjs'):await import('./verify-resume.mjs');
    return {status:(roleType==='CONTRACT'?api.verifyContractResumeDirectory(directory,{...config,role_type:roleType}):api.verifyResumeDirectory(directory,config))?1:0};
  }
  const result=spawnSync(process.execPath,[path.join(context.engineRoot,script),...args],{cwd:context.workspaceRoot,env:safeChildEnvironment(workspaceEnvironment(context),[],env),encoding:'utf8',timeout:120000,maxBuffer:4*1024*1024});
  return {status:result.status??1,output:result.stdout||'',error:result.error?.message||result.stderr||null};
}
export async function runHookAction(engineRoot,action,payload,{env=process.env,execute}={}){
  const engine=fs.realpathSync(engineRoot),file=payload.tool_input?.file_path||payload.file_path;
  let scoped;
  if(action==='session-end'){
    if(!payload.cwd&&!env.CAREER_OPS_PROFILE_ID)return {status:0,skipped:'No explicit session workspace.'};
    scoped=payload.cwd?targetContext(engine,payload.cwd,env):{context:resolveWorkspaceContext(engine,{env}),target:null};
  }else{
    if(typeof file!=='string')return {status:0,skipped:'No file target.'};
    const absolute=path.resolve(nativePath(payload.cwd||process.cwd()),nativePath(file)),relative=engineRelative(engine,absolute);
    const name=fileName(absolute);
    if(action==='cv-protect'&&name!=='cv.md'||action==='post-write-verify'&&!['resume.md','cover-letter.md'].includes(name)||action==='pre-pipeline'&&name!=='pipeline.md')return {status:0,skipped:'Unrelated tool target.'};
    if(relative==='..'||relative.startsWith('..'+path.sep)||path.isAbsolute(relative))return {status:0,skipped:'Target is outside this hook workspace.'};
    scoped=targetContext(engine,absolute,env);
  }
  const {context,target}=scoped,dispatch=execute||(request=>defaultExecutor(request,env));
  if(action==='cv-protect')return {status:fileName(target)==='cv.md'&&fs.existsSync(target)?2:0,profile_id:context.profileId};
  if(action==='pre-pipeline'){
    const relative=path.relative(context.workspaceRoot,target),key=foldedPath(target)?relative.toLowerCase():relative;
    if(key!==path.join('data','pipeline.md'))return {status:0,skipped:'Not the selected pipeline.'};
    return {...await dispatch({context,target,script:'dedup-pipeline.mjs',args:['--apply']}),profile_id:context.profileId};
  }
  if(action==='post-write-verify'){
    if(!['resume.md','cover-letter.md'].includes(fileName(target)))return {status:0,skipped:'Not an application source.'};
    return {...await dispatch({context,target,kind:'verify',args:[]}),profile_id:context.profileId};
  }
  if(action==='session-end')return {...await dispatch({context,target,script:'merge-tracker.mjs',args:[]}),profile_id:context.profileId};
  throw new Error('Unsupported existing hook action.');
}
if(process.argv[1]&&path.resolve(process.argv[1])===fileURLToPath(import.meta.url)){
  let input='';try{for await(const chunk of process.stdin){input+=chunk;if(input.length>1024*1024)throw new Error('Hook input is too large.');}
    const result=await runHookAction(path.dirname(fileURLToPath(import.meta.url)),process.argv[2],input.trim()?JSON.parse(input):{});
    if(result.status===2)console.error('BLOCKED: existing factual cv.md is protected. Use confirmed master intake or a manual source correction.');
    else if(result.error)console.error('Existing hook: '+result.error);
    process.exitCode=result.status;
  }catch(error){console.error('Existing hook skipped: '+error.message);process.exitCode=1;}
}
