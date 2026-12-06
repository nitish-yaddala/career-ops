import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import yaml from 'js-yaml';
import {runWorkflow,completeAgentTask,planWorkflow} from './lib/stage-runner.mjs';
import {executeStage} from './lib/stage-operations.mjs';
import {fileHash} from './lib/workspace-state.mjs';
const roots=[];
function fixture(){
  const root=fs.mkdtempSync(path.join(os.tmpdir(),'career-stage-regression-'));roots.push(root);
  fs.mkdirSync(path.join(root,'config'));fs.mkdirSync(path.join(root,'evidence'));fs.mkdirSync(path.join(root,'output','Company','Role'),{recursive:true});
  fs.writeFileSync(path.join(root,'config/profile.yml'),yaml.dump({candidate:{full_name:'Fictional Review',email:'fictional.review@example.test',location:'Remote'},target_roles:{primary:['Product Designer']},location:{country:'United States'}}));
  fs.writeFileSync(path.join(root,'config/documents.yml'),yaml.dump({schema_version:1,paths:{output_root:'output',staging_root:'output/staging',interview_root:'interview-prep'},artifacts:{pdf:false,docx:false,cover_letter:false},evidence:{enabled:false,title:'',source_path:'evidence/custom.md'},presentation:{header_location:'candidate'}}));
  fs.writeFileSync(path.join(root,'evidence/custom.md'),'confirmed original evidence');
  fs.writeFileSync(path.join(root,'cv.md'),'# Fictional Review\n## Professional Experience\n### Fictional Employer\n*Product Designer | 2020 - Present*\n- Delivered confirmed research through interviews.');
  const role={id:'example-role',directory:'output/Company/Role',url:null,decision:'PASS',role_type:'FULL_TIME'},dir=path.join(root,role.directory);
  fs.writeFileSync(path.join(dir,'jd.md'),'Fictional complete job description with relevant design requirements. '.repeat(12));
  fs.writeFileSync(path.join(dir,'evaluation.json'),JSON.stringify({decision:'PASS',role_type:'FULL_TIME',reason:'Documented fictional experience supports this role.',sources:['cv.md','jd.md']}));
  fs.writeFileSync(path.join(dir,'evaluation.md'),'Factual evaluation with source references and explicit gaps.');
  fs.writeFileSync(path.join(dir,'research-card.md'),'Sources: https://example.test/fixture\nFactual research text. '.repeat(4));
  fs.writeFileSync(path.join(dir,'match-matrix.md'),'Requirements map to confirmed candidate facts. Explicit gaps remain visible. '.repeat(3));
  fs.writeFileSync(path.join(dir,'resume.md'),'Confirmed fictional application source content. '.repeat(12));
  fs.writeFileSync(path.join(dir,'linkedin-about.txt'),'Confirmed fictional professional background and practitioner experience. '.repeat(3));
  return {root,dir,role,context:{engineRoot:root,workspaceRoot:root,profileId:'fictional',legacy:false}};
}
const ready=()=>({ready:true,errors:[]});
test.after(()=>roots.forEach(root=>fs.rmSync(root,{recursive:true,force:true})));

test('configured evidence change invalidates research',async()=>{
  const {root,role,context}=fixture();let calls=0;
  const docsFile=path.join(root,'config/documents.yml'),documents=yaml.load(fs.readFileSync(docsFile,'utf8'));documents.evidence.enabled=true;documents.evidence.title='Selected Evidence';fs.writeFileSync(docsFile,yaml.dump(documents));
  const deps={readiness:ready,execute:async()=>{calls++;return {status:'complete',outputs:[]};}};
  const run=await runWorkflow(context,{from:'research',through:'research',roles:[role]},deps);
  fs.writeFileSync(path.join(root,'evidence/custom.md'),'corrected confirmed evidence');
  await runWorkflow(context,{runId:run.run_id},deps);assert.equal(calls,2);
});
test('changed application questions invalidate writing',async()=>{
  const {dir,role,context}=fixture();let calls=0;fs.writeFileSync(path.join(dir,'application-questions.md'),'Original question');
  const deps={readiness:ready,execute:async()=>{calls++;return {status:'complete',outputs:[]};}};
  const run=await runWorkflow(context,{from:'write',through:'write',roles:[role]},deps);
  fs.writeFileSync(path.join(dir,'application-questions.md'),'Corrected question');await runWorkflow(context,{runId:run.run_id},deps);assert.equal(calls,2);
});
test('restored or revised shared references invalidate completed writing',async()=>{
  const {root,role,context}=fixture();let calls=0;
  const policyRoot=path.join(root,'skills','resume');fs.mkdirSync(policyRoot,{recursive:true});
  fs.writeFileSync(path.join(policyRoot,'resume-tailoring.md'),'Use the canonical references/action-verbs.md guidance.');
  const deps={readiness:ready,execute:async()=>{calls++;return {status:'complete',outputs:[]};}};
  const run=await runWorkflow(context,{from:'write',through:'write',roles:[role]},deps);
  const reference=path.join(policyRoot,'references','action-verbs.md');fs.mkdirSync(path.dirname(reference));fs.writeFileSync(reference,'Confirmed actions only.');
  await runWorkflow(context,{runId:run.run_id},deps);assert.equal(calls,2,'Restoring a missing reference invalidates prior writing evidence');
  fs.writeFileSync(reference,'Confirmed actions and attributable outcomes only.');await runWorkflow(context,{runId:run.run_id},deps);assert.equal(calls,3,'Reference revision invalidates prior writing evidence');
  await runWorkflow(context,{runId:run.run_id},deps);assert.equal(calls,3,'Unchanged reference evidence remains reusable');
});
test('changed queue invalidates deduplication',async()=>{
  const {root,context}=fixture();fs.mkdirSync(path.join(root,'data'));fs.writeFileSync(path.join(root,'data/pipeline.md'),'- [ ] https://example.test/one\n');let calls=0;
  const deps={readiness:ready,execute:async()=>{calls++;return {status:'complete',outputs:[]};}};
  const run=await runWorkflow(context,{from:'deduplicate',through:'deduplicate'},deps);
  fs.appendFileSync(path.join(root,'data/pipeline.md'),'- [ ] https://example.test/two\n');await runWorkflow(context,{runId:run.run_id},deps);assert.equal(calls,2);
});
test('SKIP keeps evaluation evidence and reevaluates changed preferences',async()=>{
  const {root,role,context}=fixture();delete role.decision;let calls=0;
  const deps={readiness:ready,execute:async(stage,ctx,current)=>{calls++;current.decision='SKIP';return {status:'complete',outputs:[]};}};
  let run=await runWorkflow(context,{from:'evaluate',through:'evaluate',roles:[role]},deps);
  run=await runWorkflow(context,{runId:run.run_id},deps);assert.equal(run.roles[0].stages.evaluate.status,'complete');
  fs.appendFileSync(path.join(root,'config/profile.yml'),'\n# Candidate changed confirmed preferences\n');
  await runWorkflow(context,{runId:run.run_id},deps);assert.equal(calls,2);
});
test('preference change resumes a reviewed role through real fetch to a fresh evaluation task',async()=>{
  const {root,dir,role,context}=fixture();delete role.decision;
  const deps={readiness:ready},jdHash=fileHash(path.join(dir,'jd.md')),cvHash=fileHash(path.join(root,'cv.md'));
  let run=await runWorkflow(context,{from:'fetch',through:'evaluate',roles:[role]},deps);
  const originalTask=JSON.parse(fs.readFileSync(path.join(root,run.roles[0].stages.evaluate.task_packet)));
  fs.writeFileSync(path.join(dir,'evaluation.json'),JSON.stringify({decision:'NEEDS_REVIEW',role_type:'FULL_TIME',reason:'Confirmed location preferences require a human review before proceeding.',sources:['config/profile.yml','jd.md']}));
  run=completeAgentTask(context,run.run_id,originalTask.task_id,{task_id:originalTask.task_id,run_id:run.run_id,profile_id:context.profileId,input_key:originalTask.input_key});
  assert.equal(run.roles[0].stages.evaluate.status,'blocked','A genuine NEEDS_REVIEW evaluation still blocks downstream work');
  assert.equal(run.roles[0].decision,'NEEDS_REVIEW');
  const previousFetchKey=run.roles[0].stages.fetch.input_key;
  const profilePath=path.join(root,'config/profile.yml'),profile=yaml.load(fs.readFileSync(profilePath,'utf8'));
  profile.target_roles.primary.push('Staff Product Designer');fs.writeFileSync(profilePath,yaml.dump(profile));
  run=await runWorkflow(context,{runId:run.run_id},deps);
  const resumedRole=run.roles[0];
  assert.equal(resumedRole.stages.fetch.status,'complete','Valid unchanged JD must be revalidated despite the previous evaluation decision');
  assert.equal(resumedRole.stages.fetch.attempts,2);
  assert.notEqual(resumedRole.stages.fetch.input_key,previousFetchKey);
  assert.equal(fileHash(path.join(dir,'jd.md')),jdHash,'A preference edit does not replace the captured JD');
  assert.equal(fileHash(path.join(root,'cv.md')),cvHash,'A preference edit does not rewrite candidate facts');
  assert.equal(resumedRole.stages.evaluate.status,'needs_agent');
  const freshTask=JSON.parse(fs.readFileSync(path.join(root,resumedRole.stages.evaluate.task_packet)));
  assert.equal(freshTask.stage,'evaluate');assert.equal(freshTask.agent,'jd-evaluator');
  assert.notEqual(freshTask.task_id,originalTask.task_id);assert.notEqual(freshTask.input_key,originalTask.input_key);
  assert.equal(resumedRole.decision,'NEEDS_REVIEW','A new task does not approve the previous decision');
  assert.equal(run.status,'needs_agent');assert.equal(resumedRole.stages.write,undefined);
});

test('research and writing still refuse non-PASS evaluations',async()=>{
  for(const decision of ['NEEDS_REVIEW','SKIP'])for(const stage of ['research','write']){
    const {dir,role,context}=fixture();
    fs.writeFileSync(path.join(dir,'evaluation.json'),JSON.stringify({decision,role_type:'FULL_TIME',reason:'This evaluated role is not approved for application material.',sources:['cv.md','jd.md']}));
    const run=await runWorkflow(context,{from:stage,through:stage,roles:[role]},{readiness:ready});
    assert.equal(run.roles[0].decision,decision);
    assert.equal(run.roles[0].stages[stage].status,'failed',`${stage} must refuse ${decision}`);
    assert.match(run.roles[0].stages[stage].error,/A passing evaluated role is required/);
    assert.equal(run.roles[0].stages[stage].task_packet,undefined);
  }
});

test('writing still refuses an evaluation without a locked role type',async()=>{
  const {dir,role,context}=fixture();
  fs.writeFileSync(path.join(dir,'evaluation.json'),JSON.stringify({decision:'PASS',role_type:'UNKNOWN',reason:'The role type has not yet been confirmed for this posting.',sources:['cv.md','jd.md']}));
  const run=await runWorkflow(context,{from:'write',through:'write',roles:[role]},{readiness:ready});
  assert.equal(run.roles[0].stages.write.status,'failed');
  assert.match(run.roles[0].stages.write.error,/UNKNOWN role type needs review/);
  assert.equal(run.roles[0].stages.write.task_packet,undefined);
});

test('corrected imported JD refreshes the captured posting',async()=>{
  const {root,dir,role,context}=fixture();fs.unlinkSync(path.join(dir,'jd.md'));role.jd_file='source-jd.md';
  fs.writeFileSync(path.join(root,role.jd_file),'Original role details. '.repeat(30));
  await executeStage('fetch',context,role,{run_id:'fictional-run'});
  fs.writeFileSync(path.join(root,role.jd_file),'Corrected role details. '.repeat(30));
  await executeStage('fetch',context,role,{run_id:'fictional-run'});assert.match(fs.readFileSync(path.join(dir,'jd.md'),'utf8'),/Corrected role/);
});
test('missing tracker entry is recreated and changed status updates one row',async()=>{
  const {root,role,context}=fixture();role.stages={verify:{status:'complete'}};
  const deps={readiness:ready,execute:executeStage};
  let run=await runWorkflow(context,{from:'track',through:'track',roles:[role]},deps);
  const tracker=path.join(root,'data/applications.md');assert.ok(fs.existsSync(tracker));fs.unlinkSync(tracker);
  run=await runWorkflow(context,{runId:run.run_id},deps);assert.ok(fs.existsSync(tracker));
  role.decision='SKIP';await executeStage('track',context,role,{run_id:run.run_id});
  const text=fs.readFileSync(tracker,'utf8');assert.match(text,/No Aplicar/);assert.equal((text.match(/career-run-role:/g)||[]).length,1);
});
test('authorized verification repair can update output, rerender, and rerun once',async()=>{
  const {dir,role,context}=fixture();let verifies=0,renders=0;
  const deps={readiness:ready,execute:async(stage)=>{if(stage==='render'){renders++;return {status:'complete',outputs:[]};}verifies++;return verifies===1?{status:'needs_agent',failures:1}:{status:'complete',outputs:[]};}};
  let run=await runWorkflow(context,{from:'verify',through:'verify',roles:[role]},deps);
  const record=run.roles[0].stages.verify,task=JSON.parse(fs.readFileSync(path.join(context.workspaceRoot,record.task_packet)));
  fs.appendFileSync(path.join(dir,'resume.md'),'\nMechanical repair of existing source wording.\n');
  const result={task_id:task.task_id,run_id:run.run_id,profile_id:context.profileId,input_key:task.input_key,checks:Object.fromEntries(['factuality','keyword_map','xyz_audit','bolding','evidence_affinity','match_matrix','domain_rules'].map(key=>[key,true]))};
  assert.doesNotThrow(()=>completeAgentTask(context,run.run_id,task.task_id,result));
  run=await runWorkflow(context,{runId:run.run_id},deps);assert.equal(run.status,'complete');assert.equal(verifies,2);assert.equal(renders,1);
});
test('tracker URL matching never overwrites a different job with a shared prefix',async()=>{
  const {root,role,context}=fixture();fs.mkdirSync(path.join(root,'data'));role.stages={};role.url='https://example.test/job/1';role.company='Job One Company';role.title='Job One';
  const old='| 42 | 2026-01-01 | Job Ten Company | Job Ten | 4.8 | Applied | yes | output/Ten/Role | https://example.test/job/10 private human note |';
  fs.writeFileSync(path.join(root,'data/applications.md'),old+'\n');await executeStage('track',context,role,{run_id:'test-run'});
  const text=fs.readFileSync(path.join(root,'data/applications.md'),'utf8');assert.ok(text.includes(old));assert.match(text,/Job One Company/);
});
test('DOCX-only independent visual review completes without consuming a repair',async()=>{
  const {root,dir,role,context}=fixture();
  const docsPath=path.join(root,'config/documents.yml'),docs=yaml.load(fs.readFileSync(docsPath,'utf8'));docs.artifacts.docx=true;fs.writeFileSync(docsPath,yaml.dump(docs));
  const bullets=Array.from({length:7},(_,i)=>`- Improved **quality checkpoint ${i+1}** using documented reviews with traceable acceptance criteria.`).join('\n');
  const resume=`# Fictional Review\n\n**Product Designer | Remote**\nfictional.review@example.test\n\n## Summary\nProduct designer with documented fictional experience improving staff workflows through research and clear delivery.\n\n## Professional Experience\n### Fictional Employer | Remote\n*Product Designer · 2020 - Present*\n${bullets}\n\n## Skills\nDesign: Prototyping | Research: Interviews\n\n## Education\n### Fictional College\n*Bachelor of Design*\n\n## Certifications\n- FCT - Fictional Training (Fictional Institute)\n`;
  fs.writeFileSync(path.join(root,'cv.md'),resume);fs.writeFileSync(path.join(dir,'resume.md'),resume);
  const {loadCandidateConfig}=await import('./lib/candidate-config.mjs');const {generateDocxForDirectory,TIER}=await import('./generate-resume-docx.mjs');
  await generateDocxForDirectory(dir,TIER.a,loadCandidateConfig(root,{requireCv:true}));
  let run=await runWorkflow(context,{from:'verify',through:'verify',roles:[role]},{readiness:ready});
  assert.equal(run.roles[0].stages.verify.review_only,true);
  const task=JSON.parse(fs.readFileSync(path.join(root,run.roles[0].stages.verify.task_packet)));
  const files=fs.readdirSync(dir).filter(file=>file.endsWith('.docx'));
  const proof={schema_version:1,profile_id:context.profileId,run_id:run.run_id,role_id:role.id,reviewer:{kind:'independent_agent',id:'fictional-independent-reviewer'},reviewed_at:new Date().toISOString(),artifact_hashes:Object.fromEntries(files.map(file=>[file,fileHash(path.join(dir,file))])),source_hashes:{'resume.md':fileHash(path.join(dir,'resume.md'))},page_counts:Object.fromEntries(files.map(file=>[file,1])),checks:Object.fromEntries(['layout','readability','section_order','header','no_clipping','source_integrity'].map(key=>[key,true])),notes:'Fictional independent review of the generated one-page fixture and its source.',evidence_refs:files.map(file=>path.relative(root,path.join(dir,file)))};
  fs.writeFileSync(path.join(dir,'docx-visual-review.json'),JSON.stringify(proof));
  completeAgentTask(context,run.run_id,task.task_id,{task_id:task.task_id,run_id:run.run_id,profile_id:context.profileId,input_key:task.input_key});
  run=await runWorkflow(context,{runId:run.run_id},{readiness:ready});assert.equal(run.status,'complete');assert.equal(run.roles[0].repair_attempts,0);
  fs.appendFileSync(path.join(dir,files[0]),'changed');
  const stale=await executeStage('verify',context,run.roles[0],run);assert.equal(stale.status,'needs_agent');assert.equal(stale.review_only,true);
});
test('discovery-only preference controls default endpoint and explicit endpoint wins',async()=>{
  const {root,context}=fixture();fs.writeFileSync(path.join(root,'config/job-scan.yml'),yaml.dump({pipeline:{after_scan:'discovery_only'}}));
  const automatic=await planWorkflow(context,{}, {readiness:ready});assert.deepEqual(automatic.stages,['context','discover','deduplicate']);
  const explicit=await planWorkflow(context,{through:'track'},{readiness:ready});assert.ok(explicit.stages.includes('track'));
});
test('resume can extend an explicitly selected endpoint',async()=>{
  const {context,role}=fixture();const called=[];const deps={readiness:ready,execute:async(stage)=>{called.push(stage);return {status:'complete',outputs:[]};}};
  const initial=await runWorkflow(context,{from:'fetch',through:'fetch',roles:[role]},deps);
  const extended=await runWorkflow(context,{runId:initial.run_id,through:'evaluate'},deps);assert.equal(extended.options.through,'evaluate');assert.deepEqual(called,['fetch','evaluate']);
});
test('renderer revision invalidates completed rendering evidence',async()=>{
  const {root,role,context}=fixture();fs.writeFileSync(path.join(root,'generate-resume-docx.mjs'),'renderer revision one');let calls=0;
  const deps={readiness:ready,execute:async()=>{calls++;return {status:'complete',outputs:[]};}};
  const run=await runWorkflow(context,{from:'render',through:'render',roles:[role]},deps);
  fs.writeFileSync(path.join(root,'generate-resume-docx.mjs'),'renderer revision two');await runWorkflow(context,{runId:run.run_id},deps);assert.equal(calls,2);
});
