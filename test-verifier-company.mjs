import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import yaml from 'js-yaml';
import {loadCandidateConfig} from './lib/candidate-config.mjs';
import {verifyResumeDirectory} from './verify-resume.mjs';
import {verifyCoverLetterDirectory} from './verify-cover-letter.mjs';

const roots=[];
test.after(()=>roots.forEach(root=>fs.rmSync(root,{recursive:true,force:true})));

function fixture({folder='roles',role='example-role',company='Fictional Orchard',metadata={company:'Fictional Orchard'}}={}){
  const root=fs.mkdtempSync(path.join(os.tmpdir(),'career-verifier-company-'));roots.push(root);
  const dir=path.join(root,'output',folder,role);fs.mkdirSync(dir,{recursive:true});
  fs.mkdirSync(path.join(root,'config'));
  fs.writeFileSync(path.join(root,'config/profile.yml'),yaml.dump({candidate:{full_name:'Fictional Review',email:'fictional.review@example.test',location:'Remote'},target_roles:{primary:['Product Designer']},location:{country:'United States'}}));
  fs.writeFileSync(path.join(root,'config/documents.yml'),yaml.dump({schema_version:1,paths:{output_root:'output',staging_root:'output/staging',interview_root:'interview-prep'},artifacts:{pdf:false,docx:false,cover_letter:true},evidence:{enabled:false,title:'',source_path:'evidence/custom.md'},presentation:{header_location:'candidate'}}));
  const bullets=Array.from({length:7},(_,index)=>`- Improved **quality checkpoint ${index+1}** using documented reviews with traceable acceptance criteria.`).join('\n');
  const resume=`# Fictional Review\n\nfictional.review@example.test\n\n## Summary\nProduct designer with documented fictional experience improving staff workflows through research and clear delivery.\n\n## Professional Experience\n### Fictional Employer\n*Product Designer | 2020 - Present*\n${bullets}\n\n## Skills\nDesign: Prototyping | Research: Interviews\n`;
  fs.writeFileSync(path.join(root,'cv.md'),resume);fs.writeFileSync(path.join(dir,'resume.md'),resume);
  const paragraph='Documented design reviews connect staff needs to practical changes. Clear research notes preserve the reasoning behind each decision and give the delivery team a shared basis for discussion. Careful review of the existing workflow keeps proposed changes grounded in observed work, while direct feedback helps the team confirm that a change addresses the original problem.';
  const cover=`# FICTIONAL REVIEW\n\nNovember 21, 2026\nHiring Team\n\nDear Hiring Team,\n\n${paragraph}\n\n${paragraph}\n\n${company} provides a specific setting for this work. ${paragraph}\n\n${paragraph}\n\nfictional.review@example.test\n`;
  fs.writeFileSync(path.join(dir,'cover-letter.md'),cover);
  if(metadata!==undefined)fs.writeFileSync(path.join(dir,'evaluation.json'),typeof metadata==='string'?metadata:JSON.stringify(metadata));
  return {root,dir,config:loadCandidateConfig(root,{requireCv:true})};
}

test('default staged directory verifies cover-letter company against evaluation metadata',()=>{
  const {dir,config}=fixture();
  assert.equal(verifyCoverLetterDirectory(dir,config),0,'The standalone cover-letter verifier accepts the same complete letter');
  assert.equal(verifyResumeDirectory(dir,config),0,'The embedded company check must use the evaluated employer rather than the storage folder');
});

test('evaluation company wins over a conflicting company-shaped folder',()=>{
  const {dir,config}=fixture({folder:'Fictional Harbor',metadata:{company:'  Fictional Orchard  '}});
  assert.equal(verifyResumeDirectory(dir,config),0);
});

test('a letter for the folder company fails when evaluation names another employer',()=>{
  const {dir,config}=fixture({folder:'Fictional Harbor',company:'Fictional Harbor'});
  assert.equal(verifyResumeDirectory(dir,config),1,'The wrong-company letter must fail even when it matches the directory label');
});

test('absent evaluation metadata preserves legacy company folders and contract prefixes',()=>{
  for(const folder of ['Fictional Orchard','[C] Fictional Orchard']){
    const {dir,config}=fixture({folder});fs.unlinkSync(path.join(dir,'evaluation.json'));
    assert.equal(verifyResumeDirectory(dir,config),0);
  }
  const wrong=fixture({folder:'Fictional Orchard',company:'Fictional Harbor'});fs.unlinkSync(path.join(wrong.dir,'evaluation.json'));
  assert.equal(verifyResumeDirectory(wrong.dir,wrong.config),1,'Legacy fallback retains its company-specificity requirement');
});

test('invalid or unknown evaluation company metadata fails visibly without falling back',()=>{
  const invalid=[
    '{not json', 'null', [], {},
    {company:''}, {company:' \n\t '}, {company:42}, {company:null}, {company:{name:'Fictional Orchard'}},
    {company:'UNKNOWN'}, {company:' tbd '}, {company:'N/A'}, {company:'---'},
  ];
  for(const metadata of invalid){
    const {dir,config}=fixture({folder:'Fictional Orchard',metadata});
    assert.equal(verifyResumeDirectory(dir,config),1,`Invalid job metadata must not silently use a passing folder match: ${JSON.stringify(metadata)}`);
  }
});

test('standalone cover verifier preserves an exact official title in the canonical bold header',()=>{
  const title='Application Security Engineer - North Central region';
  const {dir,config}=fixture({metadata:{company:'Fictional Orchard',title}});
  const file=path.join(dir,'cover-letter.md');
  fs.writeFileSync(file,fs.readFileSync(file,'utf8').replace('# FICTIONAL REVIEW\n\n',`# FICTIONAL REVIEW\n\n**${title} | Remote**\n`));
  assert.equal(verifyCoverLetterDirectory(dir,config),0,'A structural official title must retain its published punctuation');
});

test('standalone cover verifier still rejects spaced-hyphen connectors in every body line',()=>{
  for(const bodyLine of ['Documented reviews - clear ownership kept the work traceable.','**Application Security Engineer - North Central region**']){
    const {dir,config}=fixture();const file=path.join(dir,'cover-letter.md');
    fs.writeFileSync(file,fs.readFileSync(file,'utf8').replace('Dear Hiring Team,\n\n',`Dear Hiring Team,\n\n${bodyLine}\n`));
    assert.equal(verifyCoverLetterDirectory(dir,config),1,'Body punctuation cannot gain a title or bold-text exemption');
  }
});

test('standalone structural-title handling retains legacy letters without evaluation metadata',()=>{
  const {dir,config}=fixture({folder:'Fictional Orchard',role:'Application Security Engineer - North Central region'});fs.unlinkSync(path.join(dir,'evaluation.json'));
  const file=path.join(dir,'cover-letter.md');
  fs.writeFileSync(file,fs.readFileSync(file,'utf8').replace('# FICTIONAL REVIEW\n\n','# FICTIONAL REVIEW\n\n**Application Security Engineer - North Central region | Remote**\n'));
  assert.equal(verifyCoverLetterDirectory(dir,config),0);
});

test('a missing salutation does not turn off the standalone prose punctuation check',()=>{
  const {dir,config}=fixture();const file=path.join(dir,'cover-letter.md');
  fs.writeFileSync(file,fs.readFileSync(file,'utf8').replace('Dear Hiring Team,','Documented reviews - clear ownership kept the work traceable.'));
  assert.equal(verifyCoverLetterDirectory(dir,config),2,'Both missing salutation and the authored connector remain failures');
});

test('two staged roles in the same process retain their own company and official title',()=>{
  const firstTitle='Design Researcher - East Region',secondTitle='Product Designer - West Region';
  const {root,dir:firstDir,config}=fixture({metadata:{company:'Fictional Orchard',title:firstTitle}});
  const firstFile=path.join(firstDir,'cover-letter.md');
  const firstLetter=fs.readFileSync(firstFile,'utf8').replace('# FICTIONAL REVIEW\n\n',`# FICTIONAL REVIEW\n\n**${firstTitle} | Remote**\n`);
  fs.writeFileSync(firstFile,firstLetter);
  const secondDir=path.join(root,'output','roles','another-role');fs.mkdirSync(secondDir);
  fs.copyFileSync(path.join(firstDir,'resume.md'),path.join(secondDir,'resume.md'));
  fs.writeFileSync(path.join(secondDir,'evaluation.json'),JSON.stringify({company:'Fictional Harbor',title:secondTitle}));
  const secondFile=path.join(secondDir,'cover-letter.md');
  fs.writeFileSync(secondFile,firstLetter.replaceAll('Fictional Orchard','Fictional Harbor').replace(firstTitle,secondTitle));
  for(const dir of [firstDir,secondDir]){
    assert.equal(verifyResumeDirectory(dir,config),0);
    assert.equal(verifyCoverLetterDirectory(dir,config),0);
  }
  fs.writeFileSync(secondFile,firstLetter);
  assert.equal(verifyResumeDirectory(secondDir,config),1,'The second role must not reuse the first company context');
  assert.equal(verifyResumeDirectory(firstDir,config),0,'The first role remains valid after verifying another role');
});

test('V2 rejects authored connector prose before the salutation',()=>{
  const {dir,config}=fixture();const file=path.join(dir,'cover-letter.md');
  fs.writeFileSync(file,fs.readFileSync(file,'utf8').replace('Dear Hiring Team,','Documented reviews - clear ownership kept the work traceable.\n\nDear Hiring Team,'));
  assert.equal(verifyCoverLetterDirectory(dir,config),1,'A structural-title exception must not waive pre-salutation authored prose');
});

test('V2 rejects authored connector prose on the salutation line',()=>{
  const {dir,config}=fixture();const file=path.join(dir,'cover-letter.md');
  fs.writeFileSync(file,fs.readFileSync(file,'utf8').replace('Dear Hiring Team,','Dear Hiring Team, documented reviews - clear ownership kept the work traceable.'));
  assert.equal(verifyCoverLetterDirectory(dir,config),1,'The salutation line cannot hide an authored connector');
});

test('V2 requires company metadata for routed storage even when body prose says roles',()=>{
  const {dir,config}=fixture();fs.unlinkSync(path.join(dir,'evaluation.json'));
  const file=path.join(dir,'cover-letter.md');
  fs.writeFileSync(file,fs.readFileSync(file,'utf8').replace('Fictional Orchard provides a specific setting for this work.','This work connects customer needs to product roles.'));
  assert.equal(verifyResumeDirectory(dir,config),1,'The routed storage namespace is not employer evidence');
});

test('V2 only exempts the exact target title in the genuine canonical header position',()=>{
  const title='Application Security Engineer - North Central region';
  for(const header of ['**Documented reviews - clear ownership kept the work traceable.**',`**${title} | Remote - clear delivery**`]){
    const {dir,config}=fixture({metadata:{company:'Fictional Orchard',title}});const file=path.join(dir,'cover-letter.md');
    fs.writeFileSync(file,fs.readFileSync(file,'utf8').replace('# FICTIONAL REVIEW\n\n',`# FICTIONAL REVIEW\n\n${header}\n`));
    assert.equal(verifyCoverLetterDirectory(dir,config),1,'Bold formatting or a title prefix cannot waive authored connector prose');
  }
  const misplaced=fixture({metadata:{company:'Fictional Orchard',title}});const file=path.join(misplaced.dir,'cover-letter.md');
  fs.writeFileSync(file,fs.readFileSync(file,'utf8').replace('Dear Hiring Team,',`**${title} | Remote**\n\nDear Hiring Team,`));
  assert.equal(verifyCoverLetterDirectory(misplaced.dir,misplaced.config),1,'The exemption belongs only to the canonical header slot');
});

test('V2 routed company requirement follows the configured output root',()=>{
  const {root,dir}=fixture();const movedOutput=path.join(root,'materials');fs.renameSync(path.join(root,'output'),movedOutput);
  const movedDir=path.join(movedOutput,'roles',path.basename(dir)),documentsFile=path.join(root,'config/documents.yml');
  const documents=yaml.load(fs.readFileSync(documentsFile,'utf8'));documents.paths.output_root='materials';documents.paths.staging_root='materials/staging';fs.writeFileSync(documentsFile,yaml.dump(documents));
  fs.unlinkSync(path.join(movedDir,'evaluation.json'));const file=path.join(movedDir,'cover-letter.md');
  fs.writeFileSync(file,fs.readFileSync(file,'utf8').replace('Fictional Orchard provides a specific setting for this work.','This work connects customer needs to product roles.'));
  assert.equal(verifyResumeDirectory(movedDir,loadCandidateConfig(root,{requireCv:true})),1);
});

test('V2 legacy company fallback is not a blacklist of directory words',()=>{
  const {dir,config}=fixture({folder:'Fictional Orchard',role:'roles'});fs.unlinkSync(path.join(dir,'evaluation.json'));
  assert.equal(verifyResumeDirectory(dir,config),0,'Only the documented output-root/roles/role layout is routed storage');
});

test('V2 both public verifiers reject an artifact directory outside the configured output',()=>{
  const {root,config}=fixture();const outside=path.join(root,'foreign-role');fs.mkdirSync(outside);
  assert.throws(()=>verifyResumeDirectory(outside,config),/must stay inside/);
  assert.throws(()=>verifyCoverLetterDirectory(outside,config),/must stay inside/);
});

test('V2 both public verifiers reject foreign evaluation metadata symlinks',{skip:process.platform==='win32'},()=>{
  const {root,dir,config}=fixture();const outside=path.join(root,'foreign-evaluation.json');
  fs.writeFileSync(outside,JSON.stringify({company:'FOREIGN-CANARY',title:'FOREIGN-CANARY - invalid source'}));
  const evaluation=path.join(dir,'evaluation.json');fs.unlinkSync(evaluation);fs.symlinkSync(outside,evaluation);
  assert.throws(()=>verifyResumeDirectory(dir,config),/symlink outside|must stay inside/);
  assert.throws(()=>verifyCoverLetterDirectory(dir,config),/symlink outside|must stay inside/);
});
