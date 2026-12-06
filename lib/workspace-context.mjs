import fs from 'node:fs';
import path from 'node:path';

const INTERNAL_KEYS = ['CAREER_OPS_PROFILE_ID','CAREER_OPS_ENGINE_ROOT','CAREER_OPS_WORKSPACE_ROOT'];
const RESERVED = /^(con|prn|aux|nul|com[1-9]|lpt[1-9])$/i;

export function validateProfileId(id) {
  if(typeof id!=='string'|| !/^[a-z0-9][a-z0-9_-]{0,63}$/.test(id)||RESERVED.test(id)) {
    throw new Error('Invalid profile ID: use 1-64 lowercase letters, digits, hyphens or underscores.');
  }
  return id;
}

function inside(root,target) {
  const rel=path.relative(root,target);
  return rel==='' || (!rel.startsWith('..'+path.sep)&&rel!=='..'&&!path.isAbsolute(rel));
}

export function assertWorkspacePath(root,target) {
  const base=path.resolve(root), full=path.resolve(target);
  if(!inside(base,full)) throw new Error('Workspace path must stay inside its selected root.');
  let current=base;
  const segments=path.relative(base,full).split(path.sep).filter(Boolean);
  for(const part of ['',...segments]) {
    if(part)current=path.join(current,part);
    if(fs.existsSync(current)) {
      const actual=fs.realpathSync(current);
      if(!inside(fs.realpathSync(base),actual))throw new Error('Workspace symlink escapes its selected root.');
    } else {
      try {if(fs.lstatSync(current).isSymbolicLink())throw new Error('Workspace path has an unresolved symlink.');}
      catch(error){if(error.code!=='ENOENT')throw error;}
    }
  }
  return full;
}

export function profileDirectory(engineRoot,id) {
  const root=fs.realpathSync(path.resolve(engineRoot));
  const profile=path.join(root,'profiles',validateProfileId(id));
  for(const directory of [path.join(root,'profiles'),profile]){
    try{if(fs.lstatSync(directory).isSymbolicLink())throw new Error('Profile directories cannot be symlinks or junctions.');}
    catch(error){if(error.code!=='ENOENT')throw error;}
  }
  return assertWorkspacePath(root,profile);
}

export function resolveWorkspaceContext(engineRoot,{argv=process.argv.slice(2),env=process.env,requireProfile=false}={}) {
  const engine=fs.realpathSync(path.resolve(engineRoot));
  let explicit=null;
  const args=[];
  for(let i=0;i<argv.length;i++) {
    const arg=argv[i];
    if(arg==='--profile'||arg.startsWith('--profile=')) {
      if(explicit!==null)throw new Error('--profile may be specified only once (duplicate selector).');
      explicit=arg==='--profile'?argv[++i]:arg.slice(10);
      validateProfileId(explicit);
    } else args.push(arg);
  }
  const present=INTERNAL_KEYS.filter(key=>env[key]);
  if(present.length&&present.length!==INTERNAL_KEYS.length)throw new Error('Incomplete internal profile context.');
  if(present.length&&path.resolve(env.CAREER_OPS_ENGINE_ROOT)!==engine)throw new Error('Conflicting engine root in profile context.');
  if(explicit&&env.CAREER_OPS_PROFILE_ID&&explicit!==env.CAREER_OPS_PROFILE_ID)throw new Error('Conflicting explicit and inherited profile selectors.');
  const id=explicit||env.CAREER_OPS_PROFILE_ID;
  if(!id) {
    if(requireProfile)throw new Error('An explicit --profile <id> is required.');
    return {engineRoot:engine,workspaceRoot:engine,profileId:null,legacy:true,args};
  }
  const workspace=profileDirectory(engine,id);
  if(present.length&&path.resolve(env.CAREER_OPS_WORKSPACE_ROOT)!==workspace)throw new Error('Conflicting workspace root in profile context.');
  const marker=assertWorkspacePath(engine,path.join(workspace,'workspace.json'));
  if(!fs.existsSync(marker))throw new Error(`Unknown profile '${id}': workspace does not exist.`);
  let metadata;try {metadata=JSON.parse(fs.readFileSync(marker,'utf8'));}catch{throw new Error('Invalid profile workspace manifest.');}
  if(metadata.schema_version!==1||metadata.profile_id!==id)throw new Error('Profile workspace manifest identity mismatch.');
  return {engineRoot:engine,workspaceRoot:fs.realpathSync(workspace),profileId:id,legacy:false,args};
}

export function workspaceEnvironment(context,overrides={}) {
  if(INTERNAL_KEYS.some(key=>Object.hasOwn(overrides,key)))throw new Error('Cannot override internal profile context.');
  if(context.legacy)return {...overrides};
  return {...overrides,CAREER_OPS_PROFILE_ID:context.profileId,CAREER_OPS_ENGINE_ROOT:context.engineRoot,CAREER_OPS_WORKSPACE_ROOT:context.workspaceRoot};
}

export function listProfiles(engineRoot) {
  const root=path.resolve(engineRoot), directory=path.join(root,'profiles');
  if(!fs.existsSync(directory))return [];
  assertWorkspacePath(root,directory);
  return fs.readdirSync(directory,{withFileTypes:true}).filter(e=>e.isDirectory()&&!e.isSymbolicLink()).map(e=>e.name).filter(id=>{
    try {resolveWorkspaceContext(root,{argv:['--profile',id],env:{}});return true;}catch{return false;}
  }).sort();
}

export function createProfile(engineRoot,id,{preset='general'}={}) {
  const root=profileDirectory(engineRoot,id);
  if(fs.existsSync(root))throw new Error('Profile already exists; creation never overwrites a workspace.');
  if(!['general','security'].includes(preset))throw new Error('Preset must be general or security.');
  return (async()=>{
    fs.mkdirSync(root,{recursive:true});
    fs.writeFileSync(path.join(root,'workspace.json'),JSON.stringify({schema_version:1,profile_id:id,created_at:new Date().toISOString()},null,2)+'\n',{flag:'wx'});
    const {initializeOnboarding}=await import('../onboard.mjs');
    initializeOnboarding({preset},root,path.resolve(engineRoot));
    const {initializeMasterResume}=await import('./master-resume.mjs');
    initializeMasterResume(root);
    return {profileId:id,workspaceRoot:root,preset,status:'needs_candidate_input',next:'Provide your comprehensive master resume and confirm your preferences.'};
  })();
}
