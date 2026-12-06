import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import {createHash} from 'node:crypto';
import {fileURLToPath} from 'node:url';
import {extractLegacyCompanies,importLegacyProfile} from './lib/profile-migration.mjs';
const source=`const COMPANIES = [
  // Preserve the exact candidate-specific note and public API identity.
  {label:'Fictional One',ats:'greenhouse',slug:'one',notes:'Applied on a confirmed date'},
  {label:"Fictional Two",ats:'manual',url:'https://example.test/careers',notes:'Candidate\\'s private note'},
];`;
const records=extractLegacyCompanies(source);assert.equal(records.length,2);assert.equal(records[1].notes,"Candidate's private note");assert.equal(records[1].url,'https://example.test/careers');
assert.throws(()=>extractLegacyCompanies('const COMPANIES = [{label: dangerous(),ats:"manual"}];'),/static data|executable/);
const engine=path.dirname(fileURLToPath(import.meta.url));
const file=path.join(engine,'company-careers-scanner.mjs');
const legacyData=path.join(engine,'config','legacy-company-inventory.json');
const real=fs.existsSync(legacyData)?JSON.parse(fs.readFileSync(legacyData,'utf8')):fs.existsSync(file)&&/\bconst\s+COMPANIES\s*=\s*\[/.test(fs.readFileSync(file,'utf8'))?extractLegacyCompanies(fs.readFileSync(file,'utf8')):records;
if(fs.existsSync(legacyData)){assert.ok(real.length>100);assert.ok(real.some(record=>record.notes));}
console.log(`Legacy inventory parser tests passed; ${real.length} company records were inspected without executing the scanner.`);
const temporary=fs.mkdtempSync(path.join(os.tmpdir(),'career-legacy-copy-'));
try {
  for(const file of ['config/profile.template.yml','config/documents.template.yml','templates/portals.template.yml','templates/job-scan.template.yml','templates/evidence-library.example.md','templates/story-bank.example.md','modes/_profile.template.md']){
    const target=path.join(temporary,file);fs.mkdirSync(path.dirname(target),{recursive:true});fs.copyFileSync(path.join(engine,file),target);
  }
  fs.writeFileSync(path.join(temporary,'cv.md'),'# Fictional legacy career inventory\nOriginal factual career detail remains unchanged.');
  fs.writeFileSync(path.join(temporary,'company-careers-scanner.mjs'),source);
  fs.writeFileSync(path.join(temporary,'master-resume.yml'),'private original structured legacy master');
  fs.mkdirSync(path.join(temporary,'data'));fs.writeFileSync(path.join(temporary,'data/intake.json'),'private original legacy acceptance record');
  fs.writeFileSync(path.join(temporary,'applications.md'),'# Fictional original root tracker\nOriginal manually maintained history.');
  fs.mkdirSync(path.join(temporary,'batch','tracker-additions'),{recursive:true});fs.writeFileSync(path.join(temporary,'batch','tracker-additions','fictional.tsv'),'Fictional pending tracker addition');
  const hash=file=>createHash('sha256').update(fs.readFileSync(file)).digest('hex');
  const before=hash(path.join(temporary,'cv.md'));
  const dry=await importLegacyProfile(temporary,'copied',{dryRun:true});assert.equal(dry.legacy_companies,2);assert.equal(fs.existsSync(path.join(temporary,'profiles','copied')),false);
  await importLegacyProfile(temporary,'copied');const copied=path.join(temporary,'profiles','copied');
  assert.equal(hash(path.join(temporary,'cv.md')),before);assert.equal(hash(path.join(copied,'cv.md')),before);
  assert.deepEqual(JSON.parse(fs.readFileSync(path.join(copied,'config/legacy-company-inventory.json'))),records);
  assert.equal(fs.readFileSync(path.join(copied,'inputs/legacy-state/master-resume.yml'),'utf8'),'private original structured legacy master');
  assert.equal(fs.readFileSync(path.join(copied,'inputs/legacy-state/data/intake.json'),'utf8'),'private original legacy acceptance record');
  assert.equal(JSON.parse(fs.readFileSync(path.join(copied,'data/intake.json'))).profile_id,'copied');
  assert.equal(fs.readFileSync(path.join(copied,'applications.md'),'utf8'),fs.readFileSync(path.join(temporary,'applications.md'),'utf8'));
  assert.equal(fs.readFileSync(path.join(copied,'data/applications.md'),'utf8'),fs.readFileSync(path.join(temporary,'applications.md'),'utf8'));
  assert.equal(fs.readFileSync(path.join(copied,'batch/tracker-additions/fictional.tsv'),'utf8'),'Fictional pending tracker addition');
  fs.writeFileSync(path.join(temporary,'data/applications.md'),'Existing canonical history takes precedence');await importLegacyProfile(temporary,'precedence');
  assert.equal(fs.readFileSync(path.join(temporary,'profiles/precedence/data/applications.md'),'utf8'),'Existing canonical history takes precedence');
  await assert.rejects(()=>importLegacyProfile(temporary,'copied'),/never overwrites|requires a new/i);
  console.log('Legacy copy tests passed: originals, company notes, archived master/intake state and fresh review boundary.');
}finally{assert.ok(temporary.startsWith(path.resolve(os.tmpdir())+path.sep));fs.rmSync(temporary,{recursive:true,force:true});}
