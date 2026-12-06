import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {validateDocxReview} from './lib/docx-review.mjs';
import {fileHash} from './lib/workspace-state.mjs';
const root=fs.mkdtempSync(path.join(os.tmpdir(),'career-docx-review-'));
try {
  const dir=path.join(root,'output','Company','Role');fs.mkdirSync(dir,{recursive:true});
  for(const name of ['Fixture-Resume.docx','Fixture-Cover-Letter.docx','resume.md','cover-letter.md'])fs.writeFileSync(path.join(dir,name),'Metadata validator fixture; document rendering is covered independently.');
  const context={workspaceRoot:root,profileId:'fictional'},role={id:'example-role',directory:'output/Company/Role',role_type:'FULL_TIME'},config={artifacts:{cover_letter:true}};
  const proof={schema_version:1,profile_id:'fictional',run_id:'example-run',role_id:role.id,reviewer:{kind:'human',id:'fictional-reviewer'},reviewed_at:new Date().toISOString(),notes:'Independent review metadata fixture with exact source and artifact hashes.',artifact_hashes:Object.fromEntries(['Fixture-Resume.docx','Fixture-Cover-Letter.docx'].map(file=>[file,fileHash(path.join(dir,file))])),source_hashes:Object.fromEntries(['resume.md','cover-letter.md'].map(file=>[file,fileHash(path.join(dir,file))])),page_counts:{'Fixture-Resume.docx':1,'Fixture-Cover-Letter.docx':4},checks:Object.fromEntries(['layout','readability','section_order','header','no_clipping','source_integrity'].map(key=>[key,true])),evidence_refs:['output/Company/Role/Fixture-Resume.docx']};
  const save=()=>fs.writeFileSync(path.join(dir,'docx-visual-review.json'),JSON.stringify(proof));save();
  assert.throws(()=>validateDocxReview(context,role,config,'example-run'),/cover letter.*one page/i);
  proof.page_counts['Fixture-Cover-Letter.docx']=1;save();assert.equal(validateDocxReview(context,role,config,'example-run').mode,'independent_docx_review');
  proof.page_counts['Fixture-Resume.docx']=3;save();assert.throws(()=>validateDocxReview(context,role,config,'example-run'),/page limit/i);
  role.role_type='CONTRACT';proof.page_counts['Fixture-Resume.docx']=2;save();assert.throws(()=>validateDocxReview(context,role,config,'example-run'),/page limit/i);
  proof.page_counts['Fixture-Resume.docx']=3;save();assert.equal(validateDocxReview(context,role,config,'example-run').mode,'independent_docx_review');
  console.log('DOCX review page-policy tests passed.');
}finally{assert.ok(root.startsWith(path.resolve(os.tmpdir())+path.sep));fs.rmSync(root,{recursive:true,force:true});}
