#!/usr/bin/env node
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import {fileURLToPath} from 'node:url';
import {spawnSync} from 'node:child_process';
import yaml from 'js-yaml';
import {resolveWorkspaceContext,createProfile,listProfiles,workspaceEnvironment,assertWorkspacePath} from './lib/workspace-context.mjs';
import {safeChildEnvironment} from './lib/safe-child-environment.mjs';

const ENGINE=path.dirname(fileURLToPath(import.meta.url));
const HELP=`career-ops — shared engine, private profile workspaces

node career-ops.mjs profile create ID [--preset general|security]
node career-ops.mjs profile list
node career-ops.mjs policy-status
node career-ops.mjs portal list --profile ID
node career-ops.mjs portal add PORTAL --profile ID --url PUBLIC_URL [--company NAME] [--job-host HOST]
node career-ops.mjs portal update PORTAL --profile ID [--url PUBLIC_URL] [--company NAME] [--job-host HOST]
node career-ops.mjs portal learn PORTAL --profile ID [--recipe WORKSPACE_JSON]
node career-ops.mjs portal test PORTAL --profile ID
node career-ops.mjs portal enable|disable|manual PORTAL --profile ID
node career-ops.mjs profile setup ID [existing setup options]
node career-ops.mjs profile import-legacy ID [--dry-run]
node career-ops.mjs status --profile ID [--run RUN] [--json]
node career-ops.mjs plan --profile ID [--from STAGE] [--through STAGE]
node career-ops.mjs run --profile ID [--from STAGE] [--through STAGE] [--role-dir PATH] [--roles-file PATH] [--dry-run]
node career-ops.mjs resume --profile ID --run RUN
node career-ops.mjs complete --profile ID --run RUN --task TASK --result PATH
node career-ops.mjs lock-status --profile ID
node career-ops.mjs unlock --profile ID --lock-token TOKEN --confirm-owner-stopped

Master intake: node master-resume.mjs --help
Stages: context, discover, deduplicate, fetch, evaluate, research, write, render, verify, track.
Judgment/writing uses your existing agent host. needs_agent is a handoff, never a completed stage.
Legacy commands remain available. Applications are always submitted manually.`;

function parse(args){
  const result={json:false,dryRun:false};
  const values={'--from':'from','--through':'through','--run':'runId','--task':'taskId','--result':'result','--roles-file':'rolesFile','--role-dir':'roleDir','--job':'job','--max-roles':'maxRoles','--lock-token':'lockToken'};
  for(let i=0;i<args.length;i++){
    if(args[i]==='--json')result.json=true;
    else if(args[i]==='--dry-run')result.dryRun=true;
    else if(args[i]==='--confirm-owner-stopped')result.confirmOwnerStopped=true;
    else if(values[args[i]]){const key=values[args[i]],value=args[++i];if(!value||value.startsWith('--'))throw new Error(`${args[i-1]} requires a value.`);result[key]=value;}
    else throw new Error(`Unknown argument: ${args[i]}`);
  }
  if(result.maxRoles!==undefined){result.maxRoles=Number(result.maxRoles);if(!Number.isInteger(result.maxRoles)||result.maxRoles<1||result.maxRoles>100)throw new Error('--max-roles must be between 1 and 100.');}
  return result;
}
async function profileCommand(args){
  const [action,id,...rest]=args;
  if(action==='list'){console.log(JSON.stringify({profiles:listProfiles(ENGINE)},null,2));return;}
  if(action==='create'){
    let preset='general';if(rest.length){if(rest.length!==2||rest[0]!=='--preset')throw new Error('Use profile create ID [--preset general|security].');preset=rest[1];}
    console.log(JSON.stringify(await createProfile(ENGINE,id,{preset}),null,2));return;
  }
  if(action==='import-legacy'){
    const {importLegacyProfile}=await import('./lib/profile-migration.mjs');
    if(rest.some(arg=>arg!=='--dry-run'))throw new Error('Use profile import-legacy ID [--dry-run].');
    console.log(JSON.stringify(await importLegacyProfile(ENGINE,id,{dryRun:rest.includes('--dry-run')}),null,2));return;
  }
  if(action==='setup'){
    const context=resolveWorkspaceContext(ENGINE,{argv:['--profile',id]});
    const result=spawnSync(process.execPath,[path.join(ENGINE,'setup.mjs'),...rest],{cwd:context.workspaceRoot,env:safeChildEnvironment(workspaceEnvironment(context)),stdio:'inherit'});
    process.exitCode=result.status??1;return;
  }
  throw new Error('Unknown profile action.');
}
async function rolesFor(context,options){
  if(options.rolesFile)return JSON.parse(fs.readFileSync(assertWorkspacePath(context.workspaceRoot,path.resolve(context.workspaceRoot,options.rolesFile)),'utf8'));
  if(options.roleDir||options.job){
    const source=options.job||options.roleDir,id=crypto.createHash('sha256').update(source).digest('hex').slice(0,16);
    const {loadCandidateConfig}=await import('./lib/candidate-config.mjs');const config=loadCandidateConfig(context.workspaceRoot);
    return [{id,url:options.job||null,directory:options.roleDir||path.relative(context.workspaceRoot,path.join(config.paths.output_root,'roles',id)).replaceAll('\\','/')}];
  }
  return undefined;
}
function printRun(run,context){
  console.log(`Profile: ${run.profile_id} | Run: ${run.run_id} | Status: ${run.status}`);
  for(const error of run.errors||[])console.log('ERROR: '+error);
  console.log('| Company | Role | Role type | Discovery/JD | Evaluation | Research | Resume | Cover letter | Answers | PDF | DOCX | Verification | Local tracker | Manual next step / failure |');
  console.log('|---|---|---|---|---|---|---|---|---|---|---|---|---|---|');
  const cell=value=>String(value||'').replaceAll('|','/').replace(/[\r\n]/g,' ');
  let artifacts={};try{artifacts=yaml.load(fs.readFileSync(path.join(context.workspaceRoot,'config/documents.yml'),'utf8')).artifacts;}catch{}
  const totals={complete:0,partial:0,failed:0,manually_reviewable:0};
  for(const role of run.roles||[]){
    const s=role.stages||{},blocked=Object.values(s).find(r=>['needs_agent','failed','blocked'].includes(r.status));
    const dir=assertWorkspacePath(context.workspaceRoot,path.resolve(context.workspaceRoot,role.directory));
    const state=(file,enabled=true,stage='write')=>!enabled?'disabled':fs.existsSync(path.join(dir,file))?'generated':s[stage]?.status==='failed'?'failed':s[stage]?'pending':'not requested';
    const binary=type=>!artifacts[type]?'disabled':(s.render?.outputs||[]).some(output=>output.path.endsWith('-Resume.'+type))?'generated':s.render?.status==='failed'?'failed':s.render?'pending':'not requested';
    console.log('| '+[role.company||'',role.title||role.id,role.role_type||'UNKNOWN',`${run.stages.discover?.status||'not requested'} / ${s.fetch?.status||'not requested'}`,s.evaluate?.status||'not requested',s.research?.status||'not requested',state('resume.md'),state('cover-letter.md',artifacts.cover_letter),state('application-answers.md',fs.existsSync(path.join(dir,'application-questions.md'))),binary('pdf'),binary('docx'),s.verify?.status||'not requested',s.track?.status||'not requested',blocked?.task_packet||blocked?.error||'Review and submit manually'].map(cell).join(' | ')+' |');
    if(s.verify?.status==='complete'){totals.complete++;totals.manually_reviewable++;}else if(Object.values(s).some(record=>record.status==='failed'))totals.failed++;else totals.partial++;
  }
  console.log(`Totals: ${totals.complete} complete, ${totals.partial} partial, ${totals.failed} failed, ${totals.manually_reviewable} manually reviewable.`);
}
export async function main(argv=process.argv.slice(2)){
  if(!argv.length||argv.includes('--help')||argv.includes('-h')){console.log(HELP);return;}
  if(argv[0]==='profile')return profileCommand(argv.slice(1));
  if(argv[0]==='policy-status'){const {inspectPolicyDependencies}=await import('./lib/policy-dependencies.mjs');console.log(JSON.stringify(inspectPolicyDependencies(ENGINE),null,2));return;}
  const context=resolveWorkspaceContext(ENGINE,{argv,requireProfile:true}),[command,...rest]=context.args;
  if(command==='portal'){
    const {portalCommand}=await import('./lib/portal-command.mjs');
    console.log(JSON.stringify(await portalCommand(context,rest),null,2));
    return;
  }
  const options=parse(rest);
  if(command==='lock-status'||command==='unlock'){
    const lockPath=assertWorkspacePath(context.workspaceRoot,path.join(context.workspaceRoot,'data','.career-ops.lock'));
    const lock=fs.existsSync(lockPath)?JSON.parse(fs.readFileSync(lockPath,'utf8')):null;
    if(command==='lock-status'){console.log(JSON.stringify({profile_id:context.profileId,lock},null,2));return;}
    if(!lock)throw new Error('No lock exists.');
    if(!options.confirmOwnerStopped||options.lockToken!==lock.token)throw new Error('Recovery requires exact --lock-token and --confirm-owner-stopped after inspecting the owner.');
    fs.unlinkSync(lockPath);console.log('Recovered inspected workspace lock.');return;
  }
  const {planWorkflow,runWorkflow,readRun,completeAgentTask}=await import('./lib/stage-runner.mjs');
  let result;
  if(command==='status'&&options.runId)result=readRun(context,options.runId);
  else if(command==='status'){
    const {getOnboardingStatus}=await import('./lib/config.mjs');const {getMasterResumeStatus}=await import('./lib/master-resume.mjs');
    result={profile_id:context.profileId,onboarding:getOnboardingStatus(context.workspaceRoot),master:getMasterResumeStatus(context.workspaceRoot)};
  } else if(command==='plan')result=await planWorkflow(context,{...options,roles:await rolesFor(context,options)});
  else if(command==='run'||command==='resume'){
    if(command==='resume'&&!options.runId)throw new Error('resume requires --run.');
    result=await runWorkflow(context,{...options,roles:await rolesFor(context,options)});
  } else if(command==='complete'){
    if(!options.runId||!options.taskId||!options.result)throw new Error('complete requires --run, --task and --result.');
    const file=assertWorkspacePath(context.workspaceRoot,path.resolve(context.workspaceRoot,options.result));
    result=completeAgentTask(context,options.runId,options.taskId,JSON.parse(fs.readFileSync(file,'utf8')));
  } else throw new Error(`Unknown command: ${command}`);
  if(options.json||!result?.run_id)console.log(JSON.stringify(result,null,2));else printRun(result,context);
  if(['failed','partial','blocked'].includes(result.status))process.exitCode=1;
}
if(process.argv[1]&&path.resolve(process.argv[1])===fileURLToPath(import.meta.url))main().catch(error=>{console.error('career-ops: '+error.message);process.exitCode=1;});
