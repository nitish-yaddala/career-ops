import fs from 'node:fs';
import path from 'node:path';
import {profileDirectory,assertWorkspacePath} from './workspace-context.mjs';
import {atomicJson,fileHash} from './workspace-state.mjs';

const PRIVATE_FILES=['cv.md','master-resume.yml','article-digest.md','portals.yml','applications.md','config/profile.yml','config/documents.yml','config/job-scan.yml','config/profile-contact.json','config/work-authorization.md','modes/_profile.md','modes/_scan-profile.md'];
const PRIVATE_DIRECTORIES=['data','inputs','jds','reports','output','applications','interview-prep','batch/tracker-additions'];

export function extractLegacyCompanies(source){
  // Parse the existing static data literal without importing/executing its scanner.
  let clean='',quote=null;
  for(let i=0;i<source.length;i++){
    const char=source[i];
    if(quote){clean+=char;if(char==='\\'){clean+=source[++i]||'';}else if(char===quote)quote=null;continue;}
    if(char==='\''||char==='"'){quote=char;clean+=char;continue;}
    if(char==='/'&&source[i+1]==='/'){while(i<source.length&&source[i]!=='\n')i++;clean+='\n';continue;}
    if(char==='/'&&source[i+1]==='*'){i+=2;while(i<source.length&&!(source[i]==='*'&&source[i+1]==='/'))i++;i++;continue;}
    clean+=char;
  }
  const match=/\bconst\s+COMPANIES\s*=\s*\[/.exec(clean);if(!match)throw new Error('Legacy company inventory declaration was not found.');
  const start=match.index+match[0].length-1;let end=start,depth=0;quote=null;
  for(;end<clean.length;end++){
    const char=clean[end];if(quote){if(char==='\\')end++;else if(char===quote)quote=null;continue;}
    if(char==='\''||char==='"'){quote=char;continue;}if(char==='[')depth++;if(char===']'&&--depth===0)break;
  }
  if(end===clean.length)throw new Error('Legacy company inventory is incomplete.');
  const literal=clean.slice(start,end+1);let json='';
  for(let i=0;i<literal.length;){
    const char=literal[i];
    if(char==='\''||char==='"'){
      const delimiter=char;let value='';i++;let closed=false;
      for(;i<literal.length;i++){
        if(literal[i]===delimiter){i++;closed=true;break;}
        if(literal[i]!=='\\'){value+=literal[i];continue;}
        const escaped=literal[++i],map={n:'\n',r:'\r',t:'\t',b:'\b',f:'\f',v:'\v','0':'\0'};
        if(escaped==='u'||escaped==='x'){const size=escaped==='u'?4:2,hex=literal.slice(i+1,i+1+size);if(!new RegExp(`^[0-9a-f]{${size}}$`,'i').test(hex))throw new Error('Unsupported legacy string escape.');value+=String.fromCharCode(parseInt(hex,16));i+=size;}
        else value+=map[escaped]??escaped;
      }
      if(!closed)throw new Error('Unclosed legacy company string.');json+=JSON.stringify(value);continue;
    }
    const identifier=/^[A-Za-z_$][\w$]*/.exec(literal.slice(i));
    if(identifier){const token=identifier[0];i+=token.length;const tail=literal.slice(i).trimStart();if(tail.startsWith(':'))json+=JSON.stringify(token);else if(['true','false','null'].includes(token))json+=token;else throw new Error('Legacy inventory must be static data, not executable expressions.');continue;}
    if(/[\s\[\]{}:,0-9.+-]/.test(char)){json+=char;i++;continue;}
    throw new Error('Unsupported token in legacy company inventory.');
  }
  const records=JSON.parse(json.replace(/,\s*([}\]])/g,'$1'));
  if(!Array.isArray(records)||records.some(record=>!record||typeof record.label!=='string'||typeof record.ats!=='string'))throw new Error('Legacy company records have unsupported structure.');
  return records;
}
export async function importLegacyProfile(engineRoot,id,{dryRun=false}={}){
  const engine=fs.realpathSync(engineRoot),destination=profileDirectory(engine,id);
  if(fs.existsSync(destination))throw new Error('Legacy import requires a new profile ID; it never overwrites an existing workspace.');
  const files=[];
  function collect(relative){
    const source=assertWorkspacePath(engine,path.join(engine,relative));if(!fs.existsSync(source))return;
    const info=fs.lstatSync(source);if(info.isSymbolicLink())throw new Error('Legacy import refuses symlinks.');
    if(info.isDirectory()){for(const entry of fs.readdirSync(source))collect(path.join(relative,entry));}
    else if(info.isFile())files.push({path:relative.replaceAll('\\','/'),sha256:fileHash(source),size:info.size});
  }
  for(const file of PRIVATE_FILES)collect(file);for(const dir of PRIVATE_DIRECTORIES)collect(dir);
  if(!files.some(f=>f.path==='cv.md'))throw new Error('Legacy master cv.md is missing.');
  const inventorySource=assertWorkspacePath(engine,path.join(engine,'company-careers-scanner.mjs'));
  const inventory=[];
  if(fs.existsSync(inventorySource)){
    const sourceText=fs.readFileSync(inventorySource,'utf8');
    if(/\bconst\s+COMPANIES\s*=\s*\[/.test(sourceText))inventory.push(...extractLegacyCompanies(sourceText));
  }
  const previousInventory=path.join(engine,'config','legacy-company-inventory.json');
  if(fs.existsSync(previousInventory)){
    const previous=JSON.parse(fs.readFileSync(assertWorkspacePath(engine,previousInventory),'utf8'));if(!Array.isArray(previous))throw new Error('Legacy company inventory must be an array.');
    const seen=new Set(inventory.map(record=>JSON.stringify(record)));for(const record of previous)if(!seen.has(JSON.stringify(record))){inventory.push(record);seen.add(JSON.stringify(record));}
  }
  const preview={profile_id:id,operation:'copy_legacy_candidate',source_files:files.length,legacy_companies:inventory.length,bytes:files.reduce((n,f)=>n+f.size,0),originals_preserved:true,requires_master_review:true,dry_run:dryRun};
  if(dryRun)return preview;
  fs.mkdirSync(destination,{recursive:true});atomicJson(destination,'workspace.json',{schema_version:1,profile_id:id,created_at:new Date().toISOString(),legacy_import:true});
  for(const file of files){
    // Preserve old structured facts/acceptance as originals, not a second active
    // completeness authority for the new profile identity.
    const targetPath=['master-resume.yml','data/intake.json'].includes(file.path)?path.join('inputs','legacy-state',file.path):file.path;
    file.target=targetPath.replaceAll('\\','/');
    const source=assertWorkspacePath(engine,path.join(engine,file.path)),target=assertWorkspacePath(destination,path.join(destination,targetPath));
    if(fileHash(source)!==file.sha256)throw new Error('Legacy source changed during import; originals were preserved.');
    fs.mkdirSync(path.dirname(target),{recursive:true});fs.copyFileSync(source,target,fs.constants.COPYFILE_EXCL);
    if(fileHash(target)!==file.sha256)throw new Error('Legacy copy checksum mismatch.');
  }
  const canonicalTracker=path.join(destination,'data','applications.md');
  if(!fs.existsSync(canonicalTracker)&&files.some(file=>file.path==='applications.md')){
    fs.mkdirSync(path.dirname(canonicalTracker),{recursive:true});fs.copyFileSync(path.join(destination,'applications.md'),canonicalTracker,fs.constants.COPYFILE_EXCL);
  }
  const {initializeOnboarding}=await import('../onboard.mjs');initializeOnboarding({preset:'general'},destination,engine);
  const {initializeMasterResume}=await import('./master-resume.mjs');initializeMasterResume(destination);
  if(inventory.length)atomicJson(destination,'config/legacy-company-inventory.json',inventory);
  atomicJson(destination,'data/legacy-import.json',{...preview,completed_at:new Date().toISOString(),files});
  return {...preview,status:'copied_needs_review'};
}
