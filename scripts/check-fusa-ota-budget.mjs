import {readdir,readFile,lstat} from 'node:fs/promises';
import {join,resolve} from 'node:path';
import {deflateRawSync} from 'node:zlib';
const root=resolve(process.argv[2]??'dist/fusatour-android/browser');
let entries=0, expanded=0, zipEstimate=22, groups={};
async function walk(rel=''){
 for(const e of await readdir(join(root,rel),{withFileTypes:true})){
  const path=rel?rel+'/'+e.name:e.name;
  if(e.isSymbolicLink())throw Error('Unexpected symlink: '+path);
  if(e.isDirectory()){await walk(path);continue;}
  if(!e.isFile())throw Error('Unexpected file: '+path);
  const bytes=await readFile(join(root,path));const compressed=deflateRawSync(bytes,{level:9}).length;
  const header=76+2*Buffer.byteLength(path,'utf8');
  entries++;expanded+=bytes.length;zipEstimate+=compressed+header;
  const group=path.startsWith('assets/taiga-ui/icons/')?'taiga-ui-icons':path.split('/')[0].includes('.')?'root-code/assets':path.split('/')[0];
  const g=groups[group]??={entries:0,expanded:0,estimatedZip:0};g.entries++;g.expanded+=bytes.length;g.estimatedZip+=compressed+header;
 }
}
await walk();
const encryptedEstimate=Math.floor(zipEstimate/16)*16+16;
console.log(JSON.stringify({entries,expanded,estimatedEncrypted:encryptedEstimate,groups},null,2));
// Diagnostic only for a normal native build; production OTA must also validate actual shared-toolkit ZIP bytes.
if(process.env.PHOTOLAYRA_OTA_ENABLED==='true'&&(entries>512||expanded>64*1024*1024||encryptedEstimate>10*1024*1024))throw Error('OTA web root exceeds bounds. Do not relax limits; audit icon/shipping assets.');
