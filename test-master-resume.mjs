import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, readFileSync, writeFileSync, existsSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import yaml from 'js-yaml';
import { initializeMasterResume, importMasterResume, loadMasterResume, updateMasterResume, reviewMasterResume, answerIntakeQuestion, confirmMasterResume, renderMasterResume, getMasterResumeStatus, validateMasterResume } from './lib/master-resume.mjs';

const roots = [];
function workspace(id = 'fictional-alex') {
  const root = mkdtempSync(join(tmpdir(), 'career-master-')); roots.push(root);
  mkdirSync(join(root, 'config')); mkdirSync(join(root, 'data'));
  writeFileSync(join(root, 'workspace.json'), JSON.stringify({schema_version:1, profile_id:id}));
  writeFileSync(join(root, 'config/profile.yml'), yaml.dump({candidate:{full_name:`Fictional ${id}`, email:`${id}@example.test`}}));
  return root;
}
function fact(id, sourceId, extra = {}) {
  return {id, original_wording:'Built a scheduling service with staff and checked task completion.', source_refs:[{source_id:sourceId, locator:'all'}], confirmation:{state:'draft',revision:1}, disclosure:{state:'public'}, ...extra};
}
function prepared(id) {
  const root = workspace(id); initializeMasterResume(root);
  const file = join(root,'source.md'); writeFileSync(file,'# Career\nBuilt a scheduling service with staff and checked task completion.\n');
  const {source} = importMasterResume(root,file);
  const master = loadMasterResume(root);
  master.projects.push(fact('project-service',source.id,{name:'Scheduling service',context:'independent',purpose:'Route staff tasks',contribution:'Implemented task routing',methods:['JavaScript'],outcome:'Staff could verify task completion',dates:{start:{value:'2020',precision:'year',approximate:true,current:false},end:{value:null,precision:'unknown',current:true}}}));
  updateMasterResume(root,master,{reason:'Candidate supplied project details'});
  reviewMasterResume(root);
  return root;
}
function confirm(root) { return confirmMasterResume(root,{candidateConfirmed:true,statement:'I reviewed the complete private record, source extraction, chronology, questions and disclosure and confirm it is accurate.'}); }

test.after(() => roots.forEach(root => rmSync(root,{recursive:true,force:true})));

test('new workspace cannot use a root cv as a master fallback; legacy stays explicitly unreviewed', () => {
  const root = workspace(); writeFileSync(join(root,'cv.md'),'Existing unconfirmed material');
  assert.equal(getMasterResumeStatus(root).ready,false);
  const legacy = mkdtempSync(join(tmpdir(),'career-legacy-')); roots.push(legacy);
  writeFileSync(join(legacy,'cv.md'),'Legacy factual authority');
  assert.equal(getMasterResumeStatus(legacy).ready,true);
  assert.equal(getMasterResumeStatus(legacy).mode,'legacy');
  assert.equal(readFileSync(join(legacy,'cv.md'),'utf8'),'Legacy factual authority');
});

test('initialization asks for comprehensive master first and never overwrites private files', () => {
  const root = workspace(); initializeMasterResume(root);
  const ledger = JSON.parse(readFileSync(join(root,'data/intake.json')));
  assert.match(ledger.questions[0].prompt,/most complete master resume/);
  const before = readFileSync(join(root,'master-resume.yml'),'utf8');
  initializeMasterResume(root); assert.equal(readFileSync(join(root,'master-resume.yml'),'utf8'),before);
  assert.equal(getMasterResumeStatus(root).ready,false);
});

test('long text imports preserve originals, every late paragraph and locators without a length cap', () => {
  const root = workspace(); initializeMasterResume(root);
  const text = '# Full career\n' + Array.from({length:600},(_,i)=>`Paragraph ${i}: factual detail ${i}.`).join('\n\n') + '\nLate appendix: a community project and qualitative result.\n';
  const path = join(root,'long.md'); writeFileSync(path,text);
  const {source} = importMasterResume(root,path);
  assert.equal(readFileSync(join(root,source.original_path),'utf8'),text);
  assert.equal(readFileSync(join(root,source.extraction.text_path),'utf8'),text);
  assert.ok(source.extraction.locators.length>=600);
  const review = reviewMasterResume(root);
  assert.match(review.fullMarkdown,/Late appendix: a community project/);
  assert.equal(getMasterResumeStatus(root).ready,false);
});

test('thin input gets focused project questions and no page or metric minimum', () => {
  const root = workspace(); initializeMasterResume(root);
  const file=join(root,'thin.txt'); writeFileSync(file,'Built a staff tool.');
  const {source}=importMasterResume(root,file); const master=loadMasterResume(root);
  master.projects.push(fact('thin-project',source.id,{name:'Staff tool',context:'independent'})); updateMasterResume(root,master);
  const review=reviewMasterResume(root);
  assert.ok(review.questions.some(q=>q.record_id==='thin-project'&&/problem|purpose/.test(q.prompt)));
  assert.equal(review.questions.some(q=>/minimum.*(page|project|file)/i.test(q.prompt)),false);
});

test('explicit candidate confirmation gates ready and candidate-only records stay out of writer view', () => {
  const root=prepared(); const master=loadMasterResume(root);
  master.evidence.push(fact('secret-evidence',master.sources[0].id,{title:'PRIVATE-CUSTOMER-SECRET',detail:'PRIVATE-CUSTOMER-SECRET',disclosure:{state:'candidate_only'}}));
  master.evidence.push(fact('sanitized-evidence',master.sources[0].id,{title:'SECRET-TITLE',detail:'SECRET-DETAIL',disclosure:{state:'approved_sanitized',approved_wording:'Reviewed a confidential service and validated improvements.'}}));
  updateMasterResume(root,master); reviewMasterResume(root);
  assert.throws(()=>confirmMasterResume(root),/explicit.*candidate|candidate.*confirmation/i);
  confirm(root); assert.equal(getMasterResumeStatus(root).ready,true);
  const cv=readFileSync(join(root,'cv.md'),'utf8');
  assert.match(cv,/Scheduling service/); assert.doesNotMatch(cv,/PRIVATE-CUSTOMER-SECRET|SECRET-TITLE|SECRET-DETAIL/);
  assert.match(cv,/Reviewed a confidential service/);
  assert.match(readFileSync(join(root,'data/master-resume.full.md'),'utf8'),/PRIVATE-CUSTOMER-SECRET/);
});

test('changed master, changed source, manual cv edits and stale ledger acceptance all fail closed', () => {
  const root=prepared(); confirm(root); const accepted=JSON.parse(readFileSync(join(root,'data/intake.json')));
  writeFileSync(join(root,'cv.md'),readFileSync(join(root,'cv.md'),'utf8')+'\nManual unsupported claim\n');
  assert.equal(getMasterResumeStatus(root).ready,false);
  assert.throws(()=>renderMasterResume(root),/diverg|reconcil/i);
  renderMasterResume(root,{reconcile:true}); assert.equal(getMasterResumeStatus(root).ready,false);
  reviewMasterResume(root); confirm(root); const master=loadMasterResume(root);
  master.projects[0].outcome='Corrected result'; updateMasterResume(root,master,{reason:'Candidate correction'});
  assert.equal(getMasterResumeStatus(root).ready,false);
  writeFileSync(join(root,'data/intake.json'),JSON.stringify(accepted));
  assert.equal(getMasterResumeStatus(root).ready,false);
  reviewMasterResume(root); confirmMasterResume(root,{candidateConfirmed:true,statement:'Candidate reviewed the corrected inventory.',reconcile:true});
  writeFileSync(join(root,loadMasterResume(root).sources[0].original_path),'Changed private original');
  assert.equal(getMasterResumeStatus(root).ready,false);
});

test('new unresolved factual states or ledger conflicts override old acceptance', () => {
  const root=prepared(); confirm(root);
  const file=join(root,'master-resume.yml'); const master=loadMasterResume(root);
  master.projects[0].confirmation.state='needs_clarification'; writeFileSync(file,yaml.dump(master));
  assert.equal(getMasterResumeStatus(root).ready,false);
  master.projects[0].confirmation.state='confirmed'; writeFileSync(file,yaml.dump(master)); reviewMasterResume(root); confirm(root);
  const path=join(root,'data/intake.json'); const ledger=JSON.parse(readFileSync(path));
  ledger.conflicts.push({id:'conflict-title',status:'unresolved',field:'employment.title',values:['Title A','Title B']});writeFileSync(path,JSON.stringify(ledger));
  assert.equal(getMasterResumeStatus(root).ready,false);
  assert.throws(()=>confirm(root),/conflict/i);
});

test('dates retain years and unknowns; gaps and overlaps prompt without inventing months', () => {
  const root=prepared(); const master=loadMasterResume(root); const source=master.sources[0].id;
  master.projects[0].dates={start:{value:null,precision:'unknown',current:false},end:{value:null,precision:'unknown',current:false}};
  master.employment.push(fact('role-one',source,{employer:{name:'Fictional Employer A'},title:'Held title A',employment_type:'contract',dates:{start:{value:'2017',precision:'year',approximate:true,current:false},end:{value:'2019',precision:'year',current:false}},engagements:[fact('engagement-client-a',source,{client:'Fictional Client A',relationship:'vendor',disclosure:{state:'candidate_only'}})]}));
  master.employment.push(fact('role-two',source,{employer:{name:'Fictional Employer B'},title:'Held title B',employment_type:'part_time',dates:{start:{value:'2018',precision:'year',current:false},end:{value:'2019',precision:'year',current:false}}}));
  master.employment.push(fact('role-three',source,{employer:{name:'Fictional Employer C'},title:'Held title C',dates:{start:{value:'2022-02',precision:'month',current:false},end:{value:null,precision:'unknown',current:true}}}));
  updateMasterResume(root,master); const review=reviewMasterResume(root);
  assert.ok(review.questions.some(q=>q.kind==='overlap'));
  assert.ok(review.questions.some(q=>q.kind==='timeline_gap'));
  const question=review.questions.find(q=>q.kind==='timeline_gap');
  answerIntakeQuestion(root,question.id,{status:'declined',text:'Prefer not to explain this interval.'});
  reviewMasterResume(root); confirm(root);
  const cv=readFileSync(join(root,'cv.md'),'utf8');
  assert.match(cv,/approximately 2017/); assert.doesNotMatch(cv,/2017-01/);
  assert.doesNotMatch(cv,/Fictional Client A/);
});

test('unsupported metric cannot be published until its basis is resolved or number excluded', () => {
  const root=prepared(); const master=loadMasterResume(root); const source=master.sources[0].id;
  master.metrics=[fact('metric-speed',source,{definition:'Processing improvement',value:40,unit:'percent'})];
  master.achievements.push(fact('achievement-speed',source,{action:'Improved processing',method:'Changed batching',outcome:'Faster completion',metric_ids:['metric-speed']}));
  updateMasterResume(root,master); reviewMasterResume(root);
  assert.throws(()=>confirm(root),/metric|period|baseline|attribution/i);
  const correction=loadMasterResume(root); correction.metrics[0].confirmation.state='excluded'; updateMasterResume(root,correction); reviewMasterResume(root); confirm(root);
  assert.equal(getMasterResumeStatus(root).ready,true);
  assert.doesNotMatch(readFileSync(join(root,'cv.md'),'utf8'),/40/);
});

test('schema rejects duplicate IDs, invalid dates and broken source references', () => {
  const root=prepared(); const master=loadMasterResume(root);
  master.projects.push({...master.projects[0]}); master.projects[0].dates.start={value:'2020-15',precision:'month'};
  master.projects[0].source_refs=[{source_id:'missing-source',locator:'all'}];
  const result=validateMasterResume(master); assert.equal(result.valid,false);
  assert.match(result.errors.join(' '),/duplicate|Duplicate/); assert.match(result.errors.join(' '),/date|Date/); assert.match(result.errors.join(' '),/source/);
});

test('unknown document formats remain visibly extraction-needed and cannot be confirmed', () => {
  const root=workspace(); initializeMasterResume(root); const file=join(root,'scan.pdf'); writeFileSync(file,Buffer.from('not a readable PDF'));
  const result=importMasterResume(root,file);
  assert.equal(result.source.extraction.state,'extraction_needed');
  assert.equal(getMasterResumeStatus(root).ready,false);
  assert.match(reviewMasterResume(root).errors.join(' '),/extract|unreadable/i);
});

test('two workspaces retain independent sources, answers and accepted hashes', () => {
  const a=prepared('fictional-alex');const b=prepared('fictional-blair');confirm(a);confirm(b);
  const master=loadMasterResume(a);master.projects[0].outcome='Only candidate A correction';updateMasterResume(a,master);
  assert.equal(getMasterResumeStatus(a).ready,false); assert.equal(getMasterResumeStatus(b).ready,true);
  assert.doesNotMatch(readFileSync(join(b,'cv.md'),'utf8'),/Only candidate A correction|fictional-alex/);
  const ledger=JSON.parse(readFileSync(join(b,'data/intake.json')));assert.equal(ledger.profile_id,'fictional-blair');
});

test('editing intake answers after acceptance requires renewed confirmation', () => {
  const root=prepared();confirm(root);
  const path=join(root,'data/intake.json');const ledger=JSON.parse(readFileSync(path));
  ledger.answers.push({id:'answer-late',question_id:'late-correction',status:'answered',text:'New facts that have not been accepted'});
  writeFileSync(path,JSON.stringify(ledger));
  assert.equal(getMasterResumeStatus(root).ready,false);
});

test('a verbal answer cannot silently resolve a missing required factual field', () => {
  const root=prepared();const master=loadMasterResume(root);delete master.projects[0].context;updateMasterResume(root,master);const review=reviewMasterResume(root);
  const question=review.questions.find(q=>q.field==='context');answerIntakeQuestion(root,question.id,{status:'answered',text:'It was independent work.'});reviewMasterResume(root);
  assert.throws(()=>confirm(root),/context|independent|client/i);
});

test('legacy draft imports preserve current authority until reviewed adoption', () => {
  const root=workspace();rmSync(join(root,'workspace.json'));writeFileSync(join(root,'cv.md'),'The existing legacy source stays authoritative.');
  initializeMasterResume(root);const file=join(root,'proposed.md');writeFileSync(file,'Proposed source that is not accepted.');importMasterResume(root,file);
  const status=getMasterResumeStatus(root);assert.equal(status.ready,true);assert.equal(status.mode,'legacy');assert.equal(status.reviewed,false);
  assert.equal(readFileSync(join(root,'cv.md'),'utf8'),'The existing legacy source stays authoritative.');
});

test('generated application output cannot become new factual evidence', () => {
  const root=prepared();mkdirSync(join(root,'output'));const file=join(root,'output','tailored.md');writeFileSync(file,'Unsupported generated claim');
  assert.throws(()=>importMasterResume(root,file),/generated|output|evidence/i);
});

const masterAPI = await import('./lib/master-resume.mjs');
test('verified extraction recovery preserves original bytes and requires candidate review', () => {
  assert.equal(typeof masterAPI.attachMasterResumeExtraction,'function');
  const root=workspace();initializeMasterResume(root);const file=join(root,'image.pdf');writeFileSync(file,'Unreadable original image source');const {source}=importMasterResume(root,file);
  const extraction=join(root,'verified.txt');writeFileSync(extraction,'Verified every page including late appendix.');
  assert.throws(()=>masterAPI.attachMasterResumeExtraction(root,source.id,extraction),/candidate.*verif|explicit/i);
  masterAPI.attachMasterResumeExtraction(root,source.id,extraction,{candidateVerified:true,note:'Candidate checked every original page and table.'});
  const current=loadMasterResume(root).sources[0];assert.equal(current.sha256,source.sha256);assert.equal(readFileSync(join(root,current.original_path),'utf8'),'Unreadable original image source');
  assert.equal(current.extraction.state,'extracted');assert.equal(getMasterResumeStatus(root).ready,false);
  assert.match(reviewMasterResume(root).fullMarkdown,/Verified every page including late appendix/);
});

test('conflict corrections retain both values and candidate answer history', () => {
  assert.equal(typeof masterAPI.recordIntakeConflict,'function');assert.equal(typeof masterAPI.resolveIntakeConflict,'function');
  const root=prepared();confirm(root);
  masterAPI.recordIntakeConflict(root,{id:'title-conflict',record_id:'project-service',field:'name',values:['Old title','Corrected title'],reason:'Conflicting source titles'});
  assert.equal(getMasterResumeStatus(root).ready,false);assert.throws(()=>masterAPI.resolveIntakeConflict(root,'title-conflict',{text:'Corrected title'}),/candidate/i);
  masterAPI.resolveIntakeConflict(root,'title-conflict',{candidateConfirmed:true,text:'The approved title is Scheduling service.'});
  const ledger=JSON.parse(readFileSync(join(root,'data/intake.json')));assert.deepEqual(ledger.conflicts[0].values,['Old title','Corrected title']);assert.equal(ledger.conflicts[0].status,'resolved');
  reviewMasterResume(root);confirm(root);assert.equal(getMasterResumeStatus(root).ready,true);
});

test('review does not erase an unresolved ad hoc intake blocker', () => {
  const root=prepared();confirm(root);const path=join(root,'data/intake.json');const ledger=JSON.parse(readFileSync(path));
  ledger.questions.push({id:'unresolved-title-review',kind:'conflict',status:'asked',blocking:true,prompt:'Which source title is correct?'});writeFileSync(path,JSON.stringify(ledger));
  reviewMasterResume(root);reviewMasterResume(root);
  assert.equal(getMasterResumeStatus(root).ready,false);assert.throws(()=>confirm(root),/title|blocker/i);
});

test('generated factual employer names are consumed accurately by existing candidate verifier inputs', async () => {
  const {deriveExpectedEmployerNames}=await import('./lib/candidate-config.mjs');
  const {unexpectedEmployers}=await import('./verify-resume.mjs');
  const root=prepared();const master=loadMasterResume(root);master.employment.push(fact('held-employment',master.sources[0].id,{employer:{name:'Fictional Verified Employer'},title:'Analyst',dates:{start:{value:'2021',precision:'year',current:false},end:{value:'2024',precision:'year',current:false}},responsibilities:['Analyzed service workflow'],methods:['SQL'],outcome:'Resolved reporting inconsistencies'}));updateMasterResume(root,master);reviewMasterResume(root);confirm(root);
  const names=deriveExpectedEmployerNames(readFileSync(join(root,'cv.md'),'utf8'));
  assert.deepEqual(names,['Fictional Verified Employer']);
  assert.deepEqual(unexpectedEmployers(['## Professional Experience','### Fictional Verified Employer | Analyst'],names),[]);
  assert.deepEqual(unexpectedEmployers(['## Professional Experience','### Invented Employer | Analyst'],names),['Invented Employer']);
});

test('master CLI requires explicit profile and resolves only the selected workspace', async () => {
  const {runMasterResumeCLI}=await import('./master-resume.mjs');
  const engine=mkdtempSync(join(tmpdir(),'career-master-cli-'));roots.push(engine);mkdirSync(join(engine,'profiles'),{recursive:true});
  const {renameSync}=await import('node:fs');const initial=workspace('cli-fixture');const selected=join(engine,'profiles','cli-fixture');renameSync(initial,selected);
  assert.throws(()=>runMasterResumeCLI(['init'],{engineRoot:engine,env:{}}),/profile/i);
  const result=runMasterResumeCLI(['init','--profile','cli-fixture'],{engineRoot:engine,env:{}});
  assert.equal(result.profile_id,'cli-fixture');assert.ok(existsSync(join(selected,'master-resume.yml')));assert.equal(existsSync(join(engine,'master-resume.yml')),false);
  assert.throws(()=>runMasterResumeCLI(['confirm','--profile','cli-fixture','--statement','candidate text'],{engineRoot:engine,env:{}}),/candidate.*confirm|explicit/i);
});

test('DOCX extraction retains late pages, table cells and hyperlinks or reports unavailable tooling', async () => {
  const {Document,Packer,Paragraph,Table,TableRow,TableCell,ExternalHyperlink,TextRun}=await import('docx');
  const {spawnSync}=await import('node:child_process');
  const pythonAvailable=['python3','python','py'].some(command=>spawnSync(command,['-X','utf8','-c','print("available")'],{encoding:'utf8',windowsHide:true,timeout:10000}).status===0);
  const root=workspace();initializeMasterResume(root);const path=join(root,'complete.docx');
  const doc=new Document({sections:[{children:[new Paragraph('Opening employment material'),new Paragraph({text:'Late-page appendix project detail',pageBreakBefore:true}),new Table({rows:[new TableRow({children:[new TableCell({children:[new Paragraph('Table method detail')]}),new TableCell({children:[new Paragraph('Table outcome detail')]})]})]}),new Paragraph({children:[new ExternalHyperlink({children:[new TextRun('Portfolio reference')],link:'https://example.test/fictional-work'})]})]}]});
  writeFileSync(path,await Packer.toBuffer(doc));const {source}=importMasterResume(root,path);
  assert.equal(source.extraction.state,pythonAvailable?'extracted':'extraction_needed');
  if(pythonAvailable) {assert.ok(source.extraction.locators.some(locator=>locator.section==='word/document.xml'));const text=readFileSync(join(root,source.extraction.text_path),'utf8');for(const detail of ['Late-page appendix project detail','Table method detail','Table outcome detail','https://example.test/fictional-work'])assert.ok(text.includes(detail),detail);}
  else assert.match(getMasterResumeStatus(root).errors.join(' '),/extract/i);
});

function fictionalPDF(pageTexts) {
  const objects=['<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>'];const pageIds=[];
  for(const text of pageTexts) {
    const content=`BT /F1 12 Tf 72 720 Td (${text}) Tj ET`;const stream=objects.push(`<< /Length ${Buffer.byteLength(content)} >>\nstream\n${content}\nendstream`);
    const page=objects.push(`<< /Type /Page /Parent PAGESREF /MediaBox [0 0 612 792] /Resources << /Font << /F1 1 0 R >> >> /Contents ${stream} 0 R >>`);pageIds.push(page);
  }
  const pages=objects.push(`<< /Type /Pages /Count ${pageIds.length} /Kids [${pageIds.map(id=>`${id} 0 R`).join(' ')}] >>`);const catalog=objects.push(`<< /Type /Catalog /Pages ${pages} 0 R >>`);
  let data='%PDF-1.4\n';const offsets=[0];objects.forEach((body,i)=>{offsets.push(Buffer.byteLength(data));data+=`${i+1} 0 obj\n${body.replaceAll('PAGESREF',`${pages} 0 R`)}\nendobj\n`;});
  const xref=Buffer.byteLength(data);data+=`xref\n0 ${objects.length+1}\n0000000000 65535 f \n${offsets.slice(1).map(offset=>`${String(offset).padStart(10,'0')} 00000 n \n`).join('')}trailer\n<< /Size ${objects.length+1} /Root ${catalog} 0 R >>\nstartxref\n${xref}\n%%EOF\n`;return Buffer.from(data);
}

test('PDF extraction preserves late-page detail and flags image-only portions rather than claiming complete', async () => {
  const {spawnSync}=await import('node:child_process');const available=spawnSync('pdftotext',['-v'],{encoding:'utf8',windowsHide:true,timeout:10000}).status===0;
  const root=workspace();initializeMasterResume(root);const file=join(root,'long.pdf');writeFileSync(file,fictionalPDF(['Opening role details','Late appendix result']));const {source}=importMasterResume(root,file);
  if(available) {assert.equal(source.extraction.state,'extracted');assert.match(readFileSync(join(root,source.extraction.text_path),'utf8'),/Late appendix result/);assert.ok(source.extraction.locators.some(locator=>locator.page===2));}
  else assert.equal(source.extraction.state,'extraction_needed');
  const mixed=join(root,'mixed.pdf');writeFileSync(mixed,fictionalPDF(['Opening role','','Late detail']));const result=importMasterResume(root,mixed);
  assert.equal(result.source.extraction.state,'extraction_needed');assert.match(getMasterResumeStatus(root).errors.join(' '),/extract|unreadable/i);
});

test('PDF text classification detects unreadable middle pages even when extraction returns text', () => {
  assert.equal(typeof masterAPI.inspectPDFExtraction,'function');
  const complete=masterAPI.inspectPDFExtraction('First page\fLate appendix\f');assert.equal(complete.state,'extracted');
  const mixed=masterAPI.inspectPDFExtraction('First page\f\fLate appendix\f');assert.equal(mixed.state,'extraction_needed');assert.deepEqual(mixed.unreadable_pages,[2]);assert.match(mixed.text,/Late appendix/);
});

test('candidate confirmation cannot accept a source marked needs clarification', () => {
  const root=prepared();const master=loadMasterResume(root);master.sources[0].confirmation.state='needs_clarification';writeFileSync(join(root,'master-resume.yml'),yaml.dump(master));reviewMasterResume(root);
  assert.throws(()=>confirm(root),/source.*clarif/i);
});

test('answers edited after review require a new review before confirmation', () => {
  const root=prepared();const path=join(root,'data/intake.json');const ledger=JSON.parse(readFileSync(path));
  ledger.answers.push({id:'answer-before-confirm',question_id:'new-info',status:'answered',text:'An unreviewed correction'});writeFileSync(path,JSON.stringify(ledger));
  assert.throws(()=>confirm(root),/review/i);
});

test('candidate can build factual master from self-attested answers without a document-file minimum', () => {
  const root=workspace();initializeMasterResume(root);const answer=answerIntakeQuestion(root,'master-source-request',{status:'answered',text:'I have no master document. I built a volunteer schedule tool and checked its operation with the team.'});
  const master=loadMasterResume(root);const record=fact('self-attested-project','unused',{name:'Volunteer schedule tool',context:'volunteer',purpose:'Schedule team work',contribution:'Built the tool',methods:['JavaScript'],outcome:'Team could review schedules'});record.source_refs=[{answer_id:answer.id}];master.projects.push(record);updateMasterResume(root,master);reviewMasterResume(root);confirm(root);
  assert.equal(getMasterResumeStatus(root).ready,true);assert.equal(loadMasterResume(root).sources.length,0);
});

test('numeric metric ranges need measurement support before publication', () => {
  const root=prepared();const master=loadMasterResume(root);master.metrics.push(fact('range-metric',master.sources[0].id,{definition:'Turnaround time',range:{minimum:2,maximum:4},unit:'days'}));updateMasterResume(root,master);reviewMasterResume(root);
  assert.throws(()=>confirm(root),/metric.*(period|baseline|attribution)/i);
});

test('explicitly excluding an irrelevant unreadable source permits supported facts without deleting originals', () => {
  assert.equal(typeof masterAPI.excludeMasterResumeSource,'function');
  const root=prepared();const file=join(root,'unrelated.pdf');writeFileSync(file,'Unreadable optional unrelated source');const {source}=importMasterResume(root,file);
  assert.equal(getMasterResumeStatus(root).ready,false);assert.throws(()=>masterAPI.excludeMasterResumeSource(root,source.id,{reason:'Not relevant'}),/candidate/i);
  masterAPI.excludeMasterResumeSource(root,source.id,{candidateConfirmed:true,reason:'Candidate excludes this unrelated source from the included inventory.'});reviewMasterResume(root);confirm(root);
  assert.equal(getMasterResumeStatus(root).ready,true);assert.equal(readFileSync(join(root,source.original_path),'utf8'),'Unreadable optional unrelated source');
  const master=loadMasterResume(root);master.projects[0].source_refs=[{source_id:source.id,locator:'all'}];updateMasterResume(root,master);reviewMasterResume(root);assert.throws(()=>confirm(root),/excluded.*source|source.*excluded/i);
});

test('malformed section and reference shapes return validation errors instead of crashing', () => {
  for(const bad of [{sources:{}},{projects:'not-a-list'},{projects:[{id:'bad-record',source_refs:{source_id:'missing'}}]}]) {
    const root=workspace();initializeMasterResume(root);const master={...loadMasterResume(root),...bad};
    assert.doesNotThrow(()=>validateMasterResume(master));assert.equal(validateMasterResume(master).valid,false);
  }
});

test('intake mutations respect the shared workspace writer lock and external intake locks block generation', async () => {
  const {acquireWorkspaceLock}=await import('./lib/workspace-state.mjs');const root=prepared();confirm(root);
  const lock=acquireWorkspaceLock({workspaceRoot:root,profileId:'fictional-alex'});
  try {assert.throws(()=>updateMasterResume(root,loadMasterResume(root)),/busy/i);} finally {lock.release();}
  const path=join(root,'data/master-resume.lock');writeFileSync(path,JSON.stringify({pid:123456789}));
  try {assert.equal(getMasterResumeStatus(root).ready,false);assert.throws(()=>reviewMasterResume(root),/busy/i);} finally {rmSync(path);}
  assert.equal(getMasterResumeStatus(root).ready,true);
});

test('raw parent wording cannot leak nested candidate-only client detail', () => {
  const root=prepared();const master=loadMasterResume(root);const source=master.sources[0].id;
  master.employment.push(fact('private-client-parent',source,{original_wording:'Worked for Fictional Employer on SECRET-CLIENT-IDENTITY.',employer:{name:'Fictional Employer'},title:'Consultant',dates:{start:{value:'2021',precision:'year',current:false},end:{value:'2022',precision:'year',current:false}},engagements:[fact('private-client-engagement',source,{client:'SECRET-CLIENT-IDENTITY',disclosure:{state:'candidate_only'}})]}));
  updateMasterResume(root,master);reviewMasterResume(root);confirm(root);assert.doesNotMatch(readFileSync(join(root,'cv.md'),'utf8'),/SECRET-CLIENT-IDENTITY/);assert.match(readFileSync(join(root,'data/master-resume.full.md'),'utf8'),/SECRET-CLIENT-IDENTITY/);
});

test('excluding a metric also withholds its raw quote and blocks still-quantified normalized wording', () => {
  const root=prepared();const master=loadMasterResume(root);const source=master.sources[0].id;
  master.metrics.push(fact('excluded-number',source,{definition:'Processing improvement',value:40,unit:'percent',confirmation:{state:'excluded',revision:1}}));
  master.achievements.push(fact('number-claim',source,{original_wording:'Reduced processing time by 40%.',action:'Changed processing',method:'Batching',outcome:'Reduced processing time by 40%.',metric_ids:['excluded-number']}));
  updateMasterResume(root,master);reviewMasterResume(root);assert.throws(()=>confirm(root),/excluded.*metric|metric.*excluded/i);
  const correction=loadMasterResume(root);correction.achievements[0].outcome='Reduced processing time';updateMasterResume(root,correction);reviewMasterResume(root);confirm(root);assert.doesNotMatch(readFileSync(join(root,'cv.md'),'utf8'),/40%/);assert.match(readFileSync(join(root,'data/master-resume.full.md'),'utf8'),/40%/);
});

test('education status and public employer-client relationships get focused missing-detail questions', () => {
  const root=prepared();const master=loadMasterResume(root);const source=master.sources[0].id;
  master.education.push(fact('education-record',source,{institution:'Fictional Institute',degree:'Program'}));
  master.employment.push(fact('engagement-parent',source,{employer:{name:'Fictional Employer'},title:'Consultant',dates:{start:{value:null,precision:'unknown',current:false},end:{value:null,precision:'unknown',current:false}},engagements:[fact('public-engagement',source,{client:'Fictional Client'})]}));
  updateMasterResume(root,master);const review=reviewMasterResume(root);
  assert.ok(review.questions.some(question=>question.record_id==='education-record'&&question.field==='status'));
  assert.ok(review.questions.some(question=>question.record_id==='public-engagement'&&question.field==='relationship'));
  assert.throws(()=>confirm(root),/status|relationship|employ/i);
});

test('source locator IDs are local to each source while substantive IDs remain unique', () => {
  const root=prepared();const file=join(root,'second-source.txt');writeFileSync(file,'A separate candidate-supplied project detail.');
  const second=importMasterResume(root,file).source;const master=loadMasterResume(root);const first=master.sources[0];
  assert.equal(first.extraction.locators[0].id,'paragraph-1');assert.equal(second.extraction.locators[0].id,'paragraph-1');
  master.projects[0].source_refs=[{source_id:first.id,locator:'paragraph-1'}];
  master.projects.push(fact('second-project',second.id,{name:'Second project',context:'independent',purpose:'Candidate-supplied purpose',contribution:'Candidate-supplied contribution',methods:['Candidate-supplied method'],outcome:'Candidate-supplied qualitative result',source_refs:[{source_id:second.id,locator:'paragraph-1'}]}));
  assert.equal(validateMasterResume(master).valid,true);updateMasterResume(root,master);reviewMasterResume(root);confirm(root);assert.equal(getMasterResumeStatus(root).ready,true);
  const duplicateLocator=loadMasterResume(root);duplicateLocator.sources[0].extraction.locators.push({...duplicateLocator.sources[0].extraction.locators[0]});assert.equal(validateMasterResume(duplicateLocator).valid,false);
  const duplicateFact=loadMasterResume(root);duplicateFact.projects[1].id=duplicateFact.projects[0].id;assert.equal(validateMasterResume(duplicateFact).valid,false);
  const duplicateSource=loadMasterResume(root);duplicateSource.sources[1].id=duplicateSource.sources[0].id;assert.equal(validateMasterResume(duplicateSource).valid,false);
  masterAPI.excludeMasterResumeSource(root,second.id,{candidateConfirmed:true,reason:'Excluded during follow-up review.'});
  assert.doesNotMatch(getMasterResumeStatus(root).errors.join(' '),/Duplicate stable id paragraph-1/);
});

test('public nested factual records cannot publish with only excluded source provenance', () => {
  const root=prepared();const file=join(root,'excluded-unreadable.pdf');writeFileSync(file,'Unreadable unrelated source.');const excluded=importMasterResume(root,file).source;
  masterAPI.excludeMasterResumeSource(root,excluded.id,{candidateConfirmed:true,reason:'Excluded unreadable source.'});
  const master=loadMasterResume(root);master.projects[0].methods=[fact('nested-excluded-method',excluded.id,{name:'UNSUPPORTED-NESTED-METHOD'})];updateMasterResume(root,master);reviewMasterResume(root);
  assert.throws(()=>confirm(root),/nested-excluded-method.*excluded|excluded.*nested-excluded-method/i);
  const corrected=loadMasterResume(root);corrected.projects[0].methods[0].disclosure={state:'candidate_only'};updateMasterResume(root,corrected);reviewMasterResume(root);confirm(root);
  assert.equal(getMasterResumeStatus(root).ready,true);assert.doesNotMatch(readFileSync(join(root,'cv.md'),'utf8'),/UNSUPPORTED-NESTED-METHOD/);
});

test('employer metadata cannot substitute for an actual or approved employer name', () => {
  const root=prepared();const master=loadMasterResume(root);master.employment.push(fact('unnamed-employer-role',master.sources[0].id,{employer:{industry:'Software'},title:'Analyst',dates:{start:{value:'2021',precision:'year',current:false},end:{value:'2022',precision:'year',current:false}}}));
  updateMasterResume(root,master);const review=reviewMasterResume(root);
  assert.ok(review.questions.some(question=>question.record_id==='unnamed-employer-role'&&question.field==='employer.name'&&question.blocking));assert.throws(()=>confirm(root),/employ.*name|name.*employ|legally employed/i);
  const corrected=loadMasterResume(root);corrected.employment[0].employer.approved_display_name='Approved Fictional Employer';updateMasterResume(root,corrected);reviewMasterResume(root);confirm(root);
  assert.equal(getMasterResumeStatus(root).ready,true);assert.match(readFileSync(join(root,'cv.md'),'utf8'),/Employer: Approved Fictional Employer/);assert.doesNotMatch(readFileSync(join(root,'cv.md'),'utf8'),/Employer: industry/);
});

test('empty and whitespace text sources require nonempty verified extraction before confirmation', () => {
  for(const text of ['', ' \n\t\r\n']) {
    const root=workspace();initializeMasterResume(root);const path=join(root,'empty.txt');writeFileSync(path,text);const source=importMasterResume(root,path).source;
    assert.equal(source.extraction.state,'extraction_needed');assert.equal(source.extraction.locators.length,0);assert.equal(readFileSync(join(root,source.original_path),'utf8'),text);
    const master=loadMasterResume(root);master.projects.push(fact('empty-source-project',source.id,{name:'Candidate project',context:'independent',purpose:'Candidate purpose',contribution:'Candidate contribution',methods:['Candidate method'],outcome:'Candidate result'}));updateMasterResume(root,master);reviewMasterResume(root);assert.throws(()=>confirm(root),/extract|empty/i);
    const blank=join(root,'blank-verified.txt');writeFileSync(blank,' \n');assert.throws(()=>masterAPI.attachMasterResumeExtraction(root,source.id,blank,{candidateVerified:true,note:'Candidate requested extraction recovery.'}),/nonempty|readable/i);
    const recovery=join(root,'nonempty-verified.txt');writeFileSync(recovery,'Candidate verified the complete project description and qualitative result.');masterAPI.attachMasterResumeExtraction(root,source.id,recovery,{candidateVerified:true,note:'Candidate verified this complete supplied text.'});reviewMasterResume(root);confirm(root);assert.equal(getMasterResumeStatus(root).ready,true);
  }
});

test('timeline questions cover education and independent project periods without demanding break explanations', () => {
  const root=prepared();const master=loadMasterResume(root);const source=master.sources[0].id;
  master.education.push(fact('early-education',source,{institution:'Fictional Institute',degree:'Program',status:'completed',dates:{start:{value:'2010',precision:'year',current:false},end:{value:'2014',precision:'year',current:false}}}));
  master.employment.push(fact('later-employment',source,{employer:{name:'Fictional Employer'},title:'Analyst',dates:{start:{value:'2020',precision:'year',current:false},end:{value:'2022',precision:'year',current:false}}}));updateMasterResume(root,master);let review=reviewMasterResume(root);
  const gap=review.questions.find(question=>question.kind==='timeline_gap'&&question.status==='asked'&&question.id.includes('early-education'));
  assert.ok(gap);assert.equal(gap.blocking,false);answerIntakeQuestion(root,gap.id,{status:'declined',text:'Candidate declines a personal explanation.'});reviewMasterResume(root);confirm(root);assert.equal(getMasterResumeStatus(root).ready,true);
  const corrected=loadMasterResume(root);corrected.projects.push(fact('independent-bridge',source,{name:'Independent work',context:'independent',purpose:'Candidate-approved work',contribution:'Candidate-approved contribution',methods:['Candidate method'],outcome:'Candidate result',dates:{start:{value:'2014',precision:'year',approximate:true,current:false},end:{value:'2020',precision:'year',approximate:true,current:false}},disclosure:{state:'candidate_only'}}));updateMasterResume(root,corrected);review=reviewMasterResume(root);
  assert.equal(review.questions.some(question=>question.kind==='timeline_gap'&&question.status==='asked'),false);
  reviewMasterResume(root);confirm(root);assert.equal(getMasterResumeStatus(root).ready,true);assert.doesNotMatch(readFileSync(join(root,'cv.md'),'utf8'),/Independent work/);
});

test('supported nested facts map their own source and remain publishable across multiple imports', () => {
  const root=prepared();const path=join(root,'method-source.txt');writeFileSync(path,'Supported nested method detail.');const source=importMasterResume(root,path).source;
  const master=loadMasterResume(root);master.projects[0].methods=[fact('supported-nested-method',source.id,{name:'SUPPORTED-NESTED-METHOD'})];updateMasterResume(root,master);const review=reviewMasterResume(root);
  assert.equal(review.errors.some(error=>/Which roles, projects/.test(error)),false);assert.ok(review.coverage.sources.find(item=>item.source_id===source.id).record_ids.includes('supported-nested-method'));
  confirm(root);assert.equal(getMasterResumeStatus(root).ready,true);assert.match(readFileSync(join(root,'cv.md'),'utf8'),/SUPPORTED-NESTED-METHOD/);
});

test('explicit unresolved timeline blockers survive repeated review until a candidate answer is recorded', () => {
  for(const kind of ['overlap','timeline_gap']) for(const marked of [false,true]) {
    const root=prepared();confirm(root);const path=join(root,'data/intake.json');const ledger=JSON.parse(readFileSync(path));const id=`explicit-${kind}-review`;
    ledger.questions.push({id,kind,status:'asked',blocking:true,prompt:'Candidate clarification is still required for this timeline conflict.',...(marked?{origin:{type:'system_timeline',question_id:id}}:{})});writeFileSync(path,JSON.stringify(ledger));
    assert.equal(getMasterResumeStatus(root).ready,false);reviewMasterResume(root);reviewMasterResume(root);
    const current=JSON.parse(readFileSync(path));assert.equal(current.questions.find(question=>question.id===id).status,'asked');assert.equal(getMasterResumeStatus(root).ready,false);assert.throws(()=>confirm(root),/blocker|clarification|timeline/i);
    answerIntakeQuestion(root,id,{status:'answered',text:'Candidate reviewed and resolved this explicit timeline clarification.'});reviewMasterResume(root);confirm(root);assert.equal(getMasterResumeStatus(root).ready,true);
  }
});

test('only obsolete generated advisory timeline questions resolve without a candidate answer', () => {
  const root=prepared();const master=loadMasterResume(root);const source=master.sources[0].id;
  master.education.push(fact('timeline-education',source,{institution:'Fictional Institute',degree:'Program',status:'completed',dates:{start:{value:'2010',precision:'year',current:false},end:{value:'2014',precision:'year',current:false}}}));updateMasterResume(root,master);const initial=reviewMasterResume(root);const gap=initial.questions.find(question=>question.kind==='timeline_gap'&&question.status==='asked');assert.ok(gap);assert.equal(gap.origin.type,'system_timeline');assert.equal(gap.origin.question_id,gap.id);
  const corrected=loadMasterResume(root);corrected.career_periods.push(fact('timeline-broad-period',source,{kind:'independent_work',label:'Candidate-approved broad activity',dates:{start:{value:'2014',precision:'year',current:false},end:{value:'2020',precision:'year',current:false}},disclosure:{state:'candidate_only'}}));updateMasterResume(root,corrected);const review=reviewMasterResume(root);
  assert.equal(review.questions.find(question=>question.id===gap.id).status,'resolved');assert.equal(JSON.parse(readFileSync(join(root,'data/intake.json'))).answers.some(answer=>answer.question_id===gap.id),false);confirm(root);assert.equal(getMasterResumeStatus(root).ready,true);
});

test('promoting a generated timeline question to a blocker survives regeneration and later obsolescence', () => {
  const root=prepared();const master=loadMasterResume(root);const source=master.sources[0].id;
  master.education.push(fact('promoted-question-education',source,{institution:'Fictional Institute',degree:'Program',status:'completed',dates:{start:{value:'2010',precision:'year',current:false},end:{value:'2014',precision:'year',current:false}}}));updateMasterResume(root,master);let review=reviewMasterResume(root);const gap=review.questions.find(question=>question.kind==='timeline_gap'&&question.status==='asked');confirm(root);
  const path=join(root,'data/intake.json');const ledger=JSON.parse(readFileSync(path));ledger.questions.find(question=>question.id===gap.id).blocking=true;writeFileSync(path,JSON.stringify(ledger));
  review=reviewMasterResume(root);assert.equal(review.questions.find(question=>question.id===gap.id).blocking,true);assert.throws(()=>confirm(root),/interval|blocker/i);
  const corrected=loadMasterResume(root);corrected.career_periods.push(fact('promoted-question-bridge',source,{kind:'independent_work',label:'Candidate-approved broad activity',dates:{start:{value:'2014',precision:'year',current:false},end:{value:'2020',precision:'year',current:false}},disclosure:{state:'candidate_only'}}));updateMasterResume(root,corrected);review=reviewMasterResume(root);assert.equal(review.questions.find(question=>question.id===gap.id).status,'asked');assert.throws(()=>confirm(root),/blocker/i);
  answerIntakeQuestion(root,gap.id,{status:'answered',text:'Candidate resolved the explicit timeline concern.'});reviewMasterResume(root);confirm(root);assert.equal(getMasterResumeStatus(root).ready,true);
});
