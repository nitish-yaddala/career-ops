#!/usr/bin/env node
import { readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import yaml from 'js-yaml';
import { resolveWorkspaceContext } from './lib/workspace-context.mjs';
import { initializeMasterResume, importMasterResume, updateMasterResume, reviewMasterResume, answerIntakeQuestion, confirmMasterResume, renderMasterResume, getMasterResumeStatus, attachMasterResumeExtraction, excludeMasterResumeSource, recordIntakeConflict, resolveIntakeConflict } from './lib/master-resume.mjs';

const ROOT=dirname(fileURLToPath(import.meta.url));
export const MASTER_RESUME_USAGE=`Private comprehensive master intake

node master-resume.mjs <command> --profile <id> [options]

init                 Ask for the comprehensive master and create blank intake (no overwrite).
import --file PATH   Preserve a source original and extract all available content.
review               Save full private review and writer preview; report gaps and conflicts.
questions [--limit N] Show a small set of focused unanswered questions (default 3).
answer --question ID --text TEXT [--state answered|unknown|not_applicable|declined]
update --file YAML [--reason TEXT]  Apply the complete edited factual inventory as a new revision.
extract --source ID --file TXT --candidate-verified --note TEXT
exclude-source --source ID --candidate-confirmed --reason TEXT
conflict --file JSON  Record conflicting values without deleting either source value.
resolve-conflict --conflict ID --text TEXT --candidate-confirmed
confirm --candidate-confirmed --statement TEXT [--reconcile]
render [--reconcile] Rebuild views; explicit reconciliation preserves divergent cv.md first.
status               Check current source, master, view and accepted intake hashes.

All commands support --json. The candidate must review and explicitly confirm facts;
source extraction, file count and page count never imply acceptance.
`;
function parse(args) {
  const values={};const flags=new Set(['--json','--candidate-confirmed','--candidate-verified','--reconcile']);
  const valued=new Set(['--file','--reason','--question','--text','--state','--source','--note','--conflict','--statement','--limit']);
  const rest=[...args];const command=rest.shift()||'status';
  for(let index=0;index<rest.length;index++) {
    const arg=rest[index];if(Object.hasOwn(values,arg)) throw new Error(`Duplicate option ${arg}.`);
    if(flags.has(arg)) values[arg]=true;
    else if(valued.has(arg)) {const value=rest[++index];if(value===undefined||value.startsWith('--'))throw new Error(`${arg} requires a value.`);values[arg]=value;}
    else throw new Error(`Unknown option ${arg}.`);
  }
  return {command,options:values};
}
function required(options,key) {if(!options[key])throw new Error(`${key} is required.`);return options[key];}
export function runMasterResumeCLI(argv=process.argv.slice(2),{engineRoot=ROOT,env=process.env}={}) {
  if(argv.includes('--help')||argv.includes('-h')) return {command:'help',text:MASTER_RESUME_USAGE};
  const context=resolveWorkspaceContext(engineRoot,{argv,env,requireProfile:true});
  const {command,options}=parse(context.args);const root=context.workspaceRoot;let result;
  switch(command) {
    case 'init':result=initializeMasterResume(root);break;
    case 'import':result=importMasterResume(root,required(options,'--file'));break;
    case 'update':result=updateMasterResume(root,yaml.load(readFileSync(resolve(required(options,'--file')),'utf8')),{reason:options['--reason']});break;
    case 'review':result=reviewMasterResume(root);break;
    case 'questions': {
      const review=reviewMasterResume(root);const limit=options['--limit']?Number(options['--limit']):3;
      if(!Number.isInteger(limit)||limit<1)throw new Error('--limit must be a positive integer.');
      result={questions:review.questions.filter(question=>!['answered','resolved'].includes(question.status)).sort((a,b)=>Number(b.blocking)-Number(a.blocking)).slice(0,limit),errors:review.errors,warnings:review.warnings};break;
    }
    case 'answer':result=answerIntakeQuestion(root,required(options,'--question'),{status:options['--state']||'answered',text:options['--text']||''});break;
    case 'extract':result=attachMasterResumeExtraction(root,required(options,'--source'),required(options,'--file'),{candidateVerified:options['--candidate-verified']===true,note:options['--note']||''});break;
    case 'exclude-source':result=excludeMasterResumeSource(root,required(options,'--source'),{candidateConfirmed:options['--candidate-confirmed']===true,reason:required(options,'--reason')});break;
    case 'conflict':result=recordIntakeConflict(root,JSON.parse(readFileSync(resolve(required(options,'--file')),'utf8')));break;
    case 'resolve-conflict':result=resolveIntakeConflict(root,required(options,'--conflict'),{candidateConfirmed:options['--candidate-confirmed']===true,text:required(options,'--text')});break;
    case 'confirm':result=confirmMasterResume(root,{candidateConfirmed:options['--candidate-confirmed']===true,statement:required(options,'--statement'),reconcile:options['--reconcile']===true});break;
    case 'render':result=renderMasterResume(root,{reconcile:options['--reconcile']===true});break;
    case 'status':result=getMasterResumeStatus(root);break;
    default:throw new Error(`Unknown master command ${command}. Use --help.`);
  }
  return {command,profile_id:context.profileId,workspace_root:root,json:options['--json']===true,result};
}
function display(outcome) {
  if(outcome.command==='help')return outcome.text;
  if(outcome.json)return JSON.stringify(outcome,null,2);
  const {result,workspace_root:root}=outcome;const lines=[`Master intake: ${outcome.profile_id} (${outcome.command})`];
  if(result.request)lines.push('',result.request);
  if(outcome.command==='review'||outcome.command==='render')lines.push(`Full private review: ${resolve(root,'data/master-resume.full.md')}`,`Writer ${outcome.command==='review'?'preview':'view'}: ${resolve(root,outcome.command==='review'?'data/master-resume.writer-preview.md':'cv.md')}`);
  if(result.source)lines.push(`Source: ${result.source.id}; extraction: ${result.source.extraction.state}`);
  const status=result.status||result;
  if(typeof status.ready==='boolean')lines.push(`Generation ready: ${status.ready}; authority: ${status.mode}`);
  if(result.created?.length)lines.push(`Created: ${result.created.join(', ')}`);
  for(const error of status.errors||[])lines.push(`BLOCKER: ${error}`);
  for(const warning of status.warnings||[])lines.push(`NOTE: ${warning}`);
  for(const question of result.questions||[])if(!['answered','resolved'].includes(question.status))lines.push(`\n[${question.id}] ${question.prompt}\nPurpose: ${question.reason}`);
  if(outcome.command==='answer')lines.push(`Saved candidate statement: ${result.id}; update factual fields and review before confirmation.`);
  return lines.join('\n');
}
if(process.argv[1]&&resolve(process.argv[1])===fileURLToPath(import.meta.url)) {
  try {const outcome=runMasterResumeCLI();console.log(display(outcome));if(outcome.command==='status'&&!outcome.result.ready)process.exitCode=1;}
  catch(error) {console.error(error.message);process.exitCode=1;}
}
