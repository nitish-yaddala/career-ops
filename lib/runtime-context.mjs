import path from 'node:path';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import { resolveWorkspaceContext, workspaceEnvironment, assertWorkspacePath } from './workspace-context.mjs';
import { acquireWorkspaceLock } from './workspace-state.mjs';
import { resolveJobScanConfig, scannerEnvironment } from './job-scan-config.mjs';
import { safeChildEnvironment, JOB_SCAN_ENVIRONMENT_KEYS } from './safe-child-environment.mjs';

const heldLocks=new Map();

// Public logical mutations acquire the same lock as the CLI runner. A matching
// explicit token reuses its owner; unrelated callers never inherit ownership.
export function acquireMutationLock(target,{workspaceRoot,profileId,lockToken}={}) {
  let root=workspaceRoot?path.resolve(workspaceRoot):path.resolve(target);
  if(!workspaceRoot&&(!fs.existsSync(root)||!fs.statSync(root).isDirectory()))root=path.dirname(root);
  while(!workspaceRoot&&!fs.existsSync(path.join(root,'workspace.json'))) {
    const parent=path.dirname(root);if(parent===root)return {release(){}};root=parent;
  }
  const marker=assertWorkspacePath(root,path.join(root,'workspace.json'));
  if(!fs.existsSync(marker)) {
    if(profileId)throw new Error('Selected mutation workspace is missing workspace.json.');
    return {release(){}};
  }
  const metadata=JSON.parse(fs.readFileSync(marker,'utf8'));
  if(metadata.schema_version!==1||typeof metadata.profile_id!=='string'||(profileId&&profileId!==metadata.profile_id))throw new Error('Mutation workspace profile identity mismatch.');
  root=fs.realpathSync(root);assertWorkspacePath(root,path.resolve(target));
  const token=lockToken??heldLocks.get(root)?.token??null;
  return acquireWorkspaceLock({workspaceRoot:root,profileId:metadata.profile_id},{token});
}

function installSourceOutcomes(context) {
  const state={requests:0,succeeded:0,failed:0,logicalFailures:0,errors:[],emitted:false};
  const failure=(operation,error,{request=false}={})=>{
    if(request)state.failed++;else state.logicalFailures++;
    if(state.errors.length<50)state.errors.push({operation:String(operation),error:String(error?.message||error)});
    process.exitCode=1;
  };
  const original=globalThis.fetch;
  if(typeof original==='function')globalThis.fetch=async(...args)=>{
    const operation=String(args[0]?.url||args[0]);state.requests++;let failed=false,successful=false;
    const failedRequest=error=>{if(!failed){failed=true;if(successful)state.succeeded--;failure(operation,error,{request:true});}};
    try {
      const response=await original(...args);
      if(response.ok){state.succeeded++;successful=true;}else failedRequest(`HTTP ${response.status}`);
      return new Proxy(response,{get(target,key){const value=Reflect.get(target,key,target);if(['json','text','arrayBuffer'].includes(key)&&typeof value==='function')return async(...params)=>{try{return await value.apply(target,params);}catch(error){failedRequest(error);throw error;}};return typeof value==='function'?value.bind(target):value;}});
    } catch(error){failedRequest(error);throw error;}
  };
  const result=()=>({profile_id:context.profileId,source:path.basename(process.argv[1]||''),status:state.failed||state.logicalFailures?(state.succeeded?'partial':'failed'):'complete',request_count:state.requests,succeeded_requests:state.succeeded,failed_requests:state.failed,operation_failures:state.logicalFailures,errors:state.errors});
  const emit=()=>{if(state.emitted)return;state.emitted=true;const outcome=result();if(outcome.status!=='complete')process.exitCode=1;console.log('CAREER_OPS_SOURCE_RESULT '+JSON.stringify(outcome));};
  process.once('uncaughtExceptionMonitor',error=>failure('scanner',error));
  process.once('beforeExit',emit);process.once('exit',emit);
  return {state,failure,result};
}

export function recordSourceFailure(context,operation,error) {context.outcomes?.failure(operation,error);process.exitCode=1;}

export function sourceBrowser(context,browserType) {
  if(!context.outcomes)return browserType;
  return {async launch(...args){
    let browser;try{browser=await browserType.launch(...args);}catch(error){recordSourceFailure(context,'browser launch',error);throw error;}
    const tracked=new WeakSet();
    const trackPage=page=>{
      if(tracked.has(page))return;tracked.add(page);
      page.on('requestfailed',request=>{if(['document','xhr','fetch'].includes(request.resourceType())){context.outcomes.state.requests++;context.outcomes.failure(request.url(),request.failure()?.errorText||'Browser request failed',{request:true});}});
      page.on('response',response=>{if(['document','xhr','fetch'].includes(response.request().resourceType())){context.outcomes.state.requests++;if(response.status()>=400)context.outcomes.failure(response.url(),`HTTP ${response.status()}`,{request:true});else context.outcomes.state.succeeded++;}});
    };
    return new Proxy(browser,{get(target,key){
      if(key==='newPage')return async(...params)=>{const page=await target.newPage(...params);trackPage(page);return page;};
      if(key==='newContext')return async(...params)=>{const browserContext=await target.newContext(...params);browserContext.on('page',trackPage);return browserContext;};
      const value=Reflect.get(target,key,target);return typeof value==='function'?value.bind(target):value;
    }});
  }};
}

// Each process resolves its own explicit context. Never change process.env to select a person.
export function runtimeContext(moduleUrl, { argv=process.argv.slice(2), env=process.env, setup=false }={}) {
  const engineRoot=path.dirname(fileURLToPath(moduleUrl));
  if (!setup) return validateRuntimePaths(resolveWorkspaceContext(engineRoot,{argv,env}));
  const selection=[], args=[];
  for(let i=0;i<argv.length;i++) {
    const arg=argv[i];
    if(arg==='--workspace-profile') selection.push('--profile',argv[++i]);
    else if(arg.startsWith('--workspace-profile=')) selection.push('--profile',arg.slice(20));
    else args.push(arg==='--profile-file'?'--profile':arg);
  }
  return validateRuntimePaths({...resolveWorkspaceContext(engineRoot,{argv:selection,env}),args});
}

function validateRuntimePaths(context) {
  if(!context.legacy)for(const name of ['config','config/profile.yml','config/documents.yml','config/job-scan.yml','config/legacy-company-inventory.json','cv.md','master-resume.yml','portals.yml','data','data/pipeline.md','data/applications.md','data/scan-history.tsv','data/job-fingerprints.md','data/intake.json','jds','reports','inputs','output','batch','interview-prep','modes'])workspaceFile(context,name);
  return context;
}

export function childEnvironment(context, overrides={}) {
  const lock=heldLocks.get(context.workspaceRoot);
  if(lock)overrides={...overrides,CAREER_OPS_LOCK_TOKEN:lock.token};
  return safeChildEnvironment(workspaceEnvironment(context,overrides),JOB_SCAN_ENVIRONMENT_KEYS);
}

// WSL browser bridges execute the same workspace through the Windows mount.
// Translate only validated internal paths; an unmapped Linux workspace cannot
// be handed to Windows and must never fall back to its legacy root.
export function windowsChildEnvironment(context, overrides={}) {
  const environment=childEnvironment(context,overrides);
  const windowsPath=value=>{
    if(/^[A-Za-z]:[\\/]/.test(value))return value;
    if(!/^\/mnt\/[a-z]\//i.test(value))throw new Error('Windows browser relaunch requires the selected engine and workspace on a Windows-mounted drive.');
    return value.replace(/^\/mnt\/([a-z])\//i,(_,drive)=>`${drive.toUpperCase()}:\\`).replaceAll('/','\\');
  };
  for(const key of ['CAREER_OPS_ENGINE_ROOT','CAREER_OPS_WORKSPACE_ROOT','JOB_SCAN_CONFIG_PATH'])if(environment[key])environment[key]=windowsPath(environment[key]);
  return environment;
}

export function lockRuntime(context, {write=true}={}) {
  if(!write||context.legacy)return null;
  if(heldLocks.has(context.workspaceRoot))return heldLocks.get(context.workspaceRoot);
  const lock=acquireWorkspaceLock(context);
  heldLocks.set(context.workspaceRoot,lock);
  process.once('exit',()=>lock.release());
  return lock;
}

export function workspaceFile(context, ...parts) {
  return assertWorkspacePath(context.workspaceRoot,path.resolve(context.workspaceRoot,...parts));
}

export function rejectUnsupportedProfile(context, command) {
  if(!context.legacy)throw new Error(`${command} is not audited for profile workspaces. Use the profile-aware career-ops workflow.`);
}

export function sourceConfiguration(context, env=process.env) {
  if(context.legacy&&!env.JOB_SCAN_ACTIVE)return null;
  // Read the selected configuration even when the caller supplies filters. This
  // prevents direct adapter invocation from bypassing source exclusions.
  const resolved=resolveJobScanConfig(context.workspaceRoot,env.JOB_SCAN_CONFIG_PATH||path.join(context.workspaceRoot,'config/job-scan.yml'));
  return {resolved,environment:scannerEnvironment(resolved)};
}

export function scannerRuntime(moduleUrl, options={}) {
  const context=runtimeContext(moduleUrl,options);
  const source=sourceConfiguration(context,options.env||process.env);
  if(source&&!context.legacy) {
    const script=path.basename(fileURLToPath(moduleUrl));
    const configured=source.resolved.scanners.find(scanner=>scanner.script===script);
    if(!configured?.enabled&&!(script==='company-careers-scanner.mjs'&&source.resolved.scanners.some(scanner=>scanner.id==='ats_companies'&&scanner.enabled)))throw new Error(`Scanner ${script} is disabled or unsupported for profile ${context.profileId}.`);
  }
  const dry=context.args.includes('--dry-run');
  // A scanner dry-run previews actual configured work without network or writes.
  if(dry&&!context.legacy&&!options.deferDryRun) {
    console.log(JSON.stringify({dry_run:true,profile_id:context.profileId,source:path.basename(fileURLToPath(moduleUrl)),searches:source?.resolved.searches||[],companies:source?.resolved.portals.tracked_companies?.filter(c=>c.enabled!==false).map(c=>c.name)||[]},null,2));
    process.exit(0);
  }
  const lock=lockRuntime(context,{write:!dry});
  const outcomes=dry?null:installSourceOutcomes(context);
  return {...context,source,lock,outcomes,environment:source?.environment||{}};
}

export function sourceValue(context,key,fallback) {
  const value=context.environment?.[key];
  if(value===undefined)return fallback;
  if(key.endsWith('_JSON'))return JSON.parse(value);
  return value;
}

export function sourceTitleFilter(context,fallback) {
  const filter=sourceValue(context,'JOB_SCAN_TITLE_FILTER_JSON',fallback);
  return {...filter,positive:(filter.positive||[]).map(s=>s.toLowerCase()),negative:(filter.negative||[]).map(s=>s.toLowerCase()),negative_seniority:(filter.negative_seniority||[]).map(s=>s.toLowerCase())};
}

export function sourceSearches(context,fallback) {
  return sourceValue(context,'JOB_SCAN_SEARCHES_JSON',fallback);
}

export function sourceMatches(context,title,company='') {
  if(!context.source)return true;
  const filter=context.source.resolved.title_filter;
  const text=String(title||'').toLowerCase();
  const org=String(company||'').toLowerCase();
  return filter.positive.some(k=>text.includes(k.toLowerCase()))
    &&![...filter.negative,...filter.negative_seniority].some(k=>text.includes(k.toLowerCase()))
    &&!context.source.resolved.company_blocklist.some(k=>org.includes(k.toLowerCase()));
}

export function sourceAllowsCompany(context,provider,company='') {
  if(!context.source)return true;
  const {excluded_portals,company_blocklist}=context.source.resolved;
  return !excluded_portals.includes(provider)
    && !company_blocklist.some(name=>String(company).toLowerCase().includes(name.toLowerCase()));
}

export function sourceLocationMatches(context,actual,requested) {
  if(!context.source)return true;
  const available=String(actual||'').toLowerCase(),wanted=String(requested||'').toLowerCase();
  if(!wanted||/^(remote|any|anywhere|worldwide|global)$/.test(wanted))return true;
  if(/worldwide|anywhere|global|all countries/.test(available))return true;
  if(available.includes(wanted)||wanted.includes(available)&&available)return true;
  const canadian=/canada|canadian|british columbia|ontario|alberta|quebec|saskatchewan|manitoba|nova scotia|new brunswick|newfoundland|prince edward island|yukon|northwest territories|nunavut/;
  if(canadian.test(wanted)&&/^(canada|canadian|remote[, /-]*canada)$/.test(available))return true;
  if(/united states|\busa\b|\bu\.s\./.test(wanted)&&/united states|\busa\b|\bu\.s\./.test(available))return true;
  return false;
}
