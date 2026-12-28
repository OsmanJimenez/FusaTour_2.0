import { Injectable, signal } from '@angular/core';
export interface RestartState {
 home:boolean; visible:boolean; ownDialog:boolean; fullscreen:boolean; editing:boolean;
 externalBusy:boolean; panoramaGesture:boolean; preferencesSaved:boolean;
}
export function safeTourRestart(s:RestartState):boolean{
 return s.home&&s.visible&&s.ownDialog&&!s.fullscreen&&!s.editing&&!s.externalBusy&&!s.panoramaGesture&&s.preferencesSaved;
}
@Injectable({providedIn:'root'})
export class FusaNativeSession{
 private readonly leases=signal(0);
 readonly externalBusy=()=>this.leases()>0;
 begin():()=>void{
  this.leases.update(n=>n+1);let released=false;
  return()=>{if(released)return;released=true;this.leases.update(n=>n-1);};
 }
 async run<T>(task:()=>Promise<T>):Promise<T>{const done=this.begin();try{return await task();}finally{done();}}
}
