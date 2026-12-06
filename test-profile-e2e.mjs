import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import yaml from 'js-yaml';
import {fileURLToPath} from 'node:url';
import {createProfile,resolveWorkspaceContext,profileDirectory} from './lib/workspace-context.mjs';
import {runSetup} from './setup.mjs';
import {importMasterResume,loadMasterResume,updateMasterResume,reviewMasterResume,confirmMasterResume,getMasterResumeStatus} from './lib/master-resume.mjs';
import {runWorkflow,completeAgentTask} from './lib/stage-runner.mjs';
import {fileHash} from './lib/workspace-state.mjs';

const engine=path.dirname(fileURLToPath(import.meta.url));
const id='test-e2e-'+crypto.randomUUID().slice(0,8),root=profileDirectory(engine,id);
const protectedFiles=['cv.md','config/profile.yml','config/documents.yml','config/job-scan.yml','portals.yml','article-digest.md'];
const baseline=protectedFiles.map(file=>[file,fileHash(path.join(engine,file))]);
const bullets=[
  'Reduced checkout errors through **usability research** with eight fictional participants and prototype reviews.',
  'Improved task completion with **interaction design** by replacing ambiguous controls in the fictional scheduling workflow.',
  'Enabled accessible navigation through **accessibility testing** with keyboard reviews of the fictional service interface.',
  'Delivered consistent screens using **design systems** with reusable components and a documented contribution process.',
  'Resolved reporting confusion through **customer interviews** with a structured synthesis of fictional staff feedback.',
  'Accelerated review decisions using **prototyping** by comparing two fictional workflow alternatives with product partners.',
  'Improved handoffs through **cross-functional delivery** with annotated specs and review checkpoints.',
];
const source='# Fictional Career\nPortland, OR\n\n## Professional Experience\n### Northwind Studio\nProduct Designer | 2020 - Present\n'+bullets.map(b=>'- '+b).join('\n')+'\n\n## Education\nFictional College, Bachelor of Design\n## Certifications\nDesign Practice Certificate, Fictional Design Institute, active\n';
const jd='# Product Designer\n'+('This fictional public-source fixture describes product design, usability research, interaction design, accessibility testing, design systems, customer interviews, prototyping, and cross-functional delivery. The candidate will work with product partners and deliver annotated design specifications. ').repeat(3);
try {
  await createProfile(engine,id);
  const input=path.join(root,'source.md');fs.writeFileSync(input,source);
  await runSetup({nonInteractive:true,replace:true,name:'Avery Rowan',roles:['Product Designer'],locations:['Portland, OR'],workMode:'hybrid',preset:'general',email:'avery.rowan@example.test',phone:'+1-555-0100',linkedin:'',portfolio:'',github:'',resume:input,pdf:true,docx:true,coverLetter:false,evidence:false,headerLocation:'candidate'},{root,systemRoot:engine,emit(){}});
  const profilePath=path.join(root,'config/profile.yml'),profile=yaml.load(fs.readFileSync(profilePath,'utf8'));profile.candidate.location='Portland, OR';fs.writeFileSync(profilePath,yaml.dump(profile));
  const {source:imported}=importMasterResume(root,input),master=loadMasterResume(root);
  master.employment.push({id:'northwind-held-role',employer:{name:'Northwind Studio'},title:'Product Designer',dates:{start:{value:'2020',precision:'year',current:false},end:{value:null,precision:'unknown',current:true}},responsibilities:['Designed a fictional staff scheduling service'],methods:['Usability research','Prototyping'],outcome:'Improved task completion and implementation clarity',original_wording:source,source_refs:[{source_id:imported.id,locator:'all'}],confirmation:{state:'draft',revision:1},disclosure:{state:'public'}});
  const provenance={source_refs:[{source_id:imported.id,locator:'all'}],confirmation:{state:'draft',revision:1},disclosure:{state:'public'}};
  master.education.push({id:'design-degree',institution:'Fictional College',degree:'Bachelor of Design',status:'completed',original_wording:'Fictional College, Bachelor of Design',...provenance});
  master.credentials.push({id:'design-certificate',name:'Design Practice Certificate',issuer:'Fictional Design Institute',status:'active',original_wording:'Design Practice Certificate, Fictional Design Institute, active',...provenance});
  updateMasterResume(root,master);reviewMasterResume(root);confirmMasterResume(root,{candidateConfirmed:true,statement:'Fictional candidate reviewed all imported facts, chronology, questions and disclosure.',reconcile:true});
  assert.equal(getMasterResumeStatus(root).ready,true);
  const context=resolveWorkspaceContext(engine,{argv:['--profile',id],env:{}});
  const directory='output/Paper Kite Company/Product Designer';fs.mkdirSync(path.join(root,directory),{recursive:true});fs.writeFileSync(path.join(root,directory,'jd.md'),jd);
  const roles=[{id:'fictional-design-role',directory,url:null}];
  let run=await runWorkflow(context,{from:'fetch',through:'track',roles});
  assert.equal(run.roles[0].stages.evaluate.status,'needs_agent');
  const firstPacket=run.roles[0].stages.evaluate.task_packet;
  run=await runWorkflow(context,{runId:run.run_id});assert.equal(run.roles[0].stages.evaluate.task_packet,firstPacket);
  function acknowledge(stage){
    const pending=run.roles[0].stages[stage];assert.equal(pending.status,'needs_agent');const task=JSON.parse(fs.readFileSync(path.join(root,pending.task_packet)));
    run=completeAgentTask(context,run.run_id,task.task_id,{task_id:task.task_id,profile_id:id,run_id:run.run_id,input_key:task.input_key,checks:Object.fromEntries(['factuality','keyword_map','xyz_audit','bolding','evidence_affinity','match_matrix','domain_rules'].map(key=>[key,true]))});
  }
  fs.writeFileSync(path.join(root,directory,'evaluation.json'),JSON.stringify({decision:'PASS',role_type:'FULL_TIME',company:'Paper Kite Company',title:'Product Designer',reason:'Fictional confirmed work covers this design fixture; no eligibility conflict is present.',sources:['cv.md','jd.md'],gaps:[]}));
  fs.writeFileSync(path.join(root,directory,'evaluation.md'),'Fictional evidence-based evaluation. The documented candidate work aligns with this fixture; no unsupported experience is claimed.');
  acknowledge('evaluate');run=await runWorkflow(context,{runId:run.run_id});
  fs.writeFileSync(path.join(root,directory,'research-card.md'),'Sources: https://example.test/fictional-fixture\nFictional research fixture: usability research, interaction design, accessibility testing, design systems, customer interviews, prototyping, cross-functional delivery. All seven supported methods map to the supplied source.');
  fs.writeFileSync(path.join(root,directory,'match-matrix.md'),'JD requirement | Confirmed source | Gap\nUsability and interaction design | Northwind Studio factual source | None in this fictional fixture.\nEvidence affinity: disabled by candidate configuration.');
  acknowledge('research');run=await runWorkflow(context,{runId:run.run_id});
  const resume=`# Avery Rowan\n\n**Product Designer | Portland, OR**\navery.rowan@example.test · +1-555-0100\n\n## Summary\nProduct designer with confirmed experience improving staff workflows through research, accessible interfaces, and clear implementation collaboration.\n\n## Professional Experience\n\n### Northwind Studio | Portland, OR\n*Product Designer · 2020 - Present*\n\n${bullets.map(b=>'- '+b).join('\n')}\n\n## Skills\nDesign: Interaction design, prototyping | Research: Usability research, customer interviews\n\n## Education\n### Fictional College\n*Bachelor of Design*\n\n## Certifications\n- DPC - Design Practice Certificate (Fictional Design Institute)\n`;
  fs.writeFileSync(path.join(root,directory,'resume.md'),resume);
  fs.writeFileSync(path.join(root,directory,'linkedin-about.txt'),'Fictional product designer at Northwind Studio. I improve staff workflows through research, accessible interactions, reusable design components, and clear delivery with product partners.');
  acknowledge('write');run=await runWorkflow(context,{runId:run.run_id});
  assert.equal(run.status,'complete',JSON.stringify(run.roles[0].stages,null,2));
  assert.equal(run.roles[0].stages.verify.status,'complete');
  assert.ok(fs.statSync(path.join(root,directory,'Avery-Rowan-Resume.pdf')).size>5000);
  assert.ok(fs.statSync(path.join(root,directory,'Avery-Rowan-Resume.docx')).size>1000);
  const tracker=fs.readFileSync(path.join(root,'data/applications.md'),'utf8');assert.equal((tracker.match(/career-run-role:/g)||[]).length,1);
  fs.appendFileSync(path.join(root,directory,'Avery-Rowan-Resume.pdf'),'tamper');
  run=await runWorkflow(context,{runId:run.run_id});assert.equal(run.status,'complete');assert.equal(run.roles[0].stages.render.attempts,2);
  assert.equal((fs.readFileSync(path.join(root,'data/applications.md'),'utf8').match(/career-run-role:/g)||[]).length,1);
  for(const [file,hash]of baseline)assert.equal(fileHash(path.join(engine,file)),hash,`Protected legacy input changed: ${file}`);
  console.log('Profile end-to-end test passed: intake → staged agent handoffs → PDF/DOCX → real content/visual verification → tracker; tampering invalidated and repaired.');
} finally {if(fs.existsSync(root)){assert.ok(root.startsWith(path.join(engine,'profiles')+path.sep));fs.rmSync(root,{recursive:true,force:true});}}

