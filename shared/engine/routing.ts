import type { FacilityKind, RedirectPlan } from "../types";
export interface RouteFacility { id: string; queue: number; capacity: number; waitMin?: number; arrivalRate?: number }
export function waterfill(input: RouteFacility[], flow: number, horizon = 10, minSpread = 4, kind:FacilityKind="toilet"): RedirectPlan {
  const fs = input.filter(f => f.capacity > 0); const waits = fs.map(f => f.queue / f.capacity); const spread = Math.max(0,...waits)-Math.min(...waits);
  if (!fs.length) return {kind,shares:[],notifyCount:0,spreadBeforeMin:spread,spreadAfterMin:spread,skippedReason:"no_capacity"};
  if (spread < minSpread) return {kind,shares:[],notifyCount:0,spreadBeforeMin:spread,spreadAfterMin:spread,skippedReason:"spread_too_small"};
  let lo=0, hi=Math.max(...waits)+flow*horizon/fs.reduce((n,f)=>n+f.capacity,0)+horizon;
  for(let i=0;i<80;i++){const m=(lo+hi)/2, total=fs.reduce((n,f)=>n+Math.max(0,m*f.capacity+f.capacity*horizon-f.queue),0); if(total>flow*horizon)hi=m;else lo=m;}
  const alloc=fs.map(f=>Math.max(0,lo*f.capacity+f.capacity*horizon-f.queue)); const sum=alloc.reduce((a,b)=>a+b,0)||1;
  const shares=fs.map((f,i)=>({facilityId:f.id,share:alloc[i]!/sum,projectedWaitMin:Math.max(0,f.queue+alloc[i]!-f.capacity*horizon)/f.capacity}));
  return {kind,shares,notifyCount:Math.ceil(flow*horizon),spreadBeforeMin:spread,spreadAfterMin:Math.max(...shares.map(s=>s.projectedWaitMin))-Math.min(...shares.map(s=>s.projectedWaitMin))};
}
export function naiveRoute(input: RouteFacility[], flow:number,horizon=10): RedirectPlan { const f=[...input].sort((a,b)=>a.queue/a.capacity-b.queue/b.capacity)[0]; return {kind:"toilet",shares:f?[{facilityId:f.id,share:1,projectedWaitMin:Math.max(0,f.queue+flow*horizon-f.capacity*horizon)/f.capacity}]:[],notifyCount:Math.ceil(flow*horizon),spreadBeforeMin:0,spreadAfterMin:0}; }
export function simulateFix(input: RouteFacility[], flow:number,horizon=15,kind:FacilityKind="toilet",staff?:{facilityId:string;count:number;perServer:number}): number {
  if(!input.length)return 0;
  const facilities=input.map(f=>({id:f.id,queue:f.queue,capacity:Math.max(.01,f.capacity)}));
  const totalFlow=input.reduce((sum,f)=>sum+(f.arrivalRate??flow/input.length),0);
  const control=facilities.map(f=>({...f})),redirected=facilities.map(f=>({...f,capacity:f.capacity+(staff?.facilityId===f.id?staff.count*staff.perServer:0)}));
  const dt=.25, compliance=.4, notifiedFrac=.6, naturalShare=1/facilities.length;
  let shares=new Map<string,number>(),lastSend=-Infinity,redirectUntil=-Infinity;
  for(let t=0;t<horizon;t+=dt){
    if(t-lastSend>=2-1e-8){
      const plan=waterfill(redirected.map(f=>({id:f.id,queue:f.queue,capacity:f.capacity})),totalFlow*compliance*notifiedFrac,10,4,kind);
      if(!plan.skippedReason){shares=new Map(plan.shares.map(x=>[x.facilityId,x.share]));lastSend=t;redirectUntil=t+10;}
    }
    for(let i=0;i<facilities.length;i++){
      const f=facilities[i]!,c=control[i]!,r=redirected[i]!;
      const baseline=input[i]?.arrivalRate??flow*naturalShare;
      c.queue=Math.max(0,c.queue+baseline*dt-c.capacity*dt);
      const active=t<redirectUntil;
      const share=shares.get(r.id)??naturalShare;
      const routed=active?baseline*(1-compliance*notifiedFrac)+totalFlow*compliance*notifiedFrac*share:baseline;
      r.queue=Math.max(0,r.queue+routed*dt-r.capacity*dt);
    }
  }
  const controlPeak=Math.max(...control.map(f=>f.queue/f.capacity));
  const routedPeak=Math.max(...redirected.map(f=>f.queue/f.capacity));
  return routedPeak-controlPeak;
}
export const kindForRoute = (_: FacilityKind) => _;
