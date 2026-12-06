import fs from 'node:fs';
import path from 'node:path';
import {spawnSync} from 'node:child_process';
import {loadCandidateConfig,resolveContainedPath} from './candidate-config.mjs';
import {safeChildEnvironment} from './safe-child-environment.mjs';
import {workspaceEnvironment,assertWorkspacePath} from './workspace-context.mjs';
import {fileHash,objectHash,atomicJson} from './workspace-state.mjs';
import {validateDocxReview} from './docx-review.mjs';

export const AGENT_STAGES = new Set(['evaluate','research','write']);
export function acceptDocxReview(context,role,run){return validateDocxReview(context,role,loadCandidateConfig(context.workspaceRoot,{requireCv:true}),run.run_id);}
export function rolePath(context,role) {
  const config=loadCandidateConfig(context.workspaceRoot);
  return resolveContainedPath(config.paths.output_root,path.resolve(context.workspaceRoot,role.directory),'Role output directory');
}
export function runTool(context,script,args=[],{token,logFile}={}) {
  const scriptPath=path.join(context.engineRoot,script);
  if(!fs.existsSync(scriptPath))return {status:'failed',error:`Required tool unavailable: ${script}`};
  const result=spawnSync(process.execPath,[scriptPath,...args],{
    cwd:context.workspaceRoot,env:safeChildEnvironment(workspaceEnvironment(context,{...(token?{CAREER_OPS_LOCK_TOKEN:token}:{})})),
    encoding:'utf8',maxBuffer:20*1024*1024,timeout:120000,
  });
  if(logFile){const p=assertWorkspacePath(context.workspaceRoot,path.resolve(context.workspaceRoot,logFile));fs.mkdirSync(path.dirname(p),{recursive:true});fs.writeFileSync(p,(result.stdout||'')+'\n'+(result.stderr||''),{mode:0o600});}
  let summary=null;
  if(result.stdout){const start=result.stdout.lastIndexOf('\n{');try{summary=JSON.parse((start<0?result.stdout:result.stdout.slice(start+1)).trim());}catch{}}
  return {status:result.status===0&&!result.error?'complete':'failed',exit_code:result.status,error:result.error?.message||(result.status===0?null:`${script} exited ${result.status}`),log:logFile,summary,outputs:logFile?[{path:logFile,sha256:fileHash(path.resolve(context.workspaceRoot,logFile))}]:[]};
}
export function validateJobDescription(text) {
  const body=text.replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi,'').replace(/<style\b[^>]*>[\s\S]*?<\/style>/gi,'').replace(/<[^>]+>/g,' ').trim();
  if(body.length<300)throw new Error('JD quality failure: fewer than 300 characters of posting content.');
  if(/(?:position|posting|job|role) (?:is |has been )?(?:closed|filled|removed|expired)|no longer accepting applications|page not found/i.test(body.slice(0,1000)))throw new Error('JD is unavailable or expired.');
  return body;
}
function requireText(dir,file,min=40) {
  const p=assertWorkspacePath(dir,path.join(dir,file));
  if(!fs.existsSync(p)||fs.readFileSync(p,'utf8').trim().length<min)throw new Error(`Missing or incomplete stage artifact: ${file}`);
  return p;
}
export function validateAgentOutput(stage,context,role,result={}) {
  const directory=rolePath(context,role),config=loadCandidateConfig(context.workspaceRoot,{requireCv:true});
  const files=[];
  if(stage==='fetch') {const jd=requireText(directory,'jd.md',300);validateJobDescription(fs.readFileSync(jd,'utf8'));files.push(jd);}
  else if(stage==='evaluate') {
    const p=requireText(directory,'evaluation.json');const evaluation=JSON.parse(fs.readFileSync(p,'utf8'));
    if(!['PASS','SKIP','NEEDS_REVIEW'].includes(evaluation.decision))throw new Error('Evaluation requires PASS, SKIP, or NEEDS_REVIEW.');
    if(!['FULL_TIME','CONTRACT','UNKNOWN'].includes(evaluation.role_type))throw new Error('Evaluation requires explicit role_type.');
    if(typeof evaluation.reason!=='string'||evaluation.reason.trim().length<15)throw new Error('Evaluation needs traceable reasons.');
    if(!Array.isArray(evaluation.sources)||!evaluation.sources.length)throw new Error('Evaluation must identify factual/JD sources.');
    if(evaluation.decision==='PASS'&&evaluation.role_type==='UNKNOWN')throw new Error('UNKNOWN role type needs review; writing cannot proceed.');
    role.role_type=evaluation.role_type;role.decision=evaluation.decision;role.company=evaluation.company||role.company;role.title=evaluation.title||role.title;
    files.push(p,requireText(directory,'evaluation.md'));
  } else if(stage==='research') {
    if(role.decision!=='PASS')throw new Error('Only passing evaluated roles proceed to research.');
    files.push(requireText(directory,'research-card.md',120),requireText(directory,'match-matrix.md',80));
    const research=fs.readFileSync(files[0],'utf8');
    if(!/https?:\/\/|source(?:s| references?)?\s*:/i.test(research))throw new Error('Research needs inspectable source references.');
  } else if(stage==='write') {
    if(role.decision!=='PASS'||!['FULL_TIME','CONTRACT'].includes(role.role_type))throw new Error('Writing requires a passing evaluation and locked role type.');
    files.push(requireText(directory,'resume.md',150));
    if(config.artifacts.cover_letter)files.push(requireText(directory,'cover-letter.md',120));
    if(fs.existsSync(path.join(directory,'application-questions.md')))files.push(requireText(directory,'application-answers.md'));
    files.push(requireText(directory,'linkedin-about.txt',80));
    const checks=result.checks||{};
    for(const key of ['factuality','keyword_map','xyz_audit','bolding','evidence_affinity','match_matrix','domain_rules']){
      if(checks[key]!==true)throw new Error(`Agent result must report canonical ${key} check; actual verifiers still run separately.`);
    }
  } else throw new Error(`Not an agent stage: ${stage}`);
  return {status:stage==='evaluate'&&role.decision==='NEEDS_REVIEW'?'blocked':'complete',outputs:files.map(file=>({path:path.relative(context.workspaceRoot,file).replaceAll('\\','/'),sha256:fileHash(file)}))};
}

export async function executeStage(stage,context,role,run,{token,rendererSession}={}) {
  const attempt=role?.stages?.[stage]?.attempts||run.stages?.[stage]?.attempts||1;
  const logBase=`data/runs/${run.run_id}/logs/${role?.id||'run'}-${stage}-${attempt}.txt`;
  if(stage==='discover')return runTool(context,'job-scan.mjs',['scan','--json'],{token,logFile:logBase});
  if(stage==='deduplicate')return runTool(context,'dedup-pipeline.mjs',['--apply'],{token,logFile:logBase});
  if(stage==='fetch') {
    const directory=rolePath(context,role);fs.mkdirSync(directory,{recursive:true});
    if(role.jd_file) {
      const source=assertWorkspacePath(context.workspaceRoot,path.resolve(context.workspaceRoot,role.jd_file));
      const text=fs.readFileSync(source,'utf8');validateJobDescription(text);const target=path.join(directory,'jd.md');
      if(fs.existsSync(target)&&fs.readFileSync(target,'utf8')!==text){
        const history=assertWorkspacePath(context.workspaceRoot,path.join(directory,'jd-history',fileHash(target)+'.md'));fs.mkdirSync(path.dirname(history),{recursive:true});if(!fs.existsSync(history))fs.copyFileSync(target,history,fs.constants.COPYFILE_EXCL);
        const {atomicWriteFile}=await import('../pipeline-updater.mjs');atomicWriteFile(target,text);
      }else if(!fs.existsSync(target))fs.writeFileSync(target,text,{flag:'wx'});
      return validateAgentOutput('fetch',context,role);
    }
    if(fs.existsSync(path.join(directory,'jd.md')))return validateAgentOutput('fetch',context,role);
    if(!role.url)throw new Error('A role without an imported JD requires a public job URL.');
    const fetched=runTool(context,'fetch-jds.mjs',['--url',role.url],{token,logFile:logBase});
    const jds=path.join(context.workspaceRoot,'jds');
    if(fs.existsSync(jds))for(const file of fs.readdirSync(jds).filter(f=>f.endsWith('.md'))) {
      const source=assertWorkspacePath(context.workspaceRoot,path.join(jds,file)),text=fs.readFileSync(source,'utf8');
      if(text.includes(role.url)){validateJobDescription(text);fs.writeFileSync(path.join(directory,'jd.md'),text,{flag:'wx'});return validateAgentOutput('fetch',context,role);}
    }
    return {status:'needs_agent',error:fetched.error||'No complete public JD was fetched; use the canonical jd-fetcher.',agent:'jd-fetcher'};
  }
  if(AGENT_STAGES.has(stage))return {status:'needs_agent'};
  const directory=rolePath(context,role);
  const config={...loadCandidateConfig(context.workspaceRoot,{requireCv:true}),role_type:role.role_type};
  if(stage==='render') {
    if(!['FULL_TIME','CONTRACT'].includes(role.role_type))throw new Error('Cannot render an UNKNOWN role type.');
    if(config.artifacts.pdf){const {generatePdfForDirectory}=await import('../generate-html-pdf.mjs');await generatePdfForDirectory(directory,config,{lockToken:token,rendererSession});}
    if(config.artifacts.docx){const {generateDocxForDirectory,TIER}=await import('../generate-resume-docx.mjs');await generateDocxForDirectory(directory,role.role_type==='CONTRACT'?TIER.contract:TIER.a,config,{lockToken:token});}
    const extensions=[...(config.artifacts.pdf?['.pdf']:[]),...(config.artifacts.docx?['.docx']:[])];
    const files=fs.readdirSync(directory).filter(f=>extensions.some(ext=>f.endsWith(ext)));
    for(const ext of extensions){if(!files.some(f=>f.endsWith('-Resume'+ext)))throw new Error(`Required resume${ext} was not generated.`);if(config.artifacts.cover_letter&&!files.some(f=>f.endsWith('-Cover-Letter'+ext)))throw new Error(`Required cover letter${ext} was not generated.`);}
    return {status:extensions.length?'complete':'disabled',outputs:files.map(f=>({path:path.relative(context.workspaceRoot,path.join(directory,f)).replaceAll('\\','/'),sha256:fileHash(path.join(directory,f))}))};
  }
  if(stage==='verify') {
    let failures=0;
    if(role.role_type==='CONTRACT'){const {verifyContractResumeDirectory}=await import('../verify-resume-contract.mjs');failures+=verifyContractResumeDirectory(directory,config);}
    else {const {verifyResumeDirectory}=await import('../verify-resume.mjs');failures+=verifyResumeDirectory(directory,config);}
    if(config.artifacts.cover_letter){const {verifyCoverLetterDirectory}=await import('../verify-cover-letter.mjs');failures+=verifyCoverLetterDirectory(directory,config);}
    if(config.artifacts.pdf){const {verifyVisualDirectory}=await import('../verify-visual.mjs');failures+=await verifyVisualDirectory(directory,config,{rendererSession});}
    if(failures)return {status:'needs_agent',error:`${failures} required verification checks failed. Repair and rerun verification.`,agent:role.role_type==='CONTRACT'?'verifier-fixer-contract':'verifier-fixer-ft',failures};
    let independentReview;
    if(!config.artifacts.pdf&&config.artifacts.docx){try{independentReview=validateDocxReview(context,role,config,run.run_id);}catch(error){return {status:'needs_agent',review_only:true,error:error.message,agent:'independent-visual-review'};}}
    const record={profile_id:context.profileId,run_id:run.run_id,role_id:role.id,verified_at:new Date().toISOString(),failures:0,role_type:role.role_type,visual_mode:independentReview?.mode||(config.artifacts.pdf?'pdf_verifier':'not_requested'),independent_review:independentReview||null,artifact_hashes:Object.fromEntries(fs.readdirSync(directory).filter(f=>/\.(md|pdf|docx|html)$/.test(f)).map(f=>[f,fileHash(path.join(directory,f))]))};
    const output=atomicJson(context.workspaceRoot,path.relative(context.workspaceRoot,path.join(directory,'verification.json')),record);
    return {status:'complete',outputs:[{path:path.relative(context.workspaceRoot,output).replaceAll('\\','/'),sha256:fileHash(output)},...(independentReview?[independentReview]:[]),...Object.entries(record.artifact_hashes).map(([name,sha256])=>({path:path.relative(context.workspaceRoot,path.join(directory,name)).replaceAll('\\','/'),sha256}))]};
  }
  if(stage==='track') {
    const tracker=assertWorkspacePath(context.workspaceRoot,path.join(context.workspaceRoot,'data','applications.md'));
    const existing=fs.existsSync(tracker)?fs.readFileSync(tracker,'utf8'):'';
    const marker=`<!-- career-run-role:${role.id} -->`;
    const exactUrl=role.url?new URL(role.url).href:null;
    const containsExactUrl=line=>[...line.matchAll(/https?:\/\/[^\s|<>]+/g)].some(match=>{
      for(const value of [match[0],match[0].replace(/[)\],.;]+$/,'')]){try{if(new URL(value).href===exactUrl)return true;}catch{}}
      return false;
    });
    const oldRow=existing.split('\n').find(line=>line.includes(marker)||(exactUrl&&line.startsWith('|')&&containsExactUrl(line)));
    const oldCells=oldRow?.split('|').slice(1,-1).map(value=>value.trim());
    const workflowStatus=role.decision==='SKIP'?'No Aplicar':role.stages?.verify?.status==='complete'?'Evaluated':'Needs review';
    const status=/applied|interview|offer|accepted|rejected|withdrawn|aplicado|entrevista/i.test(oldCells?.[5]||'')?oldCells[5]:workflowStatus;
    const cell=v=>String(v||'').replaceAll('|','/').replace(/[\r\n]/g,' ');
    const notes=[oldCells?.[8]?.replace(marker,'').trim(),role.url,`Workflow: ${workflowStatus}`,marker].filter(Boolean).filter((value,index,array)=>array.indexOf(value)===index).join(' ');
    const hasPdf=fs.existsSync(directory)&&fs.readdirSync(directory).some(file=>file.endsWith('-Resume.pdf'));
    const line=`| ${cell(oldCells?.[0]||role.id)} | ${cell(oldCells?.[1]||new Date().toISOString().slice(0,10))} | ${cell(role.company||oldCells?.[2])} | ${cell(role.title||oldCells?.[3])} | ${cell(oldCells?.[4])} | ${status} | ${hasPdf?'yes':config.artifacts.pdf?'pending':'disabled'} | ${cell(role.directory)} | ${cell(notes)} |`;
    fs.mkdirSync(path.dirname(tracker),{recursive:true});
    const {atomicWriteFile}=await import('../pipeline-updater.mjs');
    if(!fs.existsSync(tracker))fs.writeFileSync(tracker,'| # | Date | Company | Role | Score | Status | PDF | Report | Notes |\n|---|---|---|---|---|---|---|---|---|\n');
    const current=fs.readFileSync(tracker,'utf8');atomicWriteFile(tracker,oldRow?current.split('\n').map(row=>row===oldRow?line:row).join('\n'):current.replace(/\s*$/,'\n')+line+'\n');
    return {status:'complete',outputs:[],tracker:'data/applications.md',tracker_entry:{marker,sha256:objectHash(line)}};
  }
  throw new Error(`Unknown stage ${stage}`);
}
