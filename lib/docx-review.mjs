import fs from 'node:fs';
import path from 'node:path';
import {assertWorkspacePath} from './workspace-context.mjs';
import {fileHash} from './workspace-state.mjs';

// An explicitly identified independent reviewer supplies layout evidence when
// the candidate requests DOCX without PDF. This is declared review, not telemetry.
export function validateDocxReview(context,role,config,runId){
  const dir=assertWorkspacePath(context.workspaceRoot,path.resolve(context.workspaceRoot,role.directory));
  const file=assertWorkspacePath(context.workspaceRoot,path.join(dir,'docx-visual-review.json'));
  if(!fs.existsSync(file))throw new Error('Independent DOCX visual review is required.');
  const review=JSON.parse(fs.readFileSync(file,'utf8'));
  if(review.schema_version!==1||review.profile_id!==context.profileId||review.run_id!==runId||review.role_id!==role.id)throw new Error('DOCX review identity does not match this profile, run and role.');
  if(!['human','independent_agent'].includes(review.reviewer?.kind)||typeof review.reviewer.id!=='string'||review.reviewer.id.trim().length<3)throw new Error('DOCX review requires an identified independent reviewer.');
  if(!Number.isFinite(Date.parse(review.reviewed_at))||typeof review.notes!=='string'||review.notes.trim().length<20)throw new Error('DOCX review needs dated, substantive review notes.');
  for(const check of ['layout','readability','section_order','header','no_clipping','source_integrity'])if(review.checks?.[check]!==true)throw new Error(`Independent DOCX ${check} check did not pass.`);
  const docs=fs.readdirSync(dir).filter(name=>name.endsWith('-Resume.docx')||(config.artifacts.cover_letter&&name.endsWith('-Cover-Letter.docx')));
  if(!docs.some(name=>name.endsWith('-Resume.docx'))||(config.artifacts.cover_letter&&!docs.some(name=>name.endsWith('-Cover-Letter.docx'))))throw new Error('Requested DOCX artifacts are missing.');
  for(const name of docs){
    if(review.artifact_hashes?.[name]!==fileHash(assertWorkspacePath(dir,path.join(dir,name))))throw new Error('DOCX artifact changed after independent review.');
    const pages=review.page_counts?.[name];if(!Number.isInteger(pages)||pages<1)throw new Error('DOCX review must record actual pagination for every artifact.');
    if(name.endsWith('-Cover-Letter.docx')&&pages>1)throw new Error('A cover letter must fit on one page under canonical policy.');
    if(name.endsWith('-Resume.docx')&&(role.role_type==='CONTRACT'?(pages<3||pages>6):pages>2))throw new Error('DOCX pagination violates the canonical role page limit.');
  }
  for(const name of ['resume.md',...(config.artifacts.cover_letter?['cover-letter.md']:[])])if(review.source_hashes?.[name]!==fileHash(assertWorkspacePath(dir,path.join(dir,name))))throw new Error('DOCX source changed after independent review.');
  if(!Array.isArray(review.evidence_refs)||!review.evidence_refs.length||!review.evidence_refs.every(ref=>typeof ref==='string'&&fs.existsSync(assertWorkspacePath(context.workspaceRoot,path.resolve(context.workspaceRoot,ref)))))throw new Error('DOCX review needs inspectable local artifact or preview evidence.');
  return {path:path.relative(context.workspaceRoot,file).replaceAll('\\','/'),sha256:fileHash(file),reviewer:review.reviewer,mode:'independent_docx_review'};
}
