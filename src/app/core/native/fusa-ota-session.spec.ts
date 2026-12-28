import { FusaNativeSession, safeTourRestart } from './fusa-ota-session';
const safe={home:true,visible:true,ownDialog:true,fullscreen:false,editing:false,externalBusy:false,panoramaGesture:false,preferencesSaved:true};
describe('FusaTour safe OTA restart',()=>{
 it('requires idle home, explicit own dialog and saved preferences',()=>{
  expect(safeTourRestart(safe)).toBe(true);
  for(const key of ['home','visible','ownDialog','preferencesSaved'] as const)expect(safeTourRestart({...safe,[key]:false})).toBe(false);
  for(const key of ['fullscreen','editing','externalBusy','panoramaGesture'] as const)expect(safeTourRestart({...safe,[key]:true})).toBe(false);
 });
 it('retains independent external leases and releases once',()=>{
  const s=new FusaNativeSession(),a=s.begin(),b=s.begin();
  expect(s.externalBusy()).toBe(true);a();a();expect(s.externalBusy()).toBe(true);b();expect(s.externalBusy()).toBe(false);
 });
 it('always releases a failed share lease without silently reporting success',async()=>{
  const s=new FusaNativeSession();
  await expect(s.run(async()=>{expect(s.externalBusy()).toBe(true);throw Error('cancelled');})).rejects.toThrow('cancelled');
  expect(s.externalBusy()).toBe(false);
 });
});
