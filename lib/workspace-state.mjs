import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import os from 'node:os';
import {assertWorkspacePath} from './workspace-context.mjs';

export function fileHash(file) {
  if(!fs.existsSync(file))return null;
  return crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex');
}
export function objectHash(value) {return crypto.createHash('sha256').update(JSON.stringify(value)).digest('hex');}
export function atomicJson(root,relative,value) {
  const target=assertWorkspacePath(root,path.resolve(root,relative));
  fs.mkdirSync(path.dirname(target),{recursive:true});
  const temp=assertWorkspacePath(root,target+'.'+crypto.randomUUID()+'.tmp');
  let fd;
  try {
    fd=fs.openSync(temp,'wx',0o600);fs.writeFileSync(fd,JSON.stringify(value,null,2)+'\n');fs.fsyncSync(fd);fs.closeSync(fd);fd=undefined;
    fs.renameSync(temp,target);
  } finally {if(fd!==undefined)fs.closeSync(fd);if(fs.existsSync(temp))fs.unlinkSync(temp);}
  return target;
}
export function readJson(root,relative) {return JSON.parse(fs.readFileSync(assertWorkspacePath(root,path.resolve(root,relative)),'utf8'));}
export function assertRunIdentity(run,context,id) {
  if(run.schema_version&&run.schema_version!==1)throw new Error('Unsupported run schema.');
  if(run.profile_id!==context.profileId)throw new Error('Run belongs to a different profile.');
  if(run.run_id!==id)throw new Error('Run ID mismatch.');
}
export function acquireWorkspaceLock(context,{token=process.env.CAREER_OPS_LOCK_TOKEN}={}) {
  const root=context.workspaceRoot;
  const lockPath=assertWorkspacePath(root,path.join(root,'data','.career-ops.lock'));
  fs.mkdirSync(path.dirname(lockPath),{recursive:true});
  if(fs.existsSync(lockPath)) {
    const existing=JSON.parse(fs.readFileSync(lockPath,'utf8'));
    if(token&&existing.token===token&&existing.profile_id===context.profileId)return {token,release(){}};
    throw new Error('Profile workspace is busy. Inspect its lock and recover explicitly if the owner was interrupted.');
  }
  const ownToken=crypto.randomUUID();
  let fd;
  try {fd=fs.openSync(lockPath,'wx',0o600);}catch(e){if(e.code==='EEXIST')throw new Error('Profile workspace is busy.');throw e;}
  try {fs.writeFileSync(fd,JSON.stringify({token:ownToken,profile_id:context.profileId,pid:process.pid,host:os.hostname(),created_at:new Date().toISOString()}));}
  finally{fs.closeSync(fd);}
  return {token:ownToken,release(){
    if(fs.existsSync(lockPath)) {const saved=JSON.parse(fs.readFileSync(lockPath,'utf8'));if(saved.token===ownToken)fs.unlinkSync(lockPath);}
  }};
}
