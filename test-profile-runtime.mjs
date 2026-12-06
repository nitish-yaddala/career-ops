#!/usr/bin/env node
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawnSync } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import yaml from 'js-yaml';
import { safeChildEnvironment } from './lib/safe-child-environment.mjs';
import { parseSetupArgs } from './setup.mjs';
import { initializeMasterResume, importMasterResume, loadMasterResume, updateMasterResume, reviewMasterResume, confirmMasterResume } from './lib/master-resume.mjs';
import { loadCandidateConfig, assertArtifactReady } from './lib/candidate-config.mjs';
import { generateDocxForDirectory, TIER } from './generate-resume-docx.mjs';
import { generatePdfForDirectory } from './generate-html-pdf.mjs';
import { updatePipelineFile } from './pipeline-updater.mjs';
import { acquireWorkspaceLock } from './lib/workspace-state.mjs';
import { resolveJobScanConfig, SCANNER_REGISTRY } from './lib/job-scan-config.mjs';
import { verifyContractResumeDirectory } from './verify-resume-contract.mjs';
import { windowsChildEnvironment } from './lib/runtime-context.mjs';
const engine=path.dirname(fileURLToPath(import.meta.url));
const fixture=path.join(engine,`.test-profile-runtime-${randomUUID()}`);
fs.mkdirSync(fixture);
for(const name of fs.readdirSync(engine))if(name.endsWith('.mjs')&&!name.startsWith('test-'))fs.copyFileSync(path.join(engine,name),path.join(fixture,name));
for(const name of ['lib','templates','presets','schemas'])if(fs.existsSync(path.join(engine,name)))fs.cpSync(path.join(engine,name),path.join(fixture,name),{recursive:true});
for(const name of ['profile.template.yml','documents.template.yml']){fs.mkdirSync(path.join(fixture,'config'),{recursive:true});fs.copyFileSync(path.join(engine,'config',name),path.join(fixture,'config',name));}
function write(root,name,contents){const target=path.join(root,name);fs.mkdirSync(path.dirname(target),{recursive:true});fs.writeFileSync(target,typeof contents==='string'?contents:yaml.dump(contents));}
function profile(id,name,role){
 const root=path.join(fixture,'profiles',id);
 write(root,'workspace.json',JSON.stringify({schema_version:1,profile_id:id}));
 write(root,'config/profile.yml',{candidate:{full_name:name,email:`${id}@example.test`,location:'Fictional City'},target_roles:{primary:[role]},location:{country:'United States'},search_preferences:{target_locations:['Remote']}});
 write(root,'config/documents.yml',{schema_version:1,paths:{output_root:'output',staging_root:'output/staging',interview_root:'interview-prep'},artifacts:{pdf:true,docx:true,cover_letter:true},evidence:{enabled:false,source_path:'article-digest.md',title:'Selected Work'},presentation:{header_location:'candidate'}});
 write(root,'portals.yml',{title_filter:{positive:[role],negative:[]},tracked_companies:[],search_queries:[{query:role,enabled:true}]});
 write(root,'config/job-scan.yml',{preset:'general',sources:[{id:'ats_companies',enabled:true}],manual_sources:[],search:{queries:[role],locations:['Remote'],workplace_types:['remote']},title_filter:{positive:[role],negative:[]},scan:{days:7,max_queries_per_source:2,deduplicate:true,continue_on_error:true},pipeline:{after_scan:'discovery_only',application_submission:'manual'}});
 write(root,'modes/_profile.md',`# ${name}\n${'Confirmed fictional preferences. '.repeat(8)}`);
 write(root,'cv.md',`# ${name}\n## Experience\n### Fictional ${id} Studio\n*${role} | 2020 - Present*\n- Improved documented outcomes through verified methods.\n`);
 write(root,'data/pipeline.md','# Job Pipeline\n\n## Pendientes\n\n## Procesadas\n');return root;
}
const alpha=profile('alpha','Avery Fictional','Product Designer');
const beta=profile('beta','Blair Fictional','Security Engineer');
function cli(script,args=[],env={}){return spawnSync(process.execPath,[path.join(fixture,script),...args],{cwd:fixture,env:{...process.env,...env},encoding:'utf8',timeout:process.platform==='win32'?30000:120000});}
try{
 const selected=cli('candidate-context.mjs',['--profile','alpha','--status','--json']);
 assert.equal(selected.status,0,selected.stderr);
 const context=JSON.parse(selected.stdout);
 assert.equal(context.contact.full_name,'Avery Fictional');
 assert.equal(context.ready,false,'new workspace must require confirmed master intake');
 assert.equal(context.workspace.profile_id,'alpha');assert.equal(context.master.ready,false);
 const other=JSON.parse(cli('candidate-context.mjs',['--profile','beta','--status','--json']).stdout);
 assert.equal(other.contact.full_name,'Blair Fictional');assert.equal(other.sources.cv.absolute,path.join(beta,'cv.md'));
 const internal={CAREER_OPS_PROFILE_ID:'alpha',CAREER_OPS_ENGINE_ROOT:fixture,CAREER_OPS_WORKSPACE_ROOT:alpha,CAREER_OPS_LOCK_TOKEN:'fixture-token',OPENAI_API_KEY:'secret'};
 const safe=safeChildEnvironment({},[],internal);
 for(const key of ['CAREER_OPS_PROFILE_ID','CAREER_OPS_ENGINE_ROOT','CAREER_OPS_WORKSPACE_ROOT','CAREER_OPS_LOCK_TOKEN'])assert.equal(safe[key],internal[key]);
 assert.equal(safe.OPENAI_API_KEY,undefined);
  const bridge=windowsChildEnvironment({engineRoot:'/mnt/c/fictional-engine',workspaceRoot:'/mnt/c/fictional-engine/profiles/alpha',profileId:'alpha',legacy:false});
  assert.equal(bridge.CAREER_OPS_ENGINE_ROOT,'C:\\fictional-engine');assert.equal(bridge.CAREER_OPS_WORKSPACE_ROOT,'C:\\fictional-engine\\profiles\\alpha');
  assert.throws(()=>windowsChildEnvironment({engineRoot:'/unmapped/fictional-engine',workspaceRoot:'/unmapped/fictional-engine/profiles/alpha',profileId:'alpha',legacy:false}),/Windows-mounted/);
 assert.equal(parseSetupArgs(['--profile','fictional.yml']).profile,'fictional.yml');
 assert.equal(parseSetupArgs(['--profile-file','fictional.yml']).profile,'fictional.yml');
  const gamma=path.join(fixture,'profiles','gamma');write(gamma,'workspace.json',JSON.stringify({schema_version:1,profile_id:'gamma'}));
  const imported=path.join(fixture,'fictional-import.yml');fs.copyFileSync(path.join(alpha,'config/profile.yml'),imported);
  const setup=cli('setup.mjs',['--workspace-profile','gamma','--non-interactive','--profile',imported,'--work-mode','remote','--preset','general']);assert.equal(setup.status,0,setup.stdout+setup.stderr);
  assert.equal(yaml.load(fs.readFileSync(path.join(gamma,'config/profile.yml'),'utf8')).candidate.full_name,'Avery Fictional');
  assert(!fs.existsSync(path.join(fixture,'config/profile.yml')),'profile setup cannot replace the legacy candidate');
  const onboard=cli('onboard.mjs',['status','--workspace-profile','gamma','--json']);assert.equal(onboard.status,0,onboard.stderr);
  assert.equal(JSON.parse(onboard.stdout).status.master.ready,false);
 const plan=cli('job-scan.mjs',['plan','--profile','alpha','--json']);assert.equal(plan.status,0,plan.stderr);assert.deepEqual(JSON.parse(plan.stdout).queries,['Product Designer']);
 const before=fs.readFileSync(path.join(alpha,'data/pipeline.md'),'utf8');
 const dry=cli('job-scan.mjs',['scan','--profile','alpha','--dry-run']);assert.equal(dry.status,0,dry.stderr);
 assert.equal(fs.readFileSync(path.join(alpha,'data/pipeline.md'),'utf8'),before);
 assert(!fs.existsSync(path.join(fixture,'data')),'selected workflow must not create legacy state');
  const unconfirmed=loadCandidateConfig(alpha);
  assert.throws(()=>loadCandidateConfig(alpha,{requireCv:true}),/master.*not ready/i);
  assert.throws(()=>assertArtifactReady(unconfirmed,'docx'),/master.*not ready/i);
  // Run the actual configured scanner and its dedup child with a local fetch fixture.
  write(fixture,'mock-fetch.mjs',`import fs from 'node:fs'; import path from 'node:path'; import {fileURLToPath} from 'node:url'; import {resolveWorkspaceContext} from './lib/workspace-context.mjs';
const selected=resolveWorkspaceContext(path.dirname(fileURLToPath(import.meta.url)));
globalThis.fetch=async (input)=>{const url=String(input); const root=selected.workspaceRoot;
 fs.appendFileSync(path.join(root,'data','fixture-fetch.log'),url+'\\n');
 const id=selected.profileId; const role=id==='alpha'?'Product Designer':'Security Engineer';
 return {ok:true,status:200,text:async()=>'',json:async()=>({jobs:[{id:1,title:role,url:'https://fictional.example.test/'+id+'/remote-one',company_name:'Fictional Studio',candidate_required_location:'Remote',absolute_url:'https://fictional.example.test/'+id+'/one',location:{name:'Remote'}},{id:2,title:'Unrelated Astronaut',absolute_url:'https://fictional.example.test/'+id+'/two',location:{name:'Remote'}}]})};};`);
  const scanFile=path.join(fixture,'scan.mjs');fs.writeFileSync(scanFile,fs.readFileSync(scanFile,'utf8').replace("import { scannerRuntime", "import './mock-fetch.mjs';\nimport { scannerRuntime"));
  for (const [id,root,role] of [['alpha',alpha,'Product Designer'],['beta',beta,'Security Engineer']]) {
    write(root,'portals.yml',{title_filter:{positive:['Astronaut'],negative:[]},tracked_companies:[{name:`Fictional ${id} Co`,careers_url:`https://job-boards.greenhouse.io/fictional-${id}`,enabled:true}],search_queries:[{query:role,enabled:true}]});
    const result=cli('job-scan.mjs',['scan','--profile',id]);assert.equal(result.status,0,result.stdout+result.stderr);
    const queue=fs.readFileSync(path.join(root,'data/pipeline.md'),'utf8');assert.match(queue,new RegExp(role),result.stdout+result.stderr);assert.doesNotMatch(queue,/Astronaut/);
    assert.match(fs.readFileSync(path.join(root,'data/fixture-fetch.log'),'utf8'),new RegExp(`fictional-${id}`));
    assert(!fs.existsSync(path.join(root,'data/.career-ops.lock')),'standalone command releases own writer lock');
  }
  assert.doesNotMatch(fs.readFileSync(path.join(alpha,'data/pipeline.md'),'utf8'),/Security Engineer|\/beta\//);
  assert.doesNotMatch(fs.readFileSync(path.join(beta,'data/pipeline.md'),'utf8'),/Product Designer|\/alpha\//);
  const noSource=cli('dice-scan.mjs',['--profile','alpha','--dry-run']);assert.notEqual(noSource.status,0);assert.match(noSource.stderr,/disabled|unsupported/);
  const excludedProfile=yaml.load(fs.readFileSync(path.join(alpha,'config/profile.yml'),'utf8'));
  excludedProfile.search_preferences.portal_preferences={excluded:['company_careers']};
  write(alpha,'config/profile.yml',excludedProfile);
  assert.throws(()=>resolveJobScanConfig(alpha),/No scanner or manual source/,'explicit profile portal exclusions beat configured defaults');
  excludedProfile.search_preferences.portal_preferences={excluded:[]};write(alpha,'config/profile.yml',excludedProfile);
  const unsafe=cli('jd-prefilter.mjs',['--profile','alpha','--dry-run']);assert.notEqual(unsafe.status,0);assert.match(unsafe.stderr,/not audited/);
  const bypass=cli('generate-pdf.mjs',['--profile','alpha','source.html','result.pdf']);assert.notEqual(bypass.status,0);assert.match(bypass.stderr,/not audited/);
  // Every approved adapter must resolve source/filter settings before its read-only preview.
  const sources=Object.keys(SCANNER_REGISTRY).map(id=>({id,enabled:true}));
  const betaScan=yaml.load(fs.readFileSync(path.join(beta,'config/job-scan.yml'),'utf8'));
  betaScan.sources=sources;write(beta,'config/job-scan.yml',betaScan);
  for(const {script} of Object.values(SCANNER_REGISTRY)) {
    const preview=cli(script,['--profile','beta','--dry-run']);assert.equal(preview.status,0,script+': '+preview.stderr);
    const data=JSON.parse(preview.stdout);assert.equal(data.profile_id,'beta');assert.equal(data.searches[0].query,'Security Engineer');
  }
  const alphaScan=yaml.load(fs.readFileSync(path.join(alpha,'config/job-scan.yml'),'utf8'));
  alphaScan.sources=[{id:'ats_companies',enabled:true},{id:'remotive_security',enabled:true},{id:'dice_security',enabled:true}];write(alpha,'config/job-scan.yml',alphaScan);
  for(const script of ['remotive-scan.mjs','dice-scan.mjs']) {
    const file=path.join(fixture,script);let code=fs.readFileSync(file,'utf8');
    code=code.replace("import { scannerRuntime", "import './mock-fetch.mjs';\nimport { scannerRuntime");fs.writeFileSync(file,code);
    const result=cli(script,['--profile','alpha']);assert.equal(result.status,0,result.stdout+result.stderr);
  }
  const sourceCalls=fs.readFileSync(path.join(alpha,'data/fixture-fetch.log'),'utf8');
  assert.match(sourceCalls,/remotive\.com.*search=Product\+Designer/);
  assert.match(sourceCalls,/dice\.com.*q=Product\+Designer.*location=Remote/);
  assert.match(fs.readFileSync(path.join(alpha,'data/pipeline.md'),'utf8'),/remote-one/);
  write(alpha,'portals.yml',{title_filter:{positive:['Product Designer'],negative:[]},tracked_companies:[{name:'Box',careers_url:'https://job-boards.greenhouse.io/fictional-alpha',enabled:true}],search_queries:[{query:'Product Designer',enabled:true}]});
  const companiesFile=path.join(fixture,'company-careers-scanner.mjs');let companyCode=fs.readFileSync(companiesFile,'utf8');companyCode=companyCode.replace("import { scannerRuntime", "import './mock-fetch.mjs';\nimport { scannerRuntime");fs.writeFileSync(companiesFile,companyCode);
  const companies=cli('company-careers-scanner.mjs',['--profile','alpha']);assert.equal(companies.status,0,companies.stderr);assert.match(companies.stdout,/Scanning 1 companies/);
  assert.doesNotMatch(companies.stdout,/Scanning [2-9][0-9]+ companies/);
  write(alpha,'config/legacy-company-inventory.json',JSON.stringify([{label:'Migrated Fictional Co',ats:'greenhouse',slug:'migrated-alpha',notes:'Fictional preserved local history'},{label:'Box',ats:'greenhouse',slug:'preserved-box',notes:'Fictional preserved local history'}]));
  const migrated=cli('company-careers-scanner.mjs',['--profile','alpha']);assert.equal(migrated.status,0,migrated.stdout+migrated.stderr);assert.match(migrated.stdout,/Scanning 2 companies/,'migrated inventory combines with configured portals without the embedded list');
  const canonicalMigration=cli('scan.mjs',['--profile','alpha']);assert.equal(canonicalMigration.status,0,canonicalMigration.stdout+canonicalMigration.stderr);assert.match(canonicalMigration.stdout,/Scanning 2 companies/,'canonical ATS entry point includes private migrated inventory');
  write(alpha,'config/legacy-company-inventory.json',JSON.stringify([{label:'Unsafe Fictional Co',ats:'greenhouse',slug:'unsafe',command:'disallowed'}]));
  const invalidInventory=cli('company-careers-scanner.mjs',['--profile','alpha']);assert.notEqual(invalidInventory.status,0);assert.match(invalidInventory.stderr,/inventory|unsupported|command/i);
  fs.unlinkSync(path.join(alpha,'config/legacy-company-inventory.json'));
  const originalBeta=fs.readFileSync(path.join(beta,'data/pipeline.md'),'utf8');
  const quality=cli('jd-quality-gate.mjs',['--profile','alpha','--dry-run']);assert.equal(quality.status,0,quality.stderr);
  assert.equal(fs.readFileSync(path.join(beta,'data/pipeline.md'),'utf8'),originalBeta);
  const liveness=cli('check-liveness.mjs',['--profile','alpha','--dry-run','https://fictional.example.test/one']);assert.equal(liveness.status,0,liveness.stderr);
  const savedQueue=fs.readFileSync(path.join(alpha,'data/pipeline.md'),'utf8');
  write(alpha,'data/pipeline.md',savedQueue+'\n- [ ] https://job-boards.greenhouse.io/fictional-alpha/jobs/101\n- [ ] https://job-boards.greenhouse.io/fictional-alpha/jobs/202\n');
  const bounded=cli('fetch-jds.mjs',['--profile','alpha','--url','https://job-boards.greenhouse.io/fictional-alpha/jobs/101','--dry-run']);assert.equal(bounded.status,0,bounded.stderr);assert.match(bounded.stdout,/101/);assert.doesNotMatch(bounded.stdout,/202/);
  const malformed=cli('fetch-jds.mjs',['--profile','alpha','--url','--dry-run']);assert.notEqual(malformed.status,0);assert.match(malformed.stderr,/--url/);
  write(alpha,'data/pipeline.md',savedQueue);
  write(fixture,'fixture-fetch-modes.mjs',`import fs from 'node:fs';import path from 'node:path';import {fileURLToPath} from 'node:url';import {resolveWorkspaceContext} from './lib/workspace-context.mjs';
const context=resolveWorkspaceContext(path.dirname(fileURLToPath(import.meta.url)));const root=context.workspaceRoot;
globalThis.fetch=async(input)=>{const url=String(input);fs.appendFileSync(path.join(root,'data','request-outcomes.log'),url+'\\n');const mode=JSON.parse(fs.readFileSync(path.join(root,'config','fixture-source-mode.json'),'utf8')).mode;
if(mode==='failed'||mode==='partial'&&url.includes('First'))throw new Error('Fictional request failure');
if(mode==='geo')return {ok:true,status:200,json:async()=>({jobs:[{title:'Product Designer',company_name:'Fictional Remote Co',url:'https://fictional.example.test/geo-US',candidate_required_location:'United States'},{title:'Product Designer',company_name:'Fictional Remote Co',url:'https://fictional.example.test/geo-CA',candidate_required_location:'Canada'}]})};
return {ok:true,status:200,json:async()=>({jobs:[]}),text:async()=>'<feed></feed>'};};`);
  for(const script of ['remotive-scan.mjs','jobbank-scan.mjs']) {
    const file=path.join(fixture,script);let code=fs.readFileSync(file,'utf8').replace("import './mock-fetch.mjs';\n",'');
    code=code.replace("import { scannerRuntime", "import './fixture-fetch-modes.mjs';\nimport { scannerRuntime");fs.writeFileSync(file,code);
  }
  const boundedConfig={...alphaScan,sources:[{id:'jobbank_ca',enabled:true}],search:{queries:['First Role','Second Role','Third Role'],locations:['Ontario'],workplace_types:['any']},scan:{...alphaScan.scan,max_queries_per_source:1}};
  write(alpha,'config/job-scan.yml',boundedConfig);write(alpha,'config/fixture-source-mode.json',JSON.stringify({mode:'empty'}));
  const boundedBank=cli('jobbank-scan.mjs',['--profile','alpha']);assert.equal(boundedBank.status,0,boundedBank.stderr);
  const bankCalls=fs.readFileSync(path.join(alpha,'data/request-outcomes.log'),'utf8').trim().split('\n');assert.equal(bankCalls.length,1,'Job Bank executes the bounded plan once');assert.match(bankCalls[0],/fprov=ON/);
  fs.unlinkSync(path.join(alpha,'data/request-outcomes.log'));
  boundedConfig.sources=[{id:'remotive_security',enabled:true}];write(alpha,'config/job-scan.yml',boundedConfig);
  const boundedRemote=cli('remotive-scan.mjs',['--profile','alpha']);assert.equal(boundedRemote.status,0,boundedRemote.stderr);
  assert.equal(fs.readFileSync(path.join(alpha,'data/request-outcomes.log'),'utf8').trim().split('\n').length,1,'Remotive executes the bounded plan once');
  write(alpha,'config/fixture-source-mode.json',JSON.stringify({mode:'geo'}));const geographicallyScoped=cli('remotive-scan.mjs',['--profile','alpha']);assert.equal(geographicallyScoped.status,0,geographicallyScoped.stderr);const scopedQueue=fs.readFileSync(path.join(alpha,'data/pipeline.md'),'utf8');assert.match(scopedQueue,/geo-CA/);assert.doesNotMatch(scopedQueue,/geo-US/);
  boundedConfig.scan.max_queries_per_source=2;write(alpha,'config/job-scan.yml',boundedConfig);
  for(const mode of ['failed','partial','empty']) {
    write(alpha,'config/fixture-source-mode.json',JSON.stringify({mode}));
    const outcome=cli('job-scan.mjs',['scan','--profile','alpha']);
    assert.equal(outcome.status===0,mode==='empty',outcome.stdout+outcome.stderr);
    const structured=outcome.stdout.split('\n').filter(line=>line.startsWith('CAREER_OPS_SOURCE_RESULT ')).map(line=>JSON.parse(line.slice('CAREER_OPS_SOURCE_RESULT '.length)));
    assert.equal(structured.length,1,'source produces a structured outcome');assert.equal(structured[0].status,mode==='empty'?'complete':mode);
  }
  write(alpha,'config/job-scan.yml',alphaScan);
  write(fixture,'mock-browser-failure.mjs',`import {chromium} from 'playwright';chromium.launch=async()=>{throw new Error('Fictional browser unavailable');};`);
  const browserScript=path.join(fixture,'allegiscyber-scan.mjs');fs.writeFileSync(browserScript,fs.readFileSync(browserScript,'utf8').replace("import { scannerRuntime","import './mock-browser-failure.mjs';\nimport { scannerRuntime"));
  const browserFailure=cli('allegiscyber-scan.mjs',['--profile','beta'],{ALLEGIS_WINDOWS_NODE:'1'});assert.notEqual(browserFailure.status,0,browserFailure.stdout+browserFailure.stderr);assert.match(browserFailure.stdout,/"status":"failed"/);assert.match(browserFailure.stdout,/Fictional browser unavailable/);
  write(fixture,'mock-hiringcafe-acquisition.mjs',`import fs from 'node:fs';import path from 'node:path';import {fileURLToPath} from 'node:url';import {EventEmitter} from 'node:events';import {chromium} from 'playwright';import {resolveWorkspaceContext} from './lib/workspace-context.mjs';
const selected=resolveWorkspaceContext(path.dirname(fileURLToPath(import.meta.url))),mode=JSON.parse(fs.readFileSync(path.join(selected.workspaceRoot,'config/hiringcafe-fixture.json'),'utf8')).mode,originalTimeout=globalThis.setTimeout;
globalThis.setTimeout=(callback,delay,...args)=>originalTimeout(callback,delay===25000?1:delay,...args);
globalThis.fetch=async(url)=>{if(!String(url).startsWith('/api/search-jobs?'))throw new Error('Unexpected fixture request');return {ok:true,status:200,json:async()=>mode==='invalid-direct'?{unexpected:'payload'}:{jobs:[]}};};
const response=(url,type,payload)=>({url:()=>url,status:()=>200,request:()=>({resourceType:()=>type}),json:async()=>payload});
chromium.launch=async()=>{const context=new EventEmitter();context.newPage=async()=>{const page=new EventEmitter();page.goto=async(url)=>{page.emit('response',response(url,'document',null));if(url.includes('searchState=')&&['empty-captured','invalid-captured'].includes(mode))page.emit('response',response('https://hiring.cafe/api/search-jobs?fixture=1','fetch',mode==='empty-captured'?{jobs:[]}:{unexpected:'payload'}));};page.waitForTimeout=async()=>{};page.title=async()=>mode==='challenge'?'Just a moment...':'Fictional HiringCafe';page.evaluate=async(callback,args)=>mode==='no-data'?null:callback(args);context.emit('page',page);return page;};return {newContext:async()=>context,close:async()=>{}};};`);
  const cafeScript=path.join(fixture,'hiringcafe-scan.mjs');fs.writeFileSync(cafeScript,fs.readFileSync(cafeScript,'utf8').replace("import { scannerRuntime","import './mock-hiringcafe-acquisition.mjs';\nimport { scannerRuntime"));
  const cafeQueueBefore=fs.readFileSync(path.join(beta,'data/pipeline.md'),'utf8');
  for(const mode of ['challenge','no-data','invalid-captured','invalid-direct','empty-captured','empty-direct']) {
    write(beta,'config/hiringcafe-fixture.json',JSON.stringify({mode}));const cafe=cli('hiringcafe-scan.mjs',['--profile','beta'],{HC_WINDOWS_NODE:'1'});const expectedEmpty=mode.startsWith('empty-');
    assert.equal(cafe.status===0,expectedEmpty,mode+': '+cafe.stdout+cafe.stderr);
    const report=cafe.stdout.split('\n').filter(line=>line.startsWith('CAREER_OPS_SOURCE_RESULT ')).map(line=>JSON.parse(line.slice('CAREER_OPS_SOURCE_RESULT '.length))).at(-1);assert(report,mode+': missing structured outcome');assert.equal(report.status==='complete',expectedEmpty,mode+': '+JSON.stringify(report));
    assert.equal(fs.readFileSync(path.join(beta,'data/pipeline.md'),'utf8'),cafeQueueBefore,'failed or empty acquisition leaves the queue intact');
  }
  // A real fictional DOCX is confined to each accepted candidate's configured output.
  for(const [id,root,name] of [['alpha',alpha,'Avery Fictional'],['beta',beta,'Blair Fictional']]) {
    initializeMasterResume(root);write(root,'source.md','Built a fictional scheduling service and checked task completion.');
    const {source}=importMasterResume(root,path.join(root,'source.md'));const master=loadMasterResume(root);
    master.projects.push({id:'project-tool',name:'Fictional scheduling tool',context:'independent',purpose:'Route staff tasks',contribution:'Implemented task routing',methods:['JavaScript'],outcome:'Staff checked task completion',original_wording:'Built a fictional scheduling service and checked task completion.',source_refs:[{source_id:source.id,locator:'all'}],confirmation:{state:'draft',revision:1},disclosure:{state:'public'}});
    updateMasterResume(root,master);reviewMasterResume(root);confirmMasterResume(root,{candidateConfirmed:true,statement:'Fictional test candidate confirms the reviewed complete inventory.',reconcile:true});
    write(root,'output/Fictional Company/Designer/resume.md',`# Source Header\n\n**Product Designer | Remote**\nsource@example.test\n\n## Summary\nBuilt a fictional scheduling service.\n\n## Experience\n### Fictional Studio\n*Product Designer | 2020 - Present*\n- Delivered task routing through documented methods.\n\n## Skills\nJavaScript\n\n## Education\nFictional College\n`);
    const rendered=cli('generate-resume-docx.mjs',['--profile',id,'output/Fictional Company/Designer']);assert.equal(rendered.status,0,rendered.stderr+rendered.stdout);
    const file=path.join(root,'output/Fictional Company/Designer',name.replaceAll(' ','-')+'-Resume.docx');assert(fs.statSync(file).size>1000);
    assert(!fs.existsSync(path.join(fixture,'output')));
    const readyConfig=loadCandidateConfig(root,{requireCv:true});
    if(id==='alpha') {
      const emptyDir=path.join(root,'output/Fictional Company/Empty');fs.mkdirSync(emptyDir,{recursive:true});
      const documentsBefore=fs.readFileSync(path.join(root,'config/documents.yml'),'utf8');const missingEvidence=yaml.load(documentsBefore);missingEvidence.evidence={enabled:true,title:'Selected Work',source_path:'missing-evidence.md'};write(root,'config/documents.yml',missingEvidence);
      const invalid=loadCandidateConfig(root,{requireCv:true});assert.equal(invalid.document_readiness.valid,false);
      await assert.rejects(generateDocxForDirectory(emptyDir,TIER.a,invalid),/evidence|ready/i);
      await assert.rejects(generatePdfForDirectory(emptyDir,invalid),/evidence|ready/i);
      assert.deepEqual(fs.readdirSync(emptyDir),[],'blocked renderers create no artifacts');write(root,'config/documents.yml',documentsBefore);
      const parentLock=acquireWorkspaceLock({workspaceRoot:root,profileId:id});
      try {
        await assert.rejects(generateDocxForDirectory(emptyDir,TIER.a,readyConfig),/busy/i);
        await assert.rejects(generatePdfForDirectory(emptyDir,readyConfig),/busy/i);
        await assert.rejects(generateDocxForDirectory(emptyDir,TIER.a,readyConfig,{lockToken:'wrong-token'}),/busy/i);
        await generateDocxForDirectory(emptyDir,TIER.a,readyConfig,{lockToken:parentLock.token});await generatePdfForDirectory(emptyDir,readyConfig,{lockToken:parentLock.token});
        const queueFile=path.join(root,'data/pipeline.md');const queueBefore=fs.readFileSync(queueFile,'utf8');write(root,'data/pipeline.md','- [ ] https://fictional.example.test/locked\n');
        assert.throws(()=>updatePipelineFile(queueFile,[{url:'/locked',to:'[→]'}]),/busy/i);
        updatePipelineFile(queueFile,[{url:'/locked',to:'[→]'}],{workspaceRoot:root,profileId:id,lockToken:parentLock.token});assert.match(fs.readFileSync(queueFile,'utf8'),/\[→\]/);write(root,'data/pipeline.md',queueBefore);
        assert(fs.existsSync(path.join(root,'data/.career-ops.lock')),'library calls preserve parent lock');
      }finally{parentLock.release();}
      assert(!fs.existsSync(path.join(root,'data/.career-ops.lock')));
      const standaloneFile=path.join(root,'data/runtime-lock-fixture.md');write(root,'data/runtime-lock-fixture.md','- [ ] https://fictional.example.test/standalone\n');updatePipelineFile(standaloneFile,[{url:'/standalone',to:'[→]'}]);assert.match(fs.readFileSync(standaloneFile,'utf8'),/\[→\]/);assert(!fs.existsSync(path.join(root,'data/.career-ops.lock')),'standalone library update releases its own lock');assert.throws(()=>updatePipelineFile(standaloneFile,[{url:'/standalone',from:'[→]',to:'[ ]'}],{workspaceRoot:beta,profileId:'beta'}),/inside|outside/i);
      write(beta,'jds/foreign.md','**URL:** https://fictional.example.test/foreign\n\n---\nFOREIGN-JD-PRIVATE-MARKER\n');fs.mkdirSync(path.join(root,'jds'),{recursive:true});
      const foreignLink=path.join(root,'jds/foreign.md');let linked=false;
      try{fs.symlinkSync(path.join(beta,'jds/foreign.md'),foreignLink,'file');linked=true;}catch(error){if(process.platform!=='win32'||error.code!=='EPERM')throw error;console.log('Foreign-file symlink regression requires WSL; Windows denied link creation.');}
      if(linked){const isolated=cli('pre-research-gate.mjs',['--profile',id,'--dry-run']);assert.notEqual(isolated.status,0);assert.match(isolated.stderr,/symlink|inside|outside/i);assert.doesNotMatch(isolated.stdout,/FOREIGN-JD-PRIVATE-MARKER/);fs.unlinkSync(foreignLink);}
      // Exercise the real containment check on Windows too, using a controlled
      // realpath answer for one fictional file when native file links need privilege.
      write(root,'jds/foreign.md','**URL:** https://fictional.example.test/foreign\n\n---\nFOREIGN-JD-PRIVATE-MARKER\n');
      write(fixture,'mock-foreign-jd-realpath.mjs',`import fs from 'node:fs';import path from 'node:path';import {fileURLToPath} from 'node:url';import {resolveWorkspaceContext} from './lib/workspace-context.mjs';const engine=path.dirname(fileURLToPath(import.meta.url)),selected=resolveWorkspaceContext(engine),alias=path.join(selected.workspaceRoot,'jds','foreign.md'),foreign=path.join(engine,'profiles','beta','jds','foreign.md'),original=fs.realpathSync;fs.realpathSync=function(file,...args){return path.resolve(String(file))===alias?foreign:original.call(fs,file,...args);};`);
      const researchTool=path.join(fixture,'pre-research-gate.mjs');fs.writeFileSync(researchTool,fs.readFileSync(researchTool,'utf8').replace("import { runtimeContext","import './mock-foreign-jd-realpath.mjs';\nimport { runtimeContext"));
      const controlled=cli('pre-research-gate.mjs',['--profile',id,'--dry-run']);assert.notEqual(controlled.status,0);assert.match(controlled.stderr,/symlink|inside|outside/i);assert.doesNotMatch(controlled.stdout,/FOREIGN-JD-PRIVATE-MARKER/);fs.unlinkSync(foreignLink);
      const lines=[],oldLog=console.log;console.log=(...items)=>lines.push(items.join(' '));
      try{verifyContractResumeDirectory(path.dirname(file),{...readyConfig,role_type:'CONTRACT'});}finally{console.log=oldLog;}
      assert.doesNotMatch(lines.join('\n'),/missing \[C\] prefix/,'explicit confirmed contract route works with stable role directories');
      await assert.rejects(generateDocxForDirectory(path.dirname(file),TIER.a,{...readyConfig,role_type:'UNKNOWN'}),/UNKNOWN/);
      assert.throws(()=>verifyContractResumeDirectory(path.join(beta,'output','Fictional Company','Designer'),{...readyConfig,role_type:'CONTRACT'}),/outside|within|inside/i,'library verifiers cannot read another profile directory');
    }
    write(root,'cv.md',fs.readFileSync(path.join(root,'cv.md'),'utf8')+'\nUnconfirmed manual divergence.');
    await assert.rejects(generateDocxForDirectory(path.dirname(file),TIER.a,readyConfig),/master.*not ready/i);
  }
  write(fixture,'config/legacy-company-inventory.json',JSON.stringify([{label:'Existing Fictional Co',ats:'greenhouse',slug:'existing-fictional-co',notes:'Preserved fictional history'}]));
  write(fixture,'data/pipeline.md','- [ ] https://job-boards.greenhouse.io/new-fictional-co/jobs/123\n');
  const sharedScannerBefore=fs.readFileSync(path.join(fixture,'company-careers-scanner.mjs'),'utf8');
  const registered=cli('company-auto-register.mjs');assert.equal(registered.status,0,registered.stdout+registered.stderr);
  const inventoryAfter=JSON.parse(fs.readFileSync(path.join(fixture,'config/legacy-company-inventory.json'),'utf8'));assert.equal(inventoryAfter.length,2);assert.equal(inventoryAfter[0].notes,'Preserved fictional history');assert.equal(inventoryAfter[1].slug,'new-fictional-co');assert.equal(fs.readFileSync(path.join(fixture,'company-careers-scanner.mjs'),'utf8'),sharedScannerBefore,'legacy auto-registration writes private inventory instead of shared code');
 console.log('Profile runtime tests passed.');
}finally{fs.rmSync(fixture,{recursive:true,force:true});}
