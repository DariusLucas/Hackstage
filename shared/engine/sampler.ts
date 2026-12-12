import type { DeviceProfile, Facility, LineupSlot, PulseQuestion } from "../types";
import { STAGES } from "../venue";
import { copy } from "../i18n";

const ADJACENT: Record<string, string[]> = {
  north: ["west", "center", "east"], west: ["north", "center"],
  center: ["north", "west", "east"], east: ["north", "center"],
};
export const adjacentZones = (zoneId: string) => ADJACENT[zoneId] ?? [];

export function candidateFacilities(slot: LineupSlot, facilities: Facility[]) {
  const stage = STAGES.find(s => s.id === slot.stageId);
  if (!stage) return [];
  const ranked = (kind: Facility["kind"], count: number) => facilities
    .filter(f => f.kind === kind && !f.ticketsAllowed)
    .map(f => ({ facility: f, distance: Math.hypot(stage.x-f.x, stage.y-f.y) }))
    .sort((a,b) => a.distance-b.distance).slice(0,count).map(x => x.facility);
  return [...ranked("toilet",2), ...ranked("bar",1)];
}

export function canAsk(profile:DeviceProfile,lastAsked:number|undefined,t:number,cap=4,bypassCooldown=false){
  return profile.consentOps && profile.questionsToday<cap && (bypassCooldown||lastAsked===undefined||t-lastAsked>=20);
}

export function sampleQuestions(t:number, slot:LineupSlot, facilities:Facility[], profiles:DeviceProfile[], options:{confidence?:Record<string,number>;lastAsked?:Map<string,number>;eligible?:(p:DeviceProfile)=>boolean;seed?:number}={}):{facility:Facility;devices:DeviceProfile[];question:PulseQuestion}[] {
  const candidates=candidateFacilities(slot,facilities).filter(f=>(options.confidence?.[f.id]??0)<.8);
  const stage=STAGES.find(s=>s.id===slot.stageId);
  const nearby=new Set([stage?.zoneId??"",...(ADJACENT[stage?.zoneId??""]??[])]);
  const isEligible=(p:DeviceProfile)=>p.consentOps&&p.questionsToday<4&&nearby.has(p.zoneId)&&canAsk(p,options.lastAsked?.get(p.deviceId),t,4)&&(!options.eligible||options.eligible(p));
  const output=[] as {facility:Facility;devices:DeviceProfile[];question:PulseQuestion}[];
  for(const facility of candidates){
    const eligible=profiles.filter(isEligible).sort((a,b)=>a.deviceId.localeCompare(b.deviceId));
    const count=Math.min(25,Math.ceil(.3*eligible.length));
    if(!count)continue;
    const offset=Math.floor((options.seed??0)+t+slot.id.length)%Math.max(1,eligible.length);
    const devices=Array.from({length:Math.min(count,eligible.length)},(_,i)=>eligible[(offset+i)%eligible.length]!);
    output.push({facility,devices,question:{id:`q-${slot.id}-${facility.id}-${Math.floor(t*100)}`,facilityId:facility.id,text:copy.question(slot.artist,facility.landmark),ask:copy.questionAsk(facility.landmark),triggeredBy:{slotId:slot.id,artist:slot.artist},createdAt:t,expiresAt:t+15}});
  }
  return output;
}
