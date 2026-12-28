// Apply a product-only pack policy AFTER the pinned shared Capgo patch.
// Inverse exact-context validation permits repeat sync without accepting drift.
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import {fileURLToPath} from 'node:url';
const here=path.dirname(fileURLToPath(import.meta.url));
const dir=path.resolve('node_modules/@capgo/capacitor-updater/android/src/main/java/ee/forgr/capacitor_updater');
const rootMeta=JSON.parse(fs.readFileSync(path.resolve('node_modules/@capgo/capacitor-updater/package.json'),'utf8'));
if(rootMeta.name!=='@capgo/capacitor-updater'||rootMeta.version!=='9.1.9')throw Error('Unexpected Capgo package');
const hash=s=>crypto.createHash('sha256').update(s).digest('hex');
const pristine='a981533e33d0b0dd41bbbcd47838177c5e77676ee1ecb77852d9949e1b175f73';
const hardened='e6acb9732aec7588efde97250896fe8bdd8757621cd79ddad05be8b9fe8e4a9d';
const base='b7a9f9947acdb93f9a0aa30843f72a3fcdc2dd8e2b0c7c0aa2bb84a6046779ee';
const policyPath=path.join(dir,'FusaTourOtaPackPolicy.java'),target=path.join(dir,'CapgoUpdater.java');
const policy=fs.readFileSync(path.join(here,'FusaTourOtaPackPolicy.java'),'utf8');
if(hash(policy)!=='bf9f274a5d565a56168e751caae4cd5f75d97995538ffbe3d9876b2bf258d805')throw Error('FusaTour pack policy source hash drift');
const before='                if(this.photoLayraLocalOnly) PhotoLayraLocalPolicy.validateArchive(downloaded);';
const after=`                if(this.photoLayraLocalOnly) {
                    PhotoLayraLocalPolicy.validateArchive(downloaded);
                    try(java.io.InputStream pack=this.context().getApplicationContext().getAssets().open("fusatour-media/manifest.json");
                        java.io.InputStream icons=this.context().getApplicationContext().getAssets().open("fusatour-icons/manifest.json")) {
                        FusaTourOtaPackPolicy.validateArchive(downloaded,pack,icons);
                    }
                }`;
const exact=(s,from,to)=>{if(s.split(from).length!==2)throw Error('FusaTour exact Capgo anchor drift');return s.replace(from,to);};
const source=fs.readFileSync(target,'utf8');
const mode=process.argv[2]??'';
if(!['','--restore'].includes(mode)||process.argv.length>3)throw Error('Unknown FusaTour patch mode');
if(source.includes(after)){
 if(hash(exact(source,after,before))!==base||!fs.existsSync(policyPath)||fs.readFileSync(policyPath,'utf8')!==policy)throw Error('FusaTour Capgo patch drift');
 if(mode==='--restore'){fs.writeFileSync(target,exact(source,after,before));fs.unlinkSync(policyPath);}
 else console.log('Exact FusaTour pack policy already present');
}else{
 if(fs.existsSync(policyPath))throw Error('Unexpected extra Capgo policy source');
 if(mode==='--restore'){if(![base,pristine,hardened].includes(hash(source)))throw Error('Capgo source drift before FusaTour sync');}
 else{
  if(hash(source)!==base)throw Error('Shared pinned Capgo patch missing or changed');
  fs.writeFileSync(policyPath,policy,{flag:'wx'});
  fs.writeFileSync(target,exact(source,before,after));
 }
}
