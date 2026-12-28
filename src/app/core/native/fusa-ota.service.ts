import { isPlatformBrowser } from '@angular/common';
import { Injectable, PLATFORM_ID, inject, signal } from '@angular/core';
import { Router } from '@angular/router';
import { Capacitor, registerPlugin } from '@capacitor/core';
import { Catalogue } from '../models/catalogue';
import { PreferencesService } from '../services/preferences.service';
import { imageUrl } from '../utils/image-url';
import { getCurrentModal, isHomeRoute } from './android-back';
import { FusaNativeSession, safeTourRestart } from './fusa-ota-session';
interface Status {enabled:boolean;pending:boolean;revision:number;scheduledRevision?:number;activationRequested?:boolean;reason?:string;quarantined?:boolean}
interface Offer {available:true;version:string;revision:number;bytes:number;token:string}
interface NativeOta{
 status():Promise<Status>;check():Promise<Offer|{available:false;reason?:string}>;
 downloadAndSchedule(o:{revision:number;token:string}):Promise<{scheduled:boolean;revision:number}>;
 activate():Promise<{activated:boolean;revision:number}>;
}
const native=registerPlugin<NativeOta>('PhotoLayraOta');
const updater=registerPlugin<{notifyAppReady():Promise<unknown>;reload():Promise<void>;current():Promise<{bundle?:{id?:string;version?:string}}>}>('CapacitorUpdater');
@Injectable({providedIn:'root'})
export class FusaOtaService{
 private readonly browser=isPlatformBrowser(inject(PLATFORM_ID));
 private readonly router=inject(Router);private readonly preferences=inject(PreferencesService);private readonly session=inject(FusaNativeSession);
 readonly enabled=signal(false);readonly state=signal<Status|null>(null);readonly offer=signal<Offer|null>(null);readonly busy=signal(false);
 readonly restartLocked=signal(false);readonly message=signal('');readonly webVersion=signal('Incluida en APK');
 private catalogue:Catalogue|null=null;private started=false;private ready=false;private verifying=false;private pointers=new Set<number>();
 start(catalogue:Catalogue){
  this.catalogue=catalogue;
  if(this.started){void this.health();return;}this.started=true;
  if(!this.browser||!Capacitor.isNativePlatform()||Capacitor.getPlatform()!=='android'||!Capacitor.isPluginAvailable('PhotoLayraOta')||!Capacitor.isPluginAvailable('CapacitorUpdater'))return;
  document.addEventListener('pointerdown',e=>{if(e.target instanceof Element&&e.target.closest('app-panorama-viewer'))this.pointers.add(e.pointerId);},true);
  for(const event of ['pointerup','pointercancel','lostpointercapture'] as const)document.addEventListener(event,(e:PointerEvent)=>this.pointers.delete(e.pointerId),true);
  document.addEventListener('visibilitychange',()=>{if(document.hidden)this.pointers.clear();else{void this.refresh();void this.health();}});
  void this.refresh().then(()=>this.health());
 }
 async refresh(){
  try{
   const s=await native.status();this.state.set(s);this.enabled.set(s.enabled===true);if(s.pending)this.offer.set(null);
   if(s.enabled){if(s.activationRequested===true){this.restartLocked.set(true);this.message.set('Reinicio pendiente. Espera la comprobación de salud o cierra la app y vuelve a abrir.');}try{const c=await updater.current();const v=c.bundle?.version;
    this.webVersion.set(c.bundle?.id==='builtin'||!v?'Incluida en APK':v.replace(/\+ota\.\d+$/,''));}catch{this.webVersion.set('No disponible');}}
  }catch{this.enabled.set(false);}
 }
 private async localImage(path:string):Promise<boolean>{
  const url=new URL(path,location.origin);
  if(url.origin!=='https://localhost'||!url.pathname.startsWith('/images/')||url.search||url.hash)return false;
  return new Promise(resolve=>{
   const i=new Image();let ended=false;
   const finish=(ok:boolean)=>{if(ended)return;ended=true;clearTimeout(timer);i.onload=null;i.onerror=null;i.src='';resolve(ok);};
   const timer=setTimeout(()=>finish(false),7000);
   i.onload=()=>finish(i.naturalWidth>0&&i.naturalHeight>0);i.onerror=()=>finish(false);i.src=url.href;
  });
 }
 private async health(){
  if(!this.enabled()||this.ready||this.verifying||document.hidden||location.origin!=='https://localhost')return;
  this.verifying=true;
  try{
   const end=performance.now()+24000;
   while((!this.catalogue?.destinations.length||!this.catalogue.immersiveTours.length||!document.querySelector('.app-shell main'))&&performance.now()<end)
    await new Promise(r=>setTimeout(r,100));
   const c=this.catalogue;
   const state=this.state();
   if(state?.activationRequested===true){
    const current=await updater.current();
    if(!state.scheduledRevision||current.bundle?.id==='builtin'||!current.bundle?.version?.endsWith('+ota.'+state.scheduledRevision))return;
   }
   if(!c?.destinations.length||!c.immersiveTours.length||!document.querySelector('.app-shell main')||document.hidden||navigator.serviceWorker?.controller||!this.preferences.persistForRestart())return;
   // Read actual immutable media after a WebView root swap. Full pack and 360 coverage
   // are mandatory in native AOSP; startup checks two representative local images.
   const cover=c.destinations.find(d=>d.coverImage)?.coverImage??null;
   if(!await this.localImage('/images/Fondo.webp')||!await this.localImage(imageUrl(cover)))return;
   await new Promise<void>(r=>requestAnimationFrame(()=>requestAnimationFrame(()=>r())));
   if(document.hidden||!document.querySelector('.app-shell main')||!this.preferences.persistForRestart())return;
   await updater.notifyAppReady();this.ready=true;await this.refresh();
   // Capgo may clear native next only after the healthy bundle's readiness returns.
   for(let i=0;this.restartLocked()&&i<20;i++){const s=await native.status();if(s.enabled&&(s.pending===false||s.activationRequested===false)){this.restartLocked.set(false);this.message.set('');break;}await new Promise(r=>setTimeout(r,250));}
  }catch{/* Unhealthy new bundle is left unacknowledged for native rollback. */}finally{this.verifying=false;}
 }
 canOpen():boolean{
  return this.enabled()&&!this.restartLocked()&&isHomeRoute(this.router.url)&&!document.hidden&&!document.fullscreenElement&&!getCurrentModal(document)&&!this.session.externalBusy()&&!this.pointers.size;
 }
 private safe():boolean{
  const active=document.activeElement;
  return safeTourRestart({home:isHomeRoute(this.router.url),visible:!document.hidden,ownDialog:!!getCurrentModal(document)?.querySelector('[data-fusa-ota-panel]'),
   fullscreen:!!document.fullscreenElement,editing:active instanceof HTMLElement&&active.matches('input:not([readonly]),textarea:not([readonly]),[contenteditable="true"]'),
   externalBusy:this.session.externalBusy(),panoramaGesture:this.pointers.size>0,preferencesSaved:this.preferences.persistForRestart()});
 }
 async check(){
  if(!this.enabled()||this.busy()||this.state()?.pending||this.restartLocked())return;
  this.busy.set(true);this.offer.set(null);this.message.set('');
  try{const x=await native.check();if(x.available){this.offer.set(x);this.message.set('Hay una actualización web firmada disponible.');}
   else this.message.set(x.reason==='OTA_CHECK_FAILED'?'No se pudo verificar la actualización.':'No hay una actualización firmada compatible y verificable.');}
  catch{this.message.set('No se pudo comprobar. Puedes seguir explorando sin conexión.');}finally{this.busy.set(false);}
 }
 async download(){
  const o=this.offer();if(!o||!this.enabled()||this.busy()||this.restartLocked())return;this.busy.set(true);
  try{const r=await native.downloadAndSchedule({revision:o.revision,token:o.token});if(!r.scheduled)throw Error('not scheduled');
   this.offer.set(null);this.message.set('Descarga verificada. Reinicia desde aquí cuando estés listo.');}
  catch{this.message.set('La descarga no pudo validarse.');this.offer.set(null);}finally{await this.refresh();this.busy.set(false);}
 }
 async activate(){
  if(!this.enabled()||this.busy()||!this.state()?.pending||this.restartLocked())return;
  if(!this.safe()){this.message.set('Vuelve al inicio, cierra otras actividades y guarda las preferencias antes de reiniciar.');return;}
  this.busy.set(true);this.restartLocked.set(true);let requested=false;
  try{
   if(!this.safe())throw Error('session changed');
   requested=true;const r=await native.activate();if(!r.activated){requested=false;throw Error('not active');}
   this.message.set('Reiniciando FusaTour…');await updater.reload();
  }catch{this.message.set(requested?'No se confirmó el reinicio. Cierra la app desde recientes y vuelve a abrir.':'No fue posible reiniciar de forma segura.');await this.refresh();
   if(requested){try{const s=await native.status();if(s.enabled&&(s.pending===false||s.activationRequested===false))requested=false;}catch{/* preserve lock while uncertain */}}
  }
  finally{if(!requested)this.restartLocked.set(false);this.busy.set(false);}
 }
}
