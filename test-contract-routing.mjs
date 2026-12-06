import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import yaml from 'js-yaml';
import {loadCandidateConfig} from './lib/candidate-config.mjs';
import {generatePdfForDirectory} from './generate-html-pdf.mjs';
import {generateDocxForDirectory,TIER} from './generate-resume-docx.mjs';
import {verifyContractResumeDirectory} from './verify-resume-contract.mjs';
import {verifyVisualDirectory,getPageCount} from './verify-visual.mjs';
const root=fs.mkdtempSync(path.join(os.tmpdir(),'career-contract-'));
try {
  fs.mkdirSync(path.join(root,'config'));const dir=path.join(root,'output','Fictional Controls Lab','Security Consultant');fs.mkdirSync(dir,{recursive:true});
  fs.writeFileSync(path.join(root,'config/profile.yml'),yaml.dump({candidate:{full_name:'Taylor Fixture',email:'taylor.fixture@example.test',phone:'+1-555-0123',location:'Remote'},target_roles:{primary:['Security Consultant']},location:{country:'United States'}}));
  fs.writeFileSync(path.join(root,'config/documents.yml'),yaml.dump({schema_version:1,paths:{output_root:'output',staging_root:'output/staging',interview_root:'interview-prep'},artifacts:{pdf:true,docx:true,cover_letter:false},evidence:{enabled:false,title:'',source_path:'article-digest.md'},presentation:{header_location:'candidate'}}));
  const summary=Array.from({length:10},(_,i)=>`- Delivered documented control review outcome ${i+1} using a structured assessment workflow, traceable review notes, and remediation validation. The fictional engagement covered service ownership, operational requirements, evidence collection, and clear handoffs to the responsible delivery team.`).join('\n');
  const blocks=[];
  for(let group=0;group<3;group++){
    blocks.push(`**${['Control Coverage','Remediation Validation','Delivery and Reporting'][group]}**`);
    for(let j=0;j<5;j++){
      const index=group*5+j+1;
      blocks.push(`- Reduced documented control gap ${index} through **control validation ${index}** using source reviews, structured evidence collection, and repeatable assessment checklists. The fictional work linked the affected service requirement to an accountable owner, documented the observed behavior, compared remediation alternatives, and confirmed the agreed correction against the original acceptance criteria. A recorded outcome clarified follow-up ownership.`);
    }
  }
  const earlier=Array.from({length:6},(_,i)=>`- Improved control handoff ${i+1} using **review playbook ${i+1}** with documented evidence criteria and a structured owner review. The fictional work reconciled source records, clarified the expected outcome, recorded the accepted correction, and supplied a reusable decision summary so the delivery team could repeat the validation.`).join('\n\n');
  const resume=`# Taylor Fixture\n\n**Security Consultant | Remote**\ntaylor.fixture@example.test · +1-555-0123\n\n## Summary\n${summary}\n\n## Skills\nControls: Review documentation, remediation validation | Delivery: Evidence collection, reporting\n\n## Professional Experience\n### Fictional Controls Lab | Remote\n*Security Consultant · 2020 - Present*\n**Environment: Documented assessment workflows, evidence repositories, acceptance checklists**\n${blocks.join('\n\n')}\n\n### Fictional Services Cooperative | Remote\n*Controls Analyst · 2017 - 2020*\n**Environment: Review playbooks, evidence records, service acceptance checklists**\n${earlier}\n\n## Education\n### Fictional Institute\n*Bachelor of Information Systems*\n\n## Certifications\n- FCT - Fictional Controls Training (Fictional Institute)\n`;
  fs.writeFileSync(path.join(root,'cv.md'),resume);fs.writeFileSync(path.join(dir,'resume.md'),resume);
  const config={...loadCandidateConfig(root,{requireCv:true}),role_type:'CONTRACT'};
  assert.equal(verifyContractResumeDirectory(dir,config),0,'Explicit evaluated CONTRACT route must preserve all contract content checks.');
  await generatePdfForDirectory(dir,config);await generateDocxForDirectory(dir,TIER.contract,config);
  const pdf=path.join(dir,'Taylor-Fixture-Resume.pdf'),pages=getPageCount(pdf);
  assert.ok(pages>=3&&pages<=6,`Contract submission must remain 3-6 pages; got ${pages}.`);
  assert.equal(await verifyVisualDirectory(dir,config),0);
  assert.ok(fs.statSync(path.join(dir,'Taylor-Fixture-Resume.docx')).size>1000);
  console.log(`Contract routing test passed: explicit type, summary/Environment/content rules, PDF/DOCX, ${pages} pages, visual verification.`);
} finally {assert.ok(root.startsWith(path.resolve(os.tmpdir())+path.sep));fs.rmSync(root,{recursive:true,force:true});}


