import {appendFileSync,openSync,fstatSync,readSync,closeSync} from 'node:fs';

// Callers retain their workspace/path validation and writer locks.
// Consumers split on LF. Preserve lone CR bytes and complete them with LF as needed.
// This supplies a missing record boundary; it adds no concurrency guarantee.
export function appendScanHistory(file,records,options='utf8') {
  if(typeof records!=='string'&&!Buffer.isBuffer(records))throw new TypeError('History records must be text or a Buffer.');
  if(records.length===0)return;
  const first=typeof records==='string'?records.charCodeAt(0):records[0];
  const second=typeof records==='string'?records.charCodeAt(1):records[1];
  const leadingLf=first===10||(first===13&&second===10);
  let separator=false,descriptor;
  try {
    descriptor=openSync(file,'r');
    const size=fstatSync(descriptor).size;
    if(size>0&&!leadingLf){
      const last=Buffer.alloc(1);readSync(descriptor,last,0,1,size-1);
      separator=last[0]!==10;
    }
  } catch(error) {
    if(error.code!=='ENOENT')throw error;
  } finally {
    if(descriptor!==undefined)closeSync(descriptor);
  }
  const payload=!separator?records:typeof records==='string'?'\n'+records:Buffer.concat([Buffer.from('\n'),records]);
  appendFileSync(file,payload,options);
}
