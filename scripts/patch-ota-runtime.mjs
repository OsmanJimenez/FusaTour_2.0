import {spawnSync} from 'node:child_process';
if(process.env.PHOTOLAYRA_OTA_ENABLED==='true') {
 const restore=spawnSync(process.execPath,['scripts/patch-fusatour-ota-pack.mjs','--restore'],{stdio:'inherit',env:process.env});
 if(restore.status!==0)throw Error('FusaTour pack patch restore failed');
 const r=spawnSync(process.execPath,['.ota-runtime/generated/scripts/patch-capgo-local.mjs'],{stdio:'inherit',env:process.env});
 if(r.status!==0)throw Error('Pinned Capgo local policy patch failed');
 const pack=spawnSync(process.execPath,['scripts/patch-fusatour-ota-pack.mjs'],{stdio:'inherit',env:process.env});
 if(pack.status!==0)throw Error('FusaTour immutable media OTA policy patch failed');
}
