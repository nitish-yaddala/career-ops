import fs from 'node:fs';
import path from 'node:path';
import {fileHash} from './workspace-state.mjs';
export function inspectPolicyDependencies(engineRoot){
  const root=path.join(engineRoot,'skills','resume'),edges=[];
  if(!fs.existsSync(root))return {status:'incomplete',missing:['skills/resume/'],references:[]};
  for(const file of fs.readdirSync(root).filter(name=>name.endsWith('.md'))){
    const content=fs.readFileSync(path.join(root,file),'utf8');
    for(const reference of new Set(content.match(/references\/[A-Za-z0-9_./-]+\.md/g)||[])){
      const safe=!reference.split('/').includes('..'),target=path.join(root,reference);
      let available=safe&&fs.existsSync(target)&&fs.lstatSync(target).isFile()&&!fs.lstatSync(target).isSymbolicLink();
      if(available){const relative=path.relative(fs.realpathSync(root),fs.realpathSync(target));available=relative!== '..'&&!relative.startsWith('..'+path.sep)&&!path.isAbsolute(relative);}
      edges.push({from:'skills/resume/'+file,reference,available,sha256:available?fileHash(target):null});
    }
  }
  const missing=[...new Set(edges.filter(edge=>!edge.available).map(edge=>edge.reference))].sort();
  return {status:missing.length?'incomplete_inherited_references':'complete',missing,references:edges};
}
