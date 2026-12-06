import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {fileURLToPath,pathToFileURL} from 'node:url';
import {spawnSync} from 'node:child_process';
import {randomUUID} from 'node:crypto';
import yaml from 'js-yaml';
import {appendScanHistory} from './lib/scan-history.mjs';
const lab=path.dirname(fileURLToPath(import.meta.url)),roots=[],engines=[];
const original=Buffer.from('url\tfirst_seen\tportal\ttitle\tcompany\tstatus\nhttps://fictional.example.test/prior\t2026-01-01\tlegacy\tPrior Design\tPrévious Fictional Co\tadded');
const newUrl='https://fictional.example.test/product-1';
function write(root,name,value){const file=path.join(root,name);fs.mkdirSync(path.dirname(file),{recursive:true});fs.writeFileSync(file,typeof value==='string'||Buffer.isBuffer(value)?value:yaml.dump(value));}
function fixture(engine=lab){
  const id='history-boundary-'+randomUUID(),root=path.join(engine,'profiles',id);roots.push(root);
  write(root,'workspace.json',JSON.stringify({schema_version:1,profile_id:id}));
  write(root,'config/profile.yml',{candidate:{full_name:'Fictional History Review',email:'history.review@example.test',location:'Remote'},target_roles:{primary:['Product Designer']},location:{country:'United States'},search_preferences:{target_locations:['Remote']}});
  write(root,'config/documents.yml',{schema_version:1,paths:{output_root:'output',staging_root:'output/staging',interview_root:'interview-prep'},artifacts:{pdf:false,docx:false,cover_letter:false},evidence:{enabled:false,title:'',source_path:'evidence/custom.md'},presentation:{header_location:'candidate'}});
  write(root,'portals.yml',{title_filter:{positive:['Product Designer'],negative:[]},tracked_companies:[{name:'Fictional Boundary Co',careers_url:'https://job-boards.greenhouse.io/fictional-boundary',api:'https://boards-api.greenhouse.io/v1/boards/fictional-boundary/jobs',enabled:true}],search_queries:[{query:'Product Designer',enabled:true}]});
  write(root,'config/job-scan.yml',{schema_version:1,preset:'general',sources:[{id:'ats_companies',enabled:true}],manual_sources:[],search:{queries:['Product Designer'],locations:['Remote'],workplace_types:['remote']},title_filter:{positive:['Product Designer'],negative:[]},scan:{days:7,max_queries_per_source:1,deduplicate:false,continue_on_error:false},pipeline:{after_scan:'discovery_only',application_submission:'manual'}});
  write(root,'modes/_profile.md','# Fictional preferences\n'+'Confirmed fictional search preferences. '.repeat(8));
  write(root,'cv.md','# Fictional History Review\nFictional scanner-only fixture source.\n');
  write(root,'data/pipeline.md','# Pipeline\n\n## Pendientes\n\n## Procesadas\n');
  write(root,'data/scan-history.tsv',original);
  write(root,'config/mock-http.json',JSON.stringify({jobs:[{title:'Product Designer',absolute_url:newUrl,location:{name:'Remote'}}]}));
  const preload=path.join(root,'mock-http.mjs');
  fs.writeFileSync(preload,`import fs from 'node:fs';import path from 'node:path';const root=${JSON.stringify(root)};globalThis.fetch=async input=>{const url=new URL(String(input));if(url.hostname!=='boards-api.greenhouse.io')throw new Error('Unexpected fixture HTTP URL');fs.appendFileSync(path.join(root,'data/mock-http.log'),url.href+'\\n');return {ok:true,status:200,json:async()=>JSON.parse(fs.readFileSync(path.join(root,'config/mock-http.json'),'utf8'))};};`);
  return {id,root,preload,engine};
}
function cli(f,script,args=[]){const env={...process.env};for(const key of Object.keys(env))if(key.startsWith('CAREER_OPS_')||key.startsWith('JOB_SCAN_'))delete env[key];return spawnSync(process.execPath,['--import',pathToFileURL(f.preload).href,path.join(f.engine,script),'--profile',f.id,...args],{cwd:f.engine,env,encoding:'utf8',timeout:30000});}
const history=f=>fs.readFileSync(path.join(f.root,'data/scan-history.tsv'));
test.after(()=>{
  roots.forEach(root=>{assert.ok(path.resolve(root).startsWith(lab+path.sep)&&path.basename(root).startsWith('history-boundary-'));fs.rmSync(root,{recursive:true,force:true});});
  engines.forEach(engine=>{assert.ok(engine.startsWith(path.join(lab,'.history-boundary-engine-')));fs.rmSync(engine,{recursive:true,force:true});});
});

test('public scanner separates a new record from unterminated history while preserving every old byte',()=>{
  const f=fixture(),result=cli(f,'scan.mjs');assert.equal(result.status,0,result.stdout+result.stderr);const after=history(f);
  assert.ok(after.subarray(0,original.length).equals(original));
  assert.equal(after[original.length],10,'A missing separator must precede the first new TSV record');
});
test('public LF-split consumer sees the new URL as its own row after lone CR history',()=>{
  const f=fixture(),before=Buffer.concat([original,Buffer.from('\r')]);write(f.root,'data/scan-history.tsv',before);
  const result=cli(f,'scan.mjs');assert.equal(result.status,0,result.stdout+result.stderr);const after=history(f);
  assert.ok(after.subarray(0,before.length).equals(before),'Every existing byte, including the lone CR, is preserved');
  const newRows=after.toString('utf8').split('\n').filter(row=>row.split('\t')[0]===newUrl);
  assert.equal(newRows.length,1,'The scanner consumes LF-delimited rows; a lone CR must be completed with LF');
  assert.equal(after[before.length],10);
});
test('already terminated histories receive no extra separator',()=>{
  for(const ending of ['\n','\r\n']){const f=fixture(),before=Buffer.concat([original,Buffer.from(ending)]);write(f.root,'data/scan-history.tsv',before);const result=cli(f,'scan.mjs');assert.equal(result.status,0,result.stdout+result.stderr);const after=history(f);assert.ok(after.subarray(0,before.length).equals(before));assert.ok(after.subarray(before.length).toString('utf8').startsWith(newUrl+'\t'));}
});
test('public orchestrator dry-run preserves history and makes no HTTP request',()=>{
  const f=fixture(),result=cli(f,'job-scan.mjs',['scan','--dry-run']);assert.equal(result.status,0,result.stdout+result.stderr);assert.deepEqual(history(f),original);assert.equal(fs.existsSync(path.join(f.root,'data/mock-http.log')),false);
});
test('no new record preserves history without adding a separator',()=>{
  const f=fixture();write(f.root,'config/mock-http.json',JSON.stringify({jobs:[]}));const result=cli(f,'scan.mjs');assert.equal(result.status,0,result.stdout+result.stderr);assert.deepEqual(history(f),original);assert.ok(fs.existsSync(path.join(f.root,'data/mock-http.log')));
});
test('failed orchestrator readiness leaves history unchanged and invokes no scanner',()=>{
  const f=fixture();fs.unlinkSync(path.join(f.root,'portals.yml'));const result=cli(f,'job-scan.mjs',['scan']);assert.notEqual(result.status,0);assert.match(result.stderr,/Onboarding is incomplete/);assert.deepEqual(history(f),original);assert.equal(fs.existsSync(path.join(f.root,'data/mock-http.log')),false);
});
test('selected-profile append leaves another profile history untouched',()=>{
  const alpha=fixture(),beta=fixture(),before=Buffer.concat([original,Buffer.from('\n')]);write(alpha.root,'data/scan-history.tsv',before);const result=cli(alpha,'scan.mjs');assert.equal(result.status,0,result.stdout+result.stderr);assert.deepEqual(history(beta),original);assert.ok(history(alpha).subarray(before.length).toString('utf8').startsWith(newUrl+'\t'));assert.equal(fs.existsSync(path.join(lab,'data/scan-history.tsv')),false);
});
test('configured company scanner changes its queue without appending history',()=>{
  const f=fixture(),result=cli(f,'company-careers-scanner.mjs');assert.equal(result.status,0,result.stdout+result.stderr);assert.match(fs.readFileSync(path.join(f.root,'data/pipeline.md'),'utf8'),/product-1/);assert.deepEqual(history(f),original);
});

test('public orchestrator and scanner child preserve the unterminated history boundary',()=>{
  const engine=fs.mkdtempSync(path.join(lab,'.history-boundary-engine-'));engines.push(engine);
  const manifest=JSON.parse(fs.readFileSync(path.join(lab,'SOURCE-MANIFEST.json'),'utf8'));
  for(const file of [...manifest.files.map(entry=>entry.path),'lib/scan-history.mjs']){const target=path.join(engine,file);fs.mkdirSync(path.dirname(target),{recursive:true});fs.copyFileSync(path.join(lab,file),target);}
  const f=fixture(engine),scanner=path.join(engine,'scan.mjs'),source=fs.readFileSync(scanner,'utf8');
  // The child replaces only external HTTP; the actual scanner and helper execute unchanged.
  fs.writeFileSync(scanner,source.replace('import { scannerRuntime',`import ${JSON.stringify(pathToFileURL(f.preload).href)};\nimport { scannerRuntime`));
  const result=cli(f,'job-scan.mjs',['scan']);assert.equal(result.status,0,result.stdout+result.stderr);const after=history(f);
  assert.ok(after.subarray(0,original.length).equals(original));assert.equal(after[original.length],10);assert.ok(after.subarray(original.length+1).toString('utf8').startsWith(newUrl+'\t'));
});

test('history helper preserves exact records for missing and empty files',()=>{
  const f=fixture(),records='url\ttitle\r\nhttps://fictional.example.test/new\tExact record\n';
  for(const name of ['missing.tsv','empty.tsv']){const file=path.join(f.root,'data',name);if(name==='empty.tsv')fs.writeFileSync(file,'');appendScanHistory(file,records);assert.deepEqual(fs.readFileSync(file),Buffer.from(records));}
});

test('history helper adds nothing for empty record payloads',()=>{
  const f=fixture(),missing=path.join(f.root,'data/missing.tsv');appendScanHistory(missing,'');assert.equal(fs.existsSync(missing),false);
  const file=path.join(f.root,'data/scan-history.tsv');appendScanHistory(file,'');appendScanHistory(file,Buffer.alloc(0));assert.deepEqual(history(f),original);
});

test('history helper preserves LF and CRLF termination without extra separators',()=>{
  const f=fixture(),file=path.join(f.root,'data/scan-history.tsv'),records='next\texact record';
  for(const ending of ['\n','\r\n']){const before=Buffer.concat([original,Buffer.from(ending)]);fs.writeFileSync(file,before);appendScanHistory(file,records);assert.deepEqual(fs.readFileSync(file),Buffer.concat([before,Buffer.from(records)]));}
});

test('history helper completes a lone CR with LF while preserving every old byte',()=>{
  const f=fixture(),file=path.join(f.root,'data/scan-history.tsv'),before=Buffer.concat([original,Buffer.from('\r')]),records='next\texact record';
  fs.writeFileSync(file,before);appendScanHistory(file,records);assert.deepEqual(fs.readFileSync(file),Buffer.concat([before,Buffer.from('\n'+records)]));
});

test('history helper preserves arbitrary old bytes and Buffer record bytes',()=>{
  const f=fixture(),file=path.join(f.root,'data/scan-history.tsv'),before=Buffer.from([0,255,9,195,169,128]),records=Buffer.from([110,101,119,9,255,10]);
  fs.writeFileSync(file,before);appendScanHistory(file,records);assert.deepEqual(fs.readFileSync(file),Buffer.concat([before,Buffer.from('\n'),records]));
});

test('history helper retains a leading LF or CRLF supplied by the payload',()=>{
  const f=fixture(),file=path.join(f.root,'data/scan-history.tsv');
  for(const before of [original,Buffer.concat([original,Buffer.from('\r')])])for(const records of ['\nnext\texact\n','\r\nnext\texact',Buffer.from('\nnext\texact'),Buffer.from('\r\nnext\texact')]){fs.writeFileSync(file,before);appendScanHistory(file,records);assert.deepEqual(fs.readFileSync(file),Buffer.concat([before,Buffer.from(records)]));}
});

test('history helper preserves a leading CR alone as payload data and adds the missing LF boundary',()=>{
  const f=fixture(),file=path.join(f.root,'data/scan-history.tsv');
  for(const records of ['\rnext\texact',Buffer.from('\rnext\texact')]){fs.writeFileSync(file,original);appendScanHistory(file,records);assert.deepEqual(fs.readFileSync(file),Buffer.concat([original,Buffer.from('\n'),Buffer.from(records)]));}
});

test('history helper propagates errors without changing prior bytes',()=>{
  const f=fixture(),file=path.join(f.root,'data/scan-history.tsv');
  assert.throws(()=>appendScanHistory(file,'next','not-a-real-encoding'),/encoding/i);assert.deepEqual(history(f),original);
  assert.throws(()=>appendScanHistory(file,{}),TypeError);assert.deepEqual(history(f),original);
  assert.throws(()=>appendScanHistory(path.join(f.root,'missing-parent/history.tsv'),'next'),error=>error.code==='ENOENT');
  assert.throws(()=>appendScanHistory(path.join(f.root,'data'),'next'),error=>['EISDIR','EPERM','EACCES'].includes(error.code));assert.deepEqual(history(f),original);
});

test('history helper keeps separate profile files independent',()=>{
  const alpha=fixture(),beta=fixture(),alphaRecords='alpha\tnew\n',betaRecords='beta\tnew\n';
  appendScanHistory(path.join(alpha.root,'data/scan-history.tsv'),alphaRecords);assert.deepEqual(history(beta),original);
  appendScanHistory(path.join(beta.root,'data/scan-history.tsv'),betaRecords);
  assert.deepEqual(history(alpha),Buffer.concat([original,Buffer.from('\n'+alphaRecords)]));assert.deepEqual(history(beta),Buffer.concat([original,Buffer.from('\n'+betaRecords)]));
});
