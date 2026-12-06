import { existsSync, readFileSync, writeFileSync, mkdirSync, realpathSync, statSync, renameSync, copyFileSync, openSync, closeSync, unlinkSync } from 'node:fs';
import { basename, dirname, extname, isAbsolute, relative, resolve, sep } from 'node:path';
import { createHash, randomUUID } from 'node:crypto';
import { spawnSync } from 'node:child_process';
import yaml from 'js-yaml';
import { acquireWorkspaceLock } from './workspace-state.mjs';

export const MASTER_SOURCE_REQUEST = 'Please provide your most complete master resume or career-history document. It can be long and unfinished. Include all roles, projects, responsibilities, methods, tools, results, education, and credentials you want considered. If you do not have one, we can build it from your existing resumes and your answers.';
const SECTIONS = ['employment','career_periods','projects','capabilities','achievements','metrics','evidence','education','credentials','additional_experience','stories'];
const ACTIVE = new Set(['draft','confirmed','needs_clarification']);
const SCHEMA = JSON.parse(readFileSync(new URL('../schemas/master-resume.schema.json', import.meta.url), 'utf8'));
const hash = value => createHash('sha256').update(value).digest('hex');
const now = () => new Date().toISOString();
const object = value => value !== null && typeof value === 'object' && !Array.isArray(value);
const clone = value => JSON.parse(JSON.stringify(value));
const ownedIntakeLocks = new Set();
const state = record => typeof record?.confirmation === 'string' ? record.confirmation : record?.confirmation?.state;
const disclosure = record => typeof record?.disclosure === 'string' ? record.disclosure : record?.disclosure?.state;
const active = record => ACTIVE.has(state(record));
const known = value => typeof value === 'string' ? Boolean(value.trim()) : Array.isArray(value) ? value.length > 0 : object(value) ? !['unknown','declined','not_applicable'].includes(value.status) && Object.keys(value).length > 0 : value !== null && value !== undefined;

// Check every private path against the selected workspace, including symlinks.
function privatePath(root, name) {
  const base = realpathSync(resolve(root));
  if (typeof name !== 'string' || !name || isAbsolute(name) || /^[A-Za-z]:|^\\\\/.test(name)) throw new Error('Private paths must be workspace-relative.');
  const target = resolve(base, name); const rel = relative(base, target);
  if (!rel || rel === '..' || rel.startsWith(`..${sep}`) || isAbsolute(rel)) throw new Error(`Private path escapes workspace: ${name}`);
  let ancestor = target; while (!existsSync(ancestor)) ancestor = dirname(ancestor);
  const actual = relative(base, realpathSync(ancestor));
  if (actual === '..' || actual.startsWith(`..${sep}`) || isAbsolute(actual)) throw new Error(`Private path symlink escapes workspace: ${name}`);
  return target;
}
function read(root, name) { return readFileSync(privatePath(root, name), 'utf8'); }
function has(root, name) { return existsSync(privatePath(root, name)); }
function atomic(root, name, content) {
  const path = privatePath(root, name); mkdirSync(dirname(path), {recursive:true});
  const temporary = `${path}.${randomUUID()}.tmp`;
  writeFileSync(temporary, content, {encoding:'utf8',mode:0o600,flag:'wx'}); renameSync(temporary,path);
}
function jsonWrite(root,name,value) { atomic(root,name,JSON.stringify(value,null,2)+'\n'); }
function masterWrite(root,master) { atomic(root,'master-resume.yml',yaml.dump(master,{lineWidth:120,noRefs:true,sortKeys:false})); }
function manifest(root) { return has(root,'workspace.json') ? JSON.parse(read(root,'workspace.json')) : null; }
function profileId(root) { return manifest(root)?.profile_id || 'legacy'; }
function ledgerRead(root) { return JSON.parse(read(root,'data/intake.json')); }
function masterHash(root) { return hash(read(root,'master-resume.yml')); }
function withLock(root, action) {
  const shared=acquireWorkspaceLock({workspaceRoot:realpathSync(resolve(root)),profileId:profileId(root)});
  let path,descriptor;
  try {
    path=privatePath(root,'data/master-resume.lock');mkdirSync(dirname(path),{recursive:true});
    try { descriptor=openSync(path,'wx',0o600);writeFileSync(descriptor,JSON.stringify({pid:process.pid,created_at:now()})); }
    catch(error) {if(error.code==='EEXIST') throw new Error('Master intake is busy; inspect data/master-resume.lock before explicit recovery.');throw error;}
    ownedIntakeLocks.add(path);return action();
  } finally {
    try {if(descriptor!==undefined){ownedIntakeLocks.delete(path);closeSync(descriptor);unlinkSync(path);}}
    finally {shared.release();}
  }
}
function blankMaster(root) {
  return {schema_version:1,metadata:{profile_id:profileId(root),revision:1},sources:[],identity:{profile_reference:'config/profile.yml'},...Object.fromEntries(SECTIONS.map(key=>[key,[]])),completeness:{intake_reference:'data/intake.json'}};
}
function initialLedger(root) {
  return {schema_version:1,profile_id:profileId(root),authority:manifest(root)?'structured':'legacy',revision:1,created_at:now(),questions:[{id:'master-source-request',kind:'master_source',prompt:MASTER_SOURCE_REQUEST,reason:'Start with the candidate\'s comprehensive factual source.',status:'asked',blocking:true,field:'sources'}],answers:[],coverage:{},conflicts:[],accepted:null,review:null,history:[],invalidations:[]};
}
function intakeDecisionHash(ledger) {
  return hash(JSON.stringify({profile_id:ledger.profile_id,authority:ledger.authority,questions:ledger.questions,answers:ledger.answers,coverage:ledger.coverage,conflicts:ledger.conflicts}));
}
export function initializeMasterResume(root) {
  return withLock(root,()=>{
    const created=[];
    if(!has(root,'master-resume.yml')) { masterWrite(root,blankMaster(root));created.push('master-resume.yml'); }
    if(!has(root,'data/intake.json')) { jsonWrite(root,'data/intake.json',initialLedger(root));created.push('data/intake.json'); }
    return {created,request:MASTER_SOURCE_REQUEST,status:getMasterResumeStatus(root)};
  });
}
export function loadMasterResume(root) { return yaml.load(read(root,'master-resume.yml')); }
function checkSchema(value, schema, path, errors) {
  if(schema.$ref) return checkSchema(value,SCHEMA.$defs[schema.$ref.split('/').at(-1)],path,errors);
  if(schema.allOf) schema.allOf.forEach(part=>checkSchema(value,part,path,errors));
  if(schema.anyOf) {
    if(!schema.anyOf.some(part=>{const found=[];checkSchema(value,part,path,found);return !found.length;})) errors.push(`${path} does not match an allowed field shape.`);
    return;
  }
  if(schema.type) {
    const allowed=Array.isArray(schema.type)?schema.type:[schema.type];
    const matches=allowed.some(type=>type==='object'?object(value):type==='array'?Array.isArray(value):type==='integer'?Number.isInteger(value):type==='null'?value===null:typeof value===type);
    if(!matches) {errors.push(`${path} must be ${allowed.join(' or ')}.`);return;}
  }
  if(schema.const!==undefined&&value!==schema.const) errors.push(`${path} must equal ${schema.const}.`);
  if(schema.enum&&!schema.enum.some(item=>item===value)) errors.push(`${path} must be one of ${schema.enum.join(', ')}.`);
  if(typeof value==='string') {
    if(schema.minLength&&value.trim().length<schema.minLength) errors.push(`${path} must not be empty.`);
    if(schema.pattern&&!new RegExp(schema.pattern).test(value)) errors.push(`${path} has an invalid format.`);
  }
  if(typeof value==='number'&&schema.minimum!==undefined&&value<schema.minimum) errors.push(`${path} must be at least ${schema.minimum}.`);
  if(Array.isArray(value)) {
    if(schema.minItems&&value.length<schema.minItems) errors.push(`${path} requires an item.`);
    if(schema.items) value.forEach((item,i)=>checkSchema(item,schema.items,`${path}[${i}]`,errors));
  }
  if(object(value)) {
    (schema.required||[]).forEach(key=>{if(!(key in value)) errors.push(`${path}.${key} is required.`);});
    Object.entries(value).forEach(([key,nested])=>{
      if(schema.properties?.[key]) checkSchema(nested,schema.properties[key],`${path}.${key}`,errors);
      else if(schema.additionalProperties===false) errors.push(`${path}.${key} is not a supported field.`);
    });
  }
}
function visit(value, fn, path='master') {
  if(Array.isArray(value)) value.forEach((nested,i)=>visit(nested,fn,`${path}[${i}]`));
  else if(object(value)) {fn(value,path);Object.entries(value).forEach(([key,nested])=>visit(nested,fn,`${path}.${key}`));}
}
const isSourceLocatorPath = path => /^master\.sources\[\d+\]\.extraction\.locators\[\d+\]$/.test(path);
function employerDisplayName(record) {
  return [record.employer?.approved_display_name,record.employer?.name].find(value=>typeof value==='string'&&value.trim())||'';
}
export function validateMasterResume(master) {
  const errors=[];const warnings=[];checkSchema(master,SCHEMA,'master',errors);
  if(!object(master)) return {valid:false,errors,warnings};
  const ids=new Set();const sources=new Map((Array.isArray(master.sources)?master.sources:[]).filter(object).map(source=>[source.id,source]));
  for(const source of sources.values()) {
    const locatorIds=new Set();
    for(const locator of Array.isArray(source.extraction?.locators)?source.extraction.locators:[]) if(object(locator)&&locator.id) {
      if(locatorIds.has(locator.id)) errors.push(`Duplicate locator id ${locator.id} within source ${source.id}.`);
      locatorIds.add(locator.id);
    }
  }
  visit(master,(value,path)=>{
    if(value.id&&!isSourceLocatorPath(path)) { if(ids.has(value.id)) errors.push(`Duplicate stable id ${value.id}.`);ids.add(value.id); }
    if(value.precision) {
      const patterns={day:/^\d{4}-\d{2}-\d{2}$/,month:/^\d{4}-(0[1-9]|1[0-2])$/,year:/^\d{4}$/};
      if(value.precision==='unknown'&&value.value!==null) errors.push(`${path}: unknown date must have null value.`);
      else if(value.precision!=='unknown'&&(!patterns[value.precision]?.test(value.value||''))) errors.push(`${path}: date value does not match precision.`);
      if(value.precision==='day') { const date=new Date(`${value.value}T00:00:00Z`);if(Number.isNaN(date.getTime())||date.toISOString().slice(0,10)!==value.value) errors.push(`${path}: invalid date.`); }
    }
    if(Array.isArray(value.source_refs)) for(const ref of value.source_refs) {
      if(!object(ref))continue;
      if(ref.source_id) {
        const source=sources.get(ref.source_id);
        if(!source) errors.push(`${path}: missing source ${ref.source_id}.`);
        else if(ref.locator!=='all'&&!source.extraction?.locators?.some(locator=>locator.id===ref.locator)) errors.push(`${path}: unknown source locator ${ref.locator}.`);
      } else if(!ref.answer_id) errors.push(`${path}: source reference needs source_id/locator or answer_id.`);
    }
    if(disclosure(value)==='approved_sanitized'&&!known(value.disclosure.approved_wording)) errors.push(`${path}: approved_sanitized disclosure requires approved_wording.`);
  });
  const claimIds=new Set(SECTIONS.flatMap(key=>(Array.isArray(master[key])?master[key]:[]).filter(object).map(record=>record.id)));
  visit(master,(value,path)=>{ for(const key of ['role_ids','project_ids','claim_ids','metric_ids','capability_ids']) for(const id of Array.isArray(value[key])?value[key]:[]) if(!claimIds.has(id)) errors.push(`${path}.${key}: missing linked record ${id}.`); });
  return {valid:errors.length===0,errors,warnings};
}
function ledgerInvalidate(ledger, reason, revision) {
  if(ledger.accepted) ledger.history.push({kind:'previous_acceptance',...ledger.accepted,invalidated_at:now(),reason});
  ledger.accepted=null;ledger.review=null;ledger.revision+=1;
  ledger.invalidations.push({at:now(),reason,master_revision:revision,affected:'generation and every downstream artifact that consumed the previous factual master'});
}
function historySave(root,master) {
  const text=read(root,'master-resume.yml');const name=`data/master-history/revision-${master.metadata.revision}-${hash(text)}.yml`;
  if(!has(root,name)) atomic(root,name,text);
}
function paragraphLocators(text) {
  const locators=[];let offset=0,page=1,paragraph=0;
  const paginated=text.includes('\f');
  const sections=[...text.matchAll(/^--- Package section: (.+) ---$/gm)];
  for(const part of text.split(/(\f)/)) {
    if(part==='\f') {offset+=1;page+=1;continue;}
    for(const match of part.matchAll(/\S[\s\S]*?(?=\r?\n\s*\r?\n|$)/g)) {
      if(!match[0].trim()) continue;
      const start=offset+match.index;const end=start+match[0].length;paragraph+=1;
      const section=sections.filter(section=>section.index<=start).at(-1)?.[1];
      locators.push({id:paginated?`page-${page}-paragraph-${paragraph}`:`paragraph-${paragraph}`,...(paginated?{page}:{}),...(section?{section}:{}),paragraph,character_start:start,character_end:end,start_line:text.slice(0,start).split('\n').length,end_line:text.slice(0,end).split('\n').length});
    }
    offset+=part.length;
  }
  return locators;
}
export function inspectPDFExtraction(text) {
  const pages=text.split('\f');if(!pages.at(-1)?.trim())pages.pop();
  const unreadable_pages=pages.flatMap((page,index)=>page.trim()?[]:[index+1]);
  return {state:unreadable_pages.length||!text.trim()?'extraction_needed':'extracted',method:'pdftotext-layout-all-pages',text,confidence:'candidate_review_required',unreadable_pages,
    ...(unreadable_pages.length?{reason:`Pages ${unreadable_pages.join(', ')} contain no extracted text; check image-only/unreadable or intentionally blank portions.`}:{}),
    warnings:['Inspect reading order, tables, links, graphical content and scanned/image-only portions against every page of the original.']};
}
function extractionFor(path, extension) {
  const run=(command,args)=>spawnSync(command,args,{encoding:'utf8',windowsHide:true,maxBuffer:128*1024*1024,timeout:60000,shell:false});
  if(['.md','.txt','.text','.rst','.csv','.json','.yml','.yaml'].includes(extension)) {
    const data=readFileSync(path);const text=data.toString('utf8');
    if(!Buffer.from(text,'utf8').equals(data)||text.includes('\0')) return {state:'extraction_needed',method:'utf8',reason:'Source is not lossless UTF-8 text; supply a verified extraction.'};
    if(!text.trim()) return {state:'extraction_needed',method:'lossless-utf8',text,confidence:'lossless_text',reason:'Source is empty or whitespace-only; a nonempty verified extraction or candidate factual statement is required.'};
    return {state:'extracted',method:'lossless-utf8',text,confidence:'lossless_text'};
  }
  if(extension==='.pdf') {
    const result=run('pdftotext',['-layout','-enc','UTF-8',path,'-']);
    if(result.status===0&&result.stdout.trim()) return inspectPDFExtraction(result.stdout);
    return {state:'extraction_needed',method:'pdftotext',reason:'PDF text extraction unavailable, empty, or unreadable. OCR/image and omitted-page review is required; no completeness is claimed.'};
  }
  if(['.docx','.odt'].includes(extension)) {
    const script=`import sys,zipfile,xml.etree.ElementTree as E\np=sys.argv[1]\nwith zipfile.ZipFile(p) as z:\n names=sorted(n for n in z.namelist() if (n.startswith('word/') and n.endswith('.xml') and any(k in n for k in ['document.xml','header','footer','footnotes','endnotes','comments'])) or n=='content.xml')\n for n in names:\n  print('\\n--- Package section: '+n+' ---')\n  r=E.fromstring(z.read(n))\n  for e in r.iter():\n   tag=e.tag.split('}')[-1]\n   if tag in ['t','span','a'] and e.text: sys.stdout.write(e.text)\n   elif tag in ['p','h']:\n    if 'opendocument' in e.tag: sys.stdout.write(''.join(e.itertext()))\n    sys.stdout.write('\\n')\n   elif tag in ['tab']: sys.stdout.write('\\t')\n   elif tag in ['br','cr','lastRenderedPageBreak']: sys.stdout.write('\\n')\n  if n=='word/document.xml':\n   rel='word/_rels/document.xml.rels'\n   if rel in z.namelist():\n    for e in E.fromstring(z.read(rel)):\n     if e.attrib.get('Type','').endswith('/hyperlink'): print('\\nLink: '+e.attrib.get('Target',''))\n`;
    for(const executable of ['python3','python','py']) {
      const result=run(executable,['-X','utf8','-c',script,path]);
      if(result.status===0&&result.stdout.trim()) return {state:'extracted',method:'python-stdlib-zip-xml-all-sections',text:result.stdout,confidence:'candidate_review_required',warnings:['Review tables, text boxes, tracked changes, embedded files and graphical content against the private original.']};
    }
  }
  if(extension==='.doc') { const result=run('antiword',[path]);if(result.status===0&&result.stdout.trim()) return {state:'extracted',method:'antiword',text:result.stdout,confidence:'candidate_review_required',warnings:['Inspect original tables, images and appendices for omitted content.']}; }
  if(extension==='.rtf') { const result=run('unrtf',['--text',path]);if(result.status===0&&result.stdout.trim()) return {state:'extracted',method:'unrtf',text:result.stdout,confidence:'candidate_review_required',warnings:['Inspect original tables, images and links for omitted content.']}; }
  return {state:'extraction_needed',method:'none',reason:`No successful safe extractor for ${extension||'this format'}. Supply a verified UTF-8 extraction with source locators; original retained.`};
}
export function importMasterResume(root, sourcePath, options={}) {
  if(!has(root,'master-resume.yml')) initializeMasterResume(root);
  return withLock(root,()=>{
    const path=resolve(sourcePath);if(!existsSync(path)||!statSync(path).isFile()) throw new Error('Master source file does not exist.');
    const generatedDirectories=['output','batch'];
    if(has(root,'config/documents.yml')) {
      const configured=yaml.load(read(root,'config/documents.yml'));
      for(const key of ['output_root','staging_root']) if(configured?.paths?.[key]) generatedDirectories.push(configured.paths[key]);
    }
    for(const directory of generatedDirectories) {
      const output=privatePath(root,directory);const actual=realpathSync(path);const rel=relative(output,actual);
      if(rel===''||(!rel.startsWith(`..${sep}`)&&rel!=='..'&&!isAbsolute(rel))) throw new Error('Generated application output cannot be imported as factual evidence.');
    }
    const master=loadMasterResume(root);const ledger=ledgerRead(root);const bytes=readFileSync(path);const digest=hash(bytes);
    const previous=master.sources.find(source=>source.sha256===digest);
    if(previous) return {source:previous,duplicate:true,status:getMasterResumeStatus(root)};
    const id=`source-${randomUUID()}`;const extension=extname(path).toLowerCase();
    const originalPath=`inputs/master-sources/${id}${/^[.][a-z0-9]{1,10}$/.test(extension)?extension:'.bin'}`;
    if(!['public','candidate_only'].includes(options.disclosure||'candidate_only')) throw new Error('Imported source disclosure must be public or candidate_only; approve sanitized wording on factual records.');
    const target=privatePath(root,originalPath);mkdirSync(dirname(target),{recursive:true});copyFileSync(path,target);
    const extracted=extractionFor(target,extension);const {text,...extraction}=extracted;
    if(text!==undefined) {
      extraction.text_path=`inputs/master-sources/${id}.extracted.txt`;extraction.text_sha256=hash(text);extraction.locators=paragraphLocators(text);atomic(root,extraction.text_path,text);
    } else extraction.locators=[];
    const source={id,kind:options.kind||'master_resume',original_name:basename(path),original_path:originalPath,sha256:digest,format:extension.slice(1)||'unknown',imported_at:now(),extraction,confirmation:{state:'draft',revision:master.metadata.revision+1},disclosure:{state:options.disclosure||'candidate_only'}};
    historySave(root,master);master.sources.push(source);master.metadata.revision+=1;ledgerInvalidate(ledger,'New factual source imported',master.metadata.revision);
    masterWrite(root,master);jsonWrite(root,'data/intake.json',ledger);
    return {source,status:getMasterResumeStatus(root)};
  });
}
export function updateMasterResume(root, proposed, {reason='Factual inventory correction'}={}) {
  return withLock(root,()=>{
    const previous=loadMasterResume(root);const ledger=ledgerRead(root);const master=clone(proposed);
    if(master.metadata?.profile_id!==profileId(root)) throw new Error('Master profile identity must match the selected workspace.');
    if(JSON.stringify(master.sources)!==JSON.stringify(previous.sources)) throw new Error('Source originals and extraction provenance are immutable; import a new source or use a verified extraction.');
    const result=validateMasterResume(master);if(!result.valid) throw new Error(result.errors.join('\n'));
    historySave(root,previous);master.metadata.revision=previous.metadata.revision+1;
    visit(master,value=>{if(value.confirmation&&JSON.stringify(value)!==JSON.stringify(findRecord(previous,value.id))){value.confirmation={...value.confirmation,revision:master.metadata.revision};if(state(value)==='confirmed') value.confirmation.state='draft';}});
    ledgerInvalidate(ledger,reason,master.metadata.revision);ledger.history.push({kind:'correction',at:now(),reason,previous_revision:previous.metadata.revision,revision:master.metadata.revision});
    masterWrite(root,master);jsonWrite(root,'data/intake.json',ledger);return getMasterResumeStatus(root);
  });
}
function findRecord(master,id) {let result;visit(master,(value,path)=>{if(value.id===id&&!isSourceLocatorPath(path))result=value;});return result;}
function recordList(master) {return SECTIONS.flatMap(section=>(master[section]||[]).map(record=>({section,record})));}
function includedFactualRecords(value,records=[]) {
  if(Array.isArray(value)) value.forEach(item=>includedFactualRecords(item,records));
  else if(object(value)) {
    if(value.id&&Array.isArray(value.source_refs)) {if(!active(value))return records;records.push(value);}
    Object.values(value).forEach(item=>includedFactualRecords(item,records));
  }
  return records;
}
function sourceIntegrity(root,master,errors) {
  for(const source of master.sources||[]) {
    try {
      if(state(source)==='needs_clarification') errors.push(`Source ${source.id}: unresolved source clarification.`);
      if(hash(readFileSync(privatePath(root,source.original_path)))!==source.sha256) errors.push(`Source ${source.id}: preserved original hash changed.`);
      if(['excluded','superseded'].includes(state(source))) continue;
      if(source.extraction.state==='extraction_needed') errors.push(`Source ${source.id}: extraction needed; ${source.extraction.reason||'unreadable source'}`);
      else {
        const text=read(root,source.extraction.text_path);
        if(!text.trim()) errors.push(`Source ${source.id}: extracted text is empty; nonempty verified extraction is required.`);
        if(hash(text)!==source.extraction.text_sha256) errors.push(`Source ${source.id}: extracted text hash changed.`);
      }
    } catch(error) {errors.push(`Source ${source.id}: ${error.message}`);}
  }
}
function dateBounds(date) {
  if(!date||date.precision==='unknown'||!date.value) return null;
  const value=date.value;return date.precision==='year'?[`${value}-01-01`,`${value}-12-31`]:date.precision==='month'?[`${value}-01`,`${value}-31`]:[value,value];
}
function analyze(root,master,ledger) {
  const validation=validateMasterResume(master);const errors=[...validation.errors];const warnings=[...validation.warnings];const questions=[];
  const add=(id,kind,prompt,reason,{blocking=false,record_id,field}={})=>{
    const previous=ledger.questions?.find(question=>question.id===id);
    const timeline=['timeline_gap','overlap'].includes(kind);
    const effectiveBlocking=blocking||(timeline&&previous?.blocking===true);
    const recordedResolution=timeline&&previous?.blocking===true&&previous.status==='resolved';
    const generatedOrigin=timeline&&(!previous||(previous.origin?.type==='system_timeline'&&previous.origin.question_id===id))?{origin:{type:'system_timeline',question_id:id}}:{};
    const answer=ledger.answers?.filter(answer=>answer.question_id===id).at(-1);
    const question={id,kind,prompt,reason,blocking:effectiveBlocking,record_id,field,status:answer?'answered':recordedResolution?'resolved':'asked',...generatedOrigin,...(answer?{answer_id:answer.id,answer_status:answer.status}:{})};
    questions.push(question);if(blocking||(!answer&&!recordedResolution)) (effectiveBlocking?errors:warnings).push(prompt);
  };
  if(ledger.schema_version!==1||!Array.isArray(ledger.questions)||!Array.isArray(ledger.answers)||!Array.isArray(ledger.conflicts)) errors.push('Intake ledger is invalid.');
  if(master.metadata?.profile_id!==profileId(root)||ledger.profile_id!==profileId(root)) errors.push('Master/intake profile identity mismatch.');
  let identity;
  try {identity=yaml.load(read(root,master.identity.profile_reference))?.candidate;} catch {errors.push('Confirmed identity configuration is missing.');}
  if(!known(identity?.full_name)||!known(identity?.email)) errors.push('Candidate identity requires full_name and email in config/profile.yml.');
  sourceIntegrity(root,master,errors);
  if(!(master.sources||[]).length&&!ledger.answers?.some(answer=>answer.status==='answered'&&known(answer.text))) add('master-source-request','master_source',MASTER_SOURCE_REQUEST,'Obtain comprehensive sources or a candidate statement first.',{blocking:true,field:'sources'});
  const records=recordList(master).filter(({record})=>active(record));
  const sourceRecords=records.flatMap(({record})=>includedFactualRecords(record));
  const checkPublishedProvenance=value=>{
    if(Array.isArray(value)) {value.forEach(checkPublishedProvenance);return;}
    if(!object(value)||disclosure(value)==='candidate_only'||['excluded','superseded','needs_clarification'].includes(state(value)))return;
    if(value.id&&Array.isArray(value.source_refs)) {
      if(!active(value)) errors.push(`${value.id}: published nested factual record requires an explicit confirmation state.`);
      if(!['public','approved_sanitized'].includes(disclosure(value))) errors.push(`${value.id}: published nested factual record requires explicit disclosure permission.`);
      if(!value.source_refs.some(ref=>ref.answer_id||active(master.sources.find(source=>source.id===ref.source_id))))errors.push(`${value.id}: factual provenance refers only to excluded sources.`);
    }
    if(disclosure(value)==='approved_sanitized')return;
    Object.values(value).forEach(checkPublishedProvenance);
  };
  const withheldMetrics=(master.metrics||[]).filter(metric=>!active(metric)||disclosure(metric)==='candidate_only');
  const withheldMetricIds=new Set(withheldMetrics.map(metric=>metric.id));
  const basis=records.filter(({section,record})=>['employment','projects','education'].includes(section)&&disclosure(record)!=='candidate_only');
  if(!basis.length) errors.push('No included outward-approved factual employment, education or project basis. Import source material and structure confirmed facts.');
  for(const source of master.sources||[]) {
    if(['excluded','superseded'].includes(state(source))) {warnings.push(`${source.id}: source explicitly excluded from included factual evidence; original retained.`);continue;}
    if(source.extraction.state==='extracted'&&!sourceRecords.some(record=>record.source_refs.some(ref=>ref.source_id===source.id))) add(`${source.id}:structure`,'source_mapping','Which roles, projects, education or supporting facts should be structured from this source?','Raw extraction is retained in full; candidate review must select and structure factual claims.',{blocking:true,record_id:source.id,field:'source_refs'});
    for(const warning of source.extraction.warnings||[]) warnings.push(`${source.id}: ${warning}`);
  }
  for(const {section,record} of records) {
    if(state(record)==='needs_clarification') errors.push(`${record.id}: unresolved factual clarification.`);
    visit(record,value=>{
      if(state(value)==='needs_clarification') errors.push(`${value.id||record.id}: newly unresolved fact.`);
      for(const ref of value.source_refs||[]) if(ref.answer_id&&!ledger.answers.some(answer=>answer.id===ref.answer_id)) errors.push(`${value.id}: missing candidate answer provenance ${ref.answer_id}.`);
    });
    if(disclosure(record)==='candidate_only') {warnings.push(`${record.id}: retained privately and excluded from writer view.`);continue;}
    for(const metric of withheldMetrics.filter(metric=>(record.metric_ids||[]).includes(metric.id))) {
      const numbers=[metric.value,metric.range?.minimum,metric.range?.maximum].flatMap(value=>typeof value==='number'?[String(value)]:typeof value==='string'?(value.match(/-?\d+(?:\.\d+)?/g)||[]):[]);
      const projected=JSON.stringify(writerProjection(record,withheldMetricIds));
      if(numbers.some(number=>new RegExp(`(?<![0-9])${number.replace(/[.*+?^${}()|[\]\\]/g,'\\$&')}(?![0-9])`).test(projected))) errors.push(`${record.id}: excluded metric ${metric.id} still appears in normalized outward wording; correct the wording before confirmation.`);
    }
    checkPublishedProvenance(record);
    const missing=(field,prompt,blocking=false)=>{if(!known(record[field])&&!['unknown','not_applicable','declined'].includes(record[field]?.status)) add(`${record.id}:${field}`,'missing_detail',prompt,`Complete ${section}.${field} without inventing facts.`,{blocking,record_id:record.id,field});};
    if(section==='employment') {
      if(!employerDisplayName(record)) add(`${record.id}:employer.name`,'missing_detail',`Who legally employed you for ${record.id}, and what actual or candidate-approved employer name may be used?`,'Employer industry and other metadata cannot substitute for factual employer identity.',{blocking:true,record_id:record.id,field:'employer.name'});
      missing('title',`What actual title did you hold for ${record.id}?`,true);
      missing('dates',`What dates or explicitly unknown dates apply to ${record.id}?`,true);
      missing('responsibilities',`What work did you personally perform for ${record.id}, for whom, and what did you deliver?`);
      missing('methods',`Which tools and methods did you actually use in ${record.id}, and what did they enable?`);
      missing('outcome',`What changed or how was success checked in ${record.id}? Qualitative results are valid.`);
      for(const engagement of record.engagements||[]) if(active(engagement)&&disclosure(engagement)!=='candidate_only'&&!known(engagement.relationship)&&!engagement.relationship?.status) add(`${engagement.id}:relationship`,'missing_detail',`Who legally employed you, who received the work and what was the employer/client relationship in ${engagement.id}? Confirm which names may be disclosed.`,'Keep client work distinct from direct employment.',{blocking:true,record_id:engagement.id,field:'relationship'});
    }
    if(section==='projects') {
      missing('name',`What is the project ${record.id} called?`,true);
      missing('context',`Was ${record.id} employment, client, independent, academic, volunteer or open-source work?`,true);
      missing('purpose',`What does ${record.id} do, what problem does it solve and who uses it?`);
      missing('contribution',`What exactly did you personally own, change and deliver in ${record.id}?`);
      missing('methods',`What actions, tools, dependencies and quality checks did you use in ${record.id}?`);
      missing('outcome',`What was the outcome or validation of ${record.id}? A qualitative result is enough.`);
    }
    if(section==='capabilities') missing('context',`Where and when did you use ${record.name||record.id}, and was it work, coursework, practice or familiarity?`);
    if(section==='credentials') missing('status',`Is ${record.name||record.id} completed, in progress, active or expired?`,true);
    if(section==='education') {
      missing('institution',`Which institution provided ${record.id}?`);
      missing('degree',`What actual degree or program applies to ${record.id}?`);
      missing('status',`Is the education in ${record.id} completed, in progress, incomplete or explicitly unknown?`,true);
      missing('dates',`What actual dates and date precision apply to ${record.id}? Unknown dates are acceptable.`);
    }
    if(section==='achievements') for(const field of ['action','method','outcome']) missing(field,`What ${field} supports ${record.id}?`);
    if(section==='metrics'&&(known(record.value)||known(record.range))) {
      for(const field of ['definition','unit','period','attribution']) if(!known(record[field])) errors.push(`${record.id}: metric ${field} must be supported before publishing the number; exclude the metric to use a qualitative result.`);
      if(!known(record.baseline)&&!known(record.comparison)) errors.push(`${record.id}: metric baseline/comparison must be supported before publishing the number.`);
      if(['percent','percentage','%','rate'].includes(String(record.unit).toLowerCase())&&!known(record.denominator)) errors.push(`${record.id}: metric denominator is required for a percentage/rate.`);
    }
  }
  const independentContexts=new Set(['independent','academic','volunteer','open_source','self_employed','freelance']);
  const independentProjects=(master.projects||[]).filter(record=>typeof record.context==='string'&&independentContexts.has(record.context.toLowerCase().replace(/[-\s]+/g,'_')));
  const timeline=[...(master.employment||[]),...(master.career_periods||[]),...(master.education||[]),...independentProjects].filter(active).map(record=>({record,start:dateBounds(record.dates?.start),end:record.dates?.end?.current?['9999-01-01','9999-12-31']:dateBounds(record.dates?.end)})).filter(row=>row.start&&row.end).sort((a,b)=>a.start[0].localeCompare(b.start[0]));
  let latest=null;
  for(const row of timeline) {
    if(row.start[0]>row.end[1]) errors.push(`${row.record.id}: employment dates end before start.`);
    if(latest&&row.start[1]<latest.end[0]) add(`overlap:${latest.record.id}:${row.record.id}`,'overlap',`Were ${latest.record.id} and ${row.record.id} concurrent, and what were the activity types?`,'Retain legitimate overlaps; do not add overlapping years.',{record_id:row.record.id,field:'dates'});
    else if(latest&&row.start[0]>latest.end[1]&&new Date(row.start[0])-new Date(latest.end[1])>35*86400000) add(`gap:${latest.record.id}:${row.record.id}`,'timeline_gap',`Was the interval between ${latest.record.id} and ${row.record.id} another role, study, independent work or a break? A broad label or declined explanation is acceptable.`,'Cover only the included career span; personal explanations are optional.',{record_id:row.record.id,field:'dates'});
    if(!latest||row.end[1]>latest.end[1]) latest=row;
  }
  for(const conflict of ledger.conflicts||[]) if(conflict.status!=='resolved'&&conflict.status!=='excluded') errors.push(`Unresolved conflict ${conflict.id}: ${conflict.field||conflict.reason||'candidate correction required'}.`);
  const generatedIds=new Set(questions.map(question=>question.id));
  for(const question of ledger.questions||[]) {
    if(generatedIds.has(question.id)) continue;
    const answer=ledger.answers.some(item=>item.question_id===question.id);
    const record=findRecord(master,question.record_id);
    const resolved=(question.id==='master-source-request'&&((master.sources||[]).length||answer)) ||
      (question.kind==='source_mapping'&&(sourceRecords.some(record=>record.source_refs.some(ref=>ref.source_id===question.record_id))||['excluded','superseded'].includes(state(master.sources.find(source=>source.id===question.record_id))))) ||
      (question.kind==='missing_detail'&&record&&(question.field==='employer.name'?Boolean(employerDisplayName(record)):known(record[question.field])||record[question.field]?.status)) ||
      (['timeline_gap','overlap'].includes(question.kind)&&question.blocking!==true&&question.origin?.type==='system_timeline'&&question.origin.question_id===question.id);
    const retained={...question,status:resolved?'resolved':answer?'answered':question.status};
    questions.push(retained);
    if(retained.blocking&&!['resolved','answered'].includes(retained.status)) errors.push(`Unanswered intake blocker ${question.id}: ${question.prompt}`);
  }
  const coverage={sources:(master.sources||[]).map(source=>({source_id:source.id,state:source.extraction.state,locators:source.extraction.locators?.length||0,retained_in_full_private_view:source.extraction.state==='extracted',record_ids:sourceRecords.filter(record=>record.source_refs.some(ref=>ref.source_id===source.id)).map(record=>record.id)})),sections:Object.fromEntries(SECTIONS.map(section=>[section,(master[section]||[]).filter(active).length])),included_basis:basis.length};
  return {errors:[...new Set(errors)],warnings:[...new Set(warnings)],questions,coverage,identity};
}
function valueText(value) {
  if(value===null||value===undefined) return 'unknown';
  if(Array.isArray(value)) return value.map(valueText).join('; ');
  if(object(value)) {
    if(value.precision) return value.current?'Present':value.precision==='unknown'?'unknown':`${value.approximate?'approximately ':''}${value.value}`;
    if(value.status&&['unknown','declined','not_applicable'].includes(value.status)) return `${value.status}${value.note?`: ${value.note}`:''}`;
    return Object.entries(value).map(([key,nested])=>`${key.replaceAll('_',' ')}: ${valueText(nested)}`).join('; ');
  }
  return String(value);
}
function writerProjection(value,withheldMetricIds=new Set()) {
  if(Array.isArray(value)) return value.map(item=>writerProjection(item,withheldMetricIds)).filter(item=>item!==undefined);
  if(!object(value)) return value;
  if(disclosure(value)==='candidate_only'||['excluded','superseded','needs_clarification'].includes(state(value))) return undefined;
  if(disclosure(value)==='approved_sanitized') return {approved_wording:value.disclosure.approved_wording};
  let protectedRaw=false;
  visit(value,nested=>{
    if(nested!==value&&(['candidate_only','approved_sanitized'].includes(disclosure(nested))||['excluded','superseded'].includes(state(nested))))protectedRaw=true;
    if((nested.metric_ids||[]).some(id=>withheldMetricIds.has(id)))protectedRaw=true;
  });
  return Object.fromEntries(Object.entries(value).filter(([key])=>!['source_refs','confirmation','disclosure'].includes(key)&&!(key==='original_wording'&&protectedRaw)).map(([key,nested])=>[key,writerProjection(nested,withheldMetricIds)]).filter(([,nested])=>nested!==undefined));
}
function views(root,master,{preview=false}={}) {
  let identity={};try {identity=yaml.load(read(root,master.identity.profile_reference))?.candidate||{};}catch{}
  const lines=[`# ${identity.full_name||'Candidate'} — factual career inventory`,'',`Factual master revision: ${master.metadata.revision}. Candidate profile: ${master.metadata.profile_id}.`,'','This complete factual inventory supplies the existing canonical writers. Application layouts and page limits remain governed by skills/resume/.',''];
  const full=[...lines,'PRIVATE REVIEW COPY: contains original sources and candidate-only facts. Never use this file as an outward document.',''];
  const withheldMetricIds=new Set((master.metrics||[]).filter(metric=>!active(metric)||disclosure(metric)==='candidate_only').map(metric=>metric.id));
  if(identity.email)lines.push(`Email: ${identity.email}`,'');
  for(const section of SECTIONS) {
    const title=section.replaceAll('_',' ');const records=master[section]||[];
    if(records.length) full.push(`## ${title}`,'');
    const projected=records.filter(record=>preview||state(record)==='confirmed').map(record=>writerProjection(record,withheldMetricIds)).filter(Boolean);
    if(projected.length)lines.push(`## ${title}`,'');
    for(const record of records) {
      full.push(`### ${record.name||record.title||record.id} [${record.id}]`,'',...Object.entries(record).filter(([key])=>key!=='id').map(([key,value])=>`- ${key.replaceAll('_',' ')}: ${valueText(value)}`),'');
    }
    for(const record of projected) {
      if(record.approved_wording) {lines.push(record.approved_wording,'');continue;}
      lines.push(`### ${record.name||record.title||record.definition||record.id} [${record.id}]`,'');
      for(const [key,value] of Object.entries(record)) {
        if(['id','name','title','metric_ids'].includes(key)) continue;
        if(key==='employer') {
          const name=employerDisplayName({employer:value});if(name)lines.push(`- Employer: ${name}`);
          for(const [field,detail] of Object.entries(value)) if(!['name','approved_display_name'].includes(field)) lines.push(`- Employer ${field.replaceAll('_',' ')}: ${valueText(detail)}`);
        } else lines.push(`- ${key.replaceAll('_',' ')}: ${valueText(value)}`);
      }
      lines.push('');
    }
  }
  full.push('## Complete preserved source extraction','');
  for(const source of master.sources||[]) {
    full.push(`### ${source.original_name} [${source.id}]`,'',`Original: ${source.original_path}; SHA-256: ${source.sha256}. Extraction: ${source.extraction.state}. Factual inclusion: ${state(source)}.`,'');
    if(source.extraction.text_path) {try {full.push(read(root,source.extraction.text_path),'');}catch(error){full.push(`UNREADABLE EXTRACTION: ${error.message}`,'');}}
    else full.push(`EXTRACTION NEEDED: ${source.extraction.reason||'unreadable source'}`,'');
  }
  return {fullMarkdown:full.join('\n')+'\n',writerMarkdown:lines.join('\n')+'\n'};
}
export function reviewMasterResume(root) {
  return withLock(root,()=>{
    const master=loadMasterResume(root);const ledger=ledgerRead(root);const analysis=analyze(root,master,ledger);const projection=views(root,master,{preview:true});
    const oldQuestions=new Map(ledger.questions.map(question=>[question.id,question]));
    ledger.questions=analysis.questions.map(question=>({...oldQuestions.get(question.id),...question}));ledger.coverage=analysis.coverage;ledger.revision+=1;
    ledger.review={at:now(),master_revision:master.metadata.revision,master_hash:masterHash(root),full_view_hash:hash(projection.fullMarkdown),writer_preview_hash:hash(projection.writerMarkdown),ledger_review_revision:ledger.revision,decision_hash:intakeDecisionHash(ledger),questions:analysis.questions.map(question=>question.id)};
    atomic(root,'data/master-resume.full.md',projection.fullMarkdown);atomic(root,'data/master-resume.writer-preview.md',projection.writerMarkdown);jsonWrite(root,'data/intake.json',ledger);
    return {master,...analysis,...projection,review:ledger.review};
  });
}
export function answerIntakeQuestion(root, questionId, answer) {
  return withLock(root,()=>{
    const master=loadMasterResume(root);const ledger=ledgerRead(root);
    const question=ledger.questions.find(item=>item.id===questionId);if(!question) throw new Error('Unknown question; run review/questions first.');
    const status=answer?.status||'answered';if(!['answered','unknown','not_applicable','declined'].includes(status)) throw new Error('Answer status must be answered, unknown, not_applicable or declined.');
    if(status==='answered'&&!known(answer.text)) throw new Error('An answered question requires the candidate\'s text.');
    const record={id:`answer-${randomUUID()}`,question_id:questionId,status,text:answer.text||'',at:now(),source:'candidate_statement',confirmation:'candidate_supplied'};
    ledger.answers.push(record);question.status='answered';question.answer_id=record.id;ledgerInvalidate(ledger,'Candidate intake answer or correction requires renewed factual review',master.metadata.revision);
    jsonWrite(root,'data/intake.json',ledger);return record;
  });
}
export function renderMasterResume(root,{reconcile=false}={}) {
  return withLock(root,()=>{
    const master=loadMasterResume(root);const ledger=ledgerRead(root);const projection=views(root,master);
    if(has(root,'cv.md')&&read(root,'cv.md')!==projection.writerMarkdown&&!reconcile) throw new Error('cv.md divergence requires explicit reconciliation; original content will be preserved.');
    if(has(root,'cv.md')&&read(root,'cv.md')!==projection.writerMarkdown) {
      const text=read(root,'cv.md');atomic(root,`inputs/master-sources/manual-view-${hash(text)}.md`,text);
      ledgerInvalidate(ledger,'Manual writer view reconciled; review and candidate confirmation required',master.metadata.revision);
    }
    atomic(root,'cv.md',projection.writerMarkdown);atomic(root,'data/master-resume.full.md',projection.fullMarkdown);jsonWrite(root,'data/intake.json',ledger);return projection;
  });
}
export function confirmMasterResume(root,{candidateConfirmed=false,statement='',reconcile=false}={}) {
  if(candidateConfirmed!==true||!known(statement)) throw new Error('Explicit candidate confirmation and a candidate statement are required.');
  return withLock(root,()=>{
    const master=loadMasterResume(root);const ledger=ledgerRead(root);const analysis=analyze(root,master,ledger);
    if(analysis.errors.length) throw new Error(analysis.errors.join('\n'));
    const preview=views(root,master,{preview:true});
    if(!ledger.review||ledger.review.master_hash!==masterHash(root)||ledger.review.master_revision!==master.metadata.revision||ledger.review.full_view_hash!==hash(preview.fullMarkdown)||ledger.review.writer_preview_hash!==hash(preview.writerMarkdown)||ledger.review.decision_hash!==intakeDecisionHash(ledger)) throw new Error('Current master and intake decisions require review before explicit candidate confirmation.');
    const oldView=has(root,'cv.md')?read(root,'cv.md'):null;
    if(oldView!==null) {
      const previous=views(root,master).writerMarkdown;
      const matchesPrevious=ledger.accepted&&hash(oldView)===ledger.accepted.view_hash;
      const lastAcceptance=ledger.history.filter(item=>item.kind==='previous_acceptance').at(-1);
      const preservedPrevious=lastAcceptance&&hash(oldView)===lastAcceptance.view_hash;
      if(oldView!==previous&&!matchesPrevious&&!preservedPrevious&&!reconcile) throw new Error('cv.md divergence requires explicit reconciliation before confirmation.');
      if(oldView!==previous&&!matchesPrevious&&!preservedPrevious) atomic(root,`inputs/master-sources/manual-view-${hash(oldView)}.md`,oldView);
    }
    historySave(root,master);const confirmationId=`confirmation-${randomUUID()}`;master.metadata.revision+=1;
    visit(master,value=>{if(value.confirmation&&active(value)) value.confirmation={state:'confirmed',revision:master.metadata.revision,reference:confirmationId};});
    masterWrite(root,master);const projection=views(root,master);atomic(root,'cv.md',projection.writerMarkdown);atomic(root,'data/master-resume.full.md',projection.fullMarkdown);
    ledger.revision+=1;ledger.coverage=analysis.coverage;ledger.authority='structured';
    ledger.history.push({kind:'candidate_confirmation',id:confirmationId,at:now(),statement,master_revision:master.metadata.revision,reviewed_master_hash:ledger.review.master_hash});
    ledger.accepted={confirmation_id:confirmationId,at:now(),master_revision:master.metadata.revision,master_hash:masterHash(root),view_hash:hash(projection.writerMarkdown),full_view_hash:hash(projection.fullMarkdown),ledger_revision:ledger.revision,decision_hash:intakeDecisionHash(ledger)};
    jsonWrite(root,'data/intake.json',ledger);return getMasterResumeStatus(root);
  });
}
export function getMasterResumeStatus(root) {
  const errors=[];const warnings=[];
  try {
    const intakeLock=privatePath(root,'data/master-resume.lock');
    if(existsSync(intakeLock)&&!ownedIntakeLocks.has(intakeLock)) return {ready:false,mode:'structured',reviewed:false,errors:['Master intake is busy; current facts are being revised or its lock needs explicit recovery.'],warnings:[],acceptedRevision:null};
    const structured=has(root,'master-resume.yml');const selected=has(root,'workspace.json');
    if(!structured&&!selected) return {ready:true,mode:'legacy',reviewed:false,errors:[],warnings:['Legacy cv.md remains the factual authority; comprehensive intake is unreviewed. Offer an explicit reviewed import.'],acceptedRevision:null};
    if(!structured) return {ready:false,mode:'structured',reviewed:false,errors:['Structured workspace is missing master-resume.yml. Request the comprehensive master resume first.'],warnings:[],acceptedRevision:null};
    if(!has(root,'data/intake.json')) return {ready:false,mode:'structured',reviewed:false,errors:['Authoritative data/intake.json is missing.'],warnings:[],acceptedRevision:null};
    const master=loadMasterResume(root);const ledger=ledgerRead(root);const validation=validateMasterResume(master);
    if(!selected&&ledger.authority==='legacy'&&!ledger.history.some(item=>item.kind==='candidate_confirmation')&&!recordList(master).some(({record})=>state(record)==='confirmed')) return {ready:true,mode:'legacy',reviewed:false,errors:[],warnings:['Legacy cv.md remains authoritative until explicit reviewed adoption. Proposed master intake is incomplete.'],acceptedRevision:null,intakePending:true};
    if(!validation.valid) return {ready:false,mode:'structured',reviewed:false,errors:validation.errors,warnings:validation.warnings,acceptedRevision:null};
    const analysis=analyze(root,master,ledger);errors.push(...analysis.errors);warnings.push(...analysis.warnings);const accepted=ledger.accepted;
    if(!accepted) errors.push('Candidate has not confirmed the current factual master.');
    else {
      if(accepted.decision_hash!==intakeDecisionHash(ledger)) errors.push('Accepted intake decisions are stale or changed; review and reconfirm.');
      if(accepted.master_revision!==master.metadata.revision||accepted.master_hash!==masterHash(root)) errors.push('Accepted master revision/hash is stale or mismatched.');
      const confirmation=ledger.history.find(item=>item.kind==='candidate_confirmation'&&item.id===accepted.confirmation_id);
      if(!confirmation||confirmation.master_revision!==accepted.master_revision) errors.push('Accepted intake lacks matching candidate confirmation history.');
      const projection=views(root,master);
      if(!has(root,'cv.md')||hash(read(root,'cv.md'))!==accepted.view_hash||hash(projection.writerMarkdown)!==accepted.view_hash) errors.push('Generated cv.md hash diverges from the accepted factual view; reconcile and reconfirm.');
      if(!has(root,'data/master-resume.full.md')||hash(read(root,'data/master-resume.full.md'))!==accepted.full_view_hash||hash(projection.fullMarkdown)!==accepted.full_view_hash) errors.push('Full private master view diverges from accepted review.');
      for(const {record} of recordList(master)) if(active(record)&&state(record)!=='confirmed') errors.push(`${record.id}: unconfirmed factual record after acceptance.`);
      for(const source of master.sources) if(!['confirmed','excluded','superseded'].includes(state(source))) errors.push(`${source.id}: source remains unconfirmed.`);
    }
    return {ready:errors.length===0,mode:'structured',reviewed:Boolean(accepted),errors:[...new Set(errors)],warnings:[...new Set(warnings)],revision:master.metadata.revision,masterHash:masterHash(root),viewHash:has(root,'cv.md')?hash(read(root,'cv.md')):null,acceptedRevision:accepted?.master_revision??null,acceptedHash:accepted?.master_hash??null,intakeRevision:ledger.revision,completeness:{questions:analysis.questions,coverage:analysis.coverage,conflicts:ledger.conflicts,accepted:accepted||null}};
  } catch(error) {return {ready:false,mode:'structured',reviewed:false,errors:[error.message],warnings,acceptedRevision:null};}
}

/** Attach a manually verified complete extraction without changing preserved original bytes. */
export function attachMasterResumeExtraction(root,sourceId,textPath,{candidateVerified=false,note=''}={}) {
  if(candidateVerified!==true||!known(note)) throw new Error('Explicit candidate verification of every original page/table and a review note are required.');
  return withLock(root,()=>{
    const master=loadMasterResume(root);const ledger=ledgerRead(root);const source=master.sources.find(item=>item.id===sourceId);
    if(!source) throw new Error('Unknown source ID.');
    const extraction=extractionFor(resolve(textPath),'.txt');if(extraction.state!=='extracted'||!extraction.text.trim()) throw new Error('Verified extraction must be readable, nonempty UTF-8 text.');
    historySave(root,master);master.metadata.revision+=1;
    const path=`inputs/master-sources/${source.id}.verified-${hash(extraction.text)}.txt`;atomic(root,path,extraction.text);
    source.extraction={state:'extracted',method:'candidate-verified-full-extraction',text_path:path,text_sha256:hash(extraction.text),confidence:'candidate_verified_extraction',locators:paragraphLocators(extraction.text)};
    source.confirmation={state:'draft',revision:master.metadata.revision};
    ledger.history.push({kind:'extraction_correction',source_id:sourceId,at:now(),note,original_sha256:source.sha256,master_revision:master.metadata.revision});
    ledgerInvalidate(ledger,'Verified source extraction supplied; factual review is required',master.metadata.revision);
    masterWrite(root,master);jsonWrite(root,'data/intake.json',ledger);return {source,status:getMasterResumeStatus(root)};
  });
}
export function recordIntakeConflict(root,conflict) {
  return withLock(root,()=>{
    const master=loadMasterResume(root);const ledger=ledgerRead(root);
    if(!known(conflict?.id)||!known(conflict.field)||!Array.isArray(conflict.values)||conflict.values.length<2) throw new Error('A conflict requires a stable ID, field and at least two source values.');
    if(ledger.conflicts.some(item=>item.id===conflict.id)) throw new Error('Conflict ID already exists; corrections must retain its history.');
    const record={...clone(conflict),status:'unresolved',created_at:now()};ledger.conflicts.push(record);
    ledger.questions.push({id:`conflict:${record.id}`,kind:'conflict',record_id:record.record_id,field:record.field,status:'asked',blocking:true,prompt:`Which value for ${record.field} is accurate? ${record.values.map(valueText).join(' / ')}`,reason:record.reason||'Conflicting factual sources'});
    ledgerInvalidate(ledger,'New unresolved factual conflict',master.metadata.revision);jsonWrite(root,'data/intake.json',ledger);return record;
  });
}
export function resolveIntakeConflict(root,conflictId,{candidateConfirmed=false,text=''}={}) {
  if(candidateConfirmed!==true||!known(text)) throw new Error('A conflict resolution needs explicit candidate confirmation and the candidate correction.');
  return withLock(root,()=>{
    const master=loadMasterResume(root);const ledger=ledgerRead(root);const conflict=ledger.conflicts.find(item=>item.id===conflictId);
    if(!conflict) throw new Error('Unknown conflict ID.');
    const answer={id:`answer-${randomUUID()}`,question_id:`conflict:${conflictId}`,status:'answered',text,at:now(),source:'candidate_statement',confirmation:'candidate_supplied'};ledger.answers.push(answer);
    conflict.status='resolved';conflict.resolution={answer_id:answer.id,at:now(),text};
    const question=ledger.questions.find(item=>item.id===answer.question_id);if(question) {question.status='resolved';question.answer_id=answer.id;}
    ledgerInvalidate(ledger,'Candidate resolved conflicting facts; update inventory and review before confirmation',master.metadata.revision);
    jsonWrite(root,'data/intake.json',ledger);return conflict;
  });
}
export function excludeMasterResumeSource(root,sourceId,{candidateConfirmed=false,reason=''}={}) {
  if(candidateConfirmed!==true||!known(reason)) throw new Error('Source exclusion requires explicit candidate confirmation and a reason.');
  return withLock(root,()=>{
    const master=loadMasterResume(root);const ledger=ledgerRead(root);const source=master.sources.find(item=>item.id===sourceId);if(!source)throw new Error('Unknown source ID.');
    historySave(root,master);master.metadata.revision+=1;source.confirmation={state:'excluded',revision:master.metadata.revision,note:reason};
    ledger.history.push({kind:'source_exclusion',source_id:sourceId,at:now(),reason,original_sha256:source.sha256});ledgerInvalidate(ledger,'Candidate excluded a source; recheck remaining factual provenance',master.metadata.revision);
    masterWrite(root,master);jsonWrite(root,'data/intake.json',ledger);return {source,status:getMasterResumeStatus(root)};
  });
}
