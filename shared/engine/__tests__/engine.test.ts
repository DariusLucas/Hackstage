import { describe,it,expect } from "vitest";
import { waterfill } from "../routing";
import { runAb } from "../ab";
import { defaultWheel,wheelOdds } from "../wheel";
import { validateReport } from "../signals";
import { waveShape } from "../waves";
import { runPlanB } from "../planb";
import { canAsk, candidateFacilities, sampleQuestions } from "../sampler";
import { createWorld } from "../world";
import { buildPostEventReport } from "../report";
import { copy } from "../../i18n";
import { FACILITIES, LINEUP, DEMO_START_T } from "../../venue";
import type { DeviceProfile, Report } from "../../types";

describe("engine acceptance",()=>{
 it("waterfill allocates all flow and equalizes projected waits",()=>{const result=waterfill([{id:"a",queue:180,capacity:10},{id:"b",queue:20,capacity:10}],30,10,0);expect(result.shares.reduce((s,x)=>s+x.share,0)).toBeCloseTo(1);expect(result.shares.reduce((s,x)=>s+x.share*300,0)).toBeCloseTo(300);expect(Math.abs(result.shares[0]!.projectedWaitMin-result.shares[1]!.projectedWaitMin)).toBeLessThan(.001);});
 it("skips sending when spread is below four minutes",()=>{expect(waterfill([{id:"a",queue:50,capacity:10},{id:"b",queue:20,capacity:10}],8,10,4).skippedReason).toBe("spread_too_small");});
 it("simulates the headliner wave and summarizes its sampled ground-truth frames",()=>{const r=runAb("toilet");expect(r.frames).toHaveLength(41);expect(r.frames[0]?.naive.wc_arena).toBe(1);expect(r.summary.naivePeakMin).toBeGreaterThanOrEqual(20);expect(r.summary.naiveNewQueueAt).toBe("wc_arena");expect(r.summary.pulsePeakMin).toBeLessThanOrEqual(12);expect(r.summary.pulseNewQueue).toBe(false);expect(r.summary.naivePeakMin).toBe(Math.max(...r.frames.map(f=>f.naiveMax)));expect(r.summary.pulsePeakMin).toBe(Math.max(...r.frames.map(f=>f.pulseMax)));});
 it("wheel odds sum to one; fallback stays eligible and budget caps prizes",()=>{const config=defaultWheel(),odds=wheelOdds(config);expect(odds.prizes.reduce((n,x)=>n+x.probability,0)).toBeCloseTo(1);expect(odds.prizes.find(x=>x.prize.isFallback)?.probability).toBeGreaterThan(0);config.spentTodayLei=599;const capped=wheelOdds(config);expect(capped.prizes.find(x=>x.prize.id==="nibiru")?.probability).toBe(0);config.spentTodayLei=0;config.prizes.find(x=>x.id==="drink")!.wonToday=120;expect(wheelOdds(config).prizes.find(x=>x.prize.id==="drink")?.probability).toBe(0);});
 it("unlocks the standard and bonus spin at five and ten validated reports",()=>{const w=createWorld({seed:11}),ids=FACILITIES.map(f=>f.id),profile=w.addProfile("threshold-test");for(let i=0;i<5;i++)w.report({deviceId:profile.deviceId,facilityId:ids[i]!,level:"M"});expect(profile.spinsAvailable).toBe(1);for(let i=5;i<10;i++)w.report({deviceId:profile.deviceId,facilityId:ids[i]!,level:"M"});expect(profile.spinsAvailable).toBe(2);});
 it("validates in-band reports, permits lenient demo, and rejects spam",()=>{expect(validateReport("M",10,[],0,"d","f",false).validated).toBe(true);expect(validateReport("L",2,[],0,"d","f",true).validated).toBe(true);const prior={id:"x",deviceId:"d",facilityId:"f",level:"M",at:0,source:"human",validated:true} as Report;expect(validateReport("M",10,[prior],1,"d","f",true)).toEqual({validated:false,spam:true});});
 it("wave profile integrates to approximately N times kind share",()=>{let sum=0,dt=.01;for(let t=0;t<=25;t+=dt)sum+=waveShape(t)*dt;expect(Math.abs(sum-1)).toBeLessThan(.02);expect(38000*.16*sum).toBeGreaterThan(38000*.16*.98);});
 it("Plan B compensation math follows eligibility × unit × redemption",()=>{const p=runPlanB({kind:"artist_delay",slotId:"m4",delayMin:20},125);expect(p.totalCostLei).toBe(22750);expect(p.movedTriggers.find(x=>x.slotId==="m4")?.newEnd).toBe(355);});
 it("sampler caps questions and enforces the no-spam interval",()=>{const p={deviceId:"human",lang:"ro",ticket:"GA",zoneId:"center",consentOps:true,consentMarketing:false,validatedReports:0,totalReports:0,spinsAvailable:0,spinsUsedToday:0,questionsToday:7,reputation:"nou",prizes:[]} as DeviceProfile;expect(canAsk(p,undefined,10,8)).toBe(true);p.questionsToday=8;expect(canAsk(p,undefined,10,8)).toBe(false);p.questionsToday=0;expect(canAsk(p,0,19,8)).toBe(false);expect(canAsk(p,0,20,8)).toBe(true);});
 it("sampler selects the nearest two toilets and nearest bar, then respects confidence and sample size",()=>{const slot={id:"m4",stageId:"main",artist:"NOVA KRASH",start:245,end:335,expectedCrowd:38000};expect(candidateFacilities(slot,FACILITIES).map(f=>f.id)).toEqual(["wc_arena","wc_berarie","bar_arena"]);const profiles=Array.from({length:100},(_,i)=>({deviceId:`sampler-${i}`,lang:"ro" as const,ticket:"GA" as const,zoneId:"center",consentOps:true,consentMarketing:false,validatedReports:0,totalReports:0,spinsAvailable:0,spinsUsedToday:0,questionsToday:0,reputation:"nou" as const,prizes:[]}));const confidence={wc_arena:.9};const sampled=sampleQuestions(125,slot,FACILITIES,profiles,{confidence,seed:3});expect(sampled.map(x=>x.facility.id)).toEqual(["wc_berarie","bar_arena"]);expect(sampled[0]?.devices).toHaveLength(25);expect(sampled[0]?.question.expiresAt).toBe(140);});
 it("manual fire questions bypass only the cooldown and keep the demo evening cap",()=>{const p={deviceId:"human",lang:"ro",ticket:"GA",zoneId:"center",consentOps:true,consentMarketing:false,validatedReports:0,totalReports:0,spinsAvailable:0,spinsUsedToday:0,questionsToday:7,reputation:"nou",prizes:[]} as DeviceProfile;expect(canAsk(p,0,10,8,true)).toBe(true);p.questionsToday=8;expect(canAsk(p,0,10,8,true)).toBe(false);});
 it("keeps four hours below 45 minutes and drains every isolated lineup wave within 40 minutes",()=>{
  const full=createWorld({seed:7,startT:0});full.profiles.clear();full.speed=60;let maxWait=0;
  for(let minute=0;minute<240;minute++){full.tick(1);maxWait=Math.max(maxWait,...full.facilities.map(f=>f.waitMin));}
  expect(maxWait).toBeLessThan(45);
  for(const slot of LINEUP){
   const wave=createWorld({seed:7,startT:125});wave.profiles.clear();wave.speed=60;
   for(const other of wave.lineup)if(other.id!==slot.id)other.end=500;
   wave.demo({type:"end_set_now",slotId:slot.id});
   let peak=0;const peaks=new Map<string,number>();
   for(let minute=0;minute<40;minute++){wave.tick(1);for(const f of wave.facilities){peak=Math.max(peak,f.waitMin);peaks.set(f.id,Math.max(peaks.get(f.id)??0,f.waitMin));}}
   expect(peak,slot.artist).toBeLessThan(45);
   expect(Math.max(...wave.facilities.map(f=>f.waitMin)),slot.artist).toBeLessThan(6);
   if(slot.id==="m2"||slot.id==="m4"){
    const toilets=FACILITIES.filter(f=>f.kind==="toilet").map(f=>({facility:f,peak:peaks.get(f.id)??0})).sort((a,b)=>b.peak-a.peak);
    expect(toilets[0]!.peak,slot.artist).toBeGreaterThanOrEqual(15);
    expect(toilets[0]!.peak,slot.artist).toBeLessThanOrEqual(30);
    expect(Math.max(...wave.facilities.filter(f=>f.id!==toilets[0]!.facility.id).map(f=>peaks.get(f.id)??0)),slot.artist).toBeLessThanOrEqual(12);
   }
  }
 }, 20_000); // a 4-hour simulation plus one per set: ~5 s on a fast machine, so the 5 s default is too tight
 it("ends one unique slot per end-set action and never reuses a slot",()=>{
  const world=createWorld({seed:9,startT:125});
  for(let i=0;i<LINEUP.length+3;i++)world.demo({type:"end_set_now"});
  expect(world.endedSlots.size).toBe(LINEUP.filter(slot=>slot.end>=125).length);
  expect(new Set(world.endedSlots).size).toBe(world.endedSlots.size);
 });
 it("opens an incident on the worst wave place with no proposed fix, and previews a phone redirect only on request",()=>{
  const world=createWorld({seed:7,startT:125});world.speed=60;world.demo({type:"end_set_now"});
  for(let minute=0;minute<9;minute++)world.tick(1);
  const cluster=world.clusters.find(c=>c.facilityId==="wc_berarie");
  expect(cluster).toBeDefined();
  expect(cluster).not.toHaveProperty("fix");
  const preview=world.previewRedirect("wc_berarie",12)!;
  expect(preview.phones).toBe(12);
  expect(preview.plan.shares.length).toBeGreaterThan(0);
  expect(world.activeRedirects).toHaveLength(0);
  const sent=world.sendRedirect("wc_berarie",12)!;
  expect(sent.shares.every(s=>s.facilityId!=="wc_berarie")).toBe(true);
  expect(world.snapshot().redirects).toHaveLength(1);
 });
 it("Rezolvat drains the simulated queue and does not reopen on the same old reports",()=>{
  const world=createWorld({seed:7,startT:125});world.speed=60;world.demo({type:"end_set_now"});
  for(let minute=0;minute<9;minute++)world.tick(1);
  const cluster=world.clusters.find(c=>c.facilityId==="wc_berarie"&&c.status!=="resolved")!;
  const before=world.facilities.find(f=>f.id==="wc_berarie")!.waitMin;
  world.resolveCluster(cluster.id);
  expect(world.facilities.find(f=>f.id==="wc_berarie")!.waitMin).toBeLessThan(before/2);
  world.tick(1);
  // a new incident may open from fresh reports, but never from the reports made before Rezolvat
  const fresh=world.reports.filter(r=>r.facilityId==="wc_berarie"&&r.at>cluster.resolvedAt!).length;
  for(const c of world.clusters.filter(c=>c.facilityId==="wc_berarie"&&c.status!=="resolved"))expect(c.reportCount).toBeLessThanOrEqual(fresh);
  for(let minute=0;minute<12;minute++)world.tick(1);
  expect(world.facilities.find(f=>f.id==="wc_berarie")!.staffBoost).toBe(0);
 });
 it("validates bot reports strictly (75-95% band), keeps volume alive and lenient mode only validates humans",()=>{
  const w=createWorld({seed:7,startT:325,demoLenient:true});w.speed=60;
  for(let i=0;i<30;i++)w.addProfile(`human-${i}`);
  let bots=0,botOk=0,maxCluster=0,rpmMax=0;const seen=new Set<string>(),rpm:number[]=[];
  for(let step=0;step<40;step++){w.tick(1);rpm.push(w.snapshot().stats.reportsPerMin);for(const r of w.reports)if(r.source==="bot"){const k=r.deviceId+"@"+r.facilityId+"@"+r.at;if(!seen.has(k)){seen.add(k);bots++;if(r.validated)botOk++;}}maxCluster=Math.max(maxCluster,...w.clusters.map(c=>c.reportCount));}
  rpmMax=Math.max(...rpm);
  const share=botOk/bots;
  expect(bots).toBeGreaterThanOrEqual(150);
  expect(share).toBeGreaterThan(.75);expect(share).toBeLessThan(.95);
  expect(rpmMax).toBeGreaterThan(5);
  expect(w.reportSummary().totals.reports).toBeGreaterThanOrEqual(bots);
  const ids=FACILITIES.map(f=>f.id);let humanOk=0;
  for(let i=0;i<10;i++){const res=w.report({deviceId:`human-${i}`,facilityId:ids[i]!,level:"L",source:"human"});if(res.validated)humanOk++;}
  expect(humanOk).toBe(10);
  const strict=createWorld({seed:7,startT:125,demoLenient:false});
  expect(strict.report({deviceId:"human-x",facilityId:"gate_nw",level:strict.facilities.find(f=>f.id==="gate_nw")!.waitMin<5?"L":"S",source:"human"}).validated).toBe(false);
  console.log("BOT_VALIDATED_SHARE",share.toFixed(3),"bots",bots,"rpmMax",rpmMax,"rpm",rpm.join(","),"maxCluster",maxCluster);
 });
 it("end_set_now fires the end-of-set sampler once per slot, bots answer, and a second call ends the next slot",()=>{
  const w=createWorld({seed:7,startT:DEMO_START_T});w.speed=60;w.addProfile("human-a");
  w.demo({type:"end_set_now"});
  const first=[...w.endedSlots][0]!;
  for(let i=0;i<15;i++)w.tick(1);
  const firstArtist=w.lineup.find(s=>s.id===first)!.artist;
  const firstQs=w.pendingQuestions.filter(q=>q.artist===firstArtist);
  expect(w.questionedSlots.has(first)).toBe(true);
  expect(firstQs.length).toBeGreaterThan(0);
  const ids=new Set(firstQs.map(q=>q.questionId));
  const answered=w.reports.filter(r=>r.source==="bot"&&r.questionId&&ids.has(r.questionId)).length;
  expect(answered).toBeGreaterThanOrEqual(30);
  w.demo({type:"end_set_now"});
  expect(w.endedSlots.size).toBe(2);expect([...w.endedSlots][1]).not.toBe(first);
  for(let i=0;i<3;i++)w.tick(1);
  expect(w.pendingQuestions.filter(q=>q.artist===firstArtist)).toHaveLength(firstQs.length);
  expect(w.pendingQuestions.length).toBeGreaterThan(firstQs.length);
 });

 it("ranks the report by observed peak and names the artist trigger and 25-minute window",()=>{
  const report=buildPostEventReport([{t:134,waits:{}},{t:135,waits:{wc_food:4,wc_berarie:18}}],[],FACILITIES,new Map(),LINEUP,2,4);
  expect(report.topProblems[0]).toMatchObject({facilityId:"wc_berarie",peakWaitMin:18,criticalMinutes:1,afterArtist:"Swae Lee"});
  expect(report.topProblems[0]).not.toHaveProperty("recommendation");
  expect(report.topProblems[0]?.pattern).toContain("dup\u0103 setul Swae Lee (Beach, Please! Stage), 20:15\u201320:40");
  expect(report.narrative).toContain("18 minute");
  expect(report.narrative).toContain("2 bucle");
  expect(report.narrative).toContain("4 minute");
  expect(report.narrative).not.toMatch(/cabine|barmani|ediție/);
 });
 it("uses correct minute and person plurals in all four languages",()=>{
  const place={ro:"de lângă Lidl",en:"by Lidl",bg:"до Lidl",hu:"a Lidl mellett"};
  expect(copy.loop(place,1).ro).toContain("1 minut");
  expect(copy.loop(place,2).ro).toContain("2 minute");
  expect(copy.loop(place,20).ro).toContain("20 de minute");
  expect(copy.loop(place,1).en).toContain("1 minute");
  expect(copy.loop(place,2).en).toContain("2 minutes");
  expect(copy.loop(place,1).bg).toContain("1 минута");
  expect(copy.loop(place,2).bg).toContain("2 минути");
  expect(copy.loop(place,1).hu).toContain("1 perc");
  expect(copy.loop(place,20).hu).toContain("20 perc");
  expect(copy.thanks(1).ro).toContain("1 persoană");
  expect(copy.thanks(2).ro).toContain("2 persoane");
  expect(copy.thanks(20).ro).toContain("20 de persoane");
  expect(copy.thanks(1).en).toContain("1 person");
  expect(copy.thanks(2).en).toContain("2 people");
  expect(copy.thanks(1).bg).toContain("1 човек");
  expect(copy.thanks(2).bg).toContain("2 души");
  expect(copy.thanks(1).hu).toContain("1 ember");
  expect(copy.thanks(20).hu).toContain("20 ember");
 });
 it("gate move reroutes only the selected ticket share and rain changes arrivals for its duration",()=>{const baseline=createWorld({seed:33,startT:100}),changed=createWorld({seed:33,startT:100});for(const id of ["gate_nw","gate_se"]) {baseline.facilities.find(f=>f.id===id)!.queue=1000;changed.facilities.find(f=>f.id===id)!.queue=1000;}changed.gateClosures.push({from:"gate_nw",to:"gate_se",ticket:"GA"});baseline.facilities.find(f=>f.id==="bar_food")!.queue=100;changed.facilities.find(f=>f.id==="bar_food")!.queue=100;changed.rainUntil=changed.t+5;baseline.tick(.25);changed.tick(.25);expect(changed.facilities.find(f=>f.id==="gate_nw")!.queue).toBeLessThan(baseline.facilities.find(f=>f.id==="gate_nw")!.queue);expect(changed.facilities.find(f=>f.id==="gate_se")!.queue).toBeGreaterThan(baseline.facilities.find(f=>f.id==="gate_se")!.queue);expect(changed.facilities.find(f=>f.id==="bar_food")!.queue).toBeGreaterThan(baseline.facilities.find(f=>f.id==="bar_food")!.queue);});
});

import { applyPrizeEdits, defaultWheel as freshWheel, hasDefaultName } from "../wheel";
describe("wheel prize edits (Roata page)", () => {
  it("renames, adds and removes prizes but never drops the always-win fallback", () => {
    const w = freshWheel();
    applyPrizeEdits(w, [{ id: "drink", name: "Bere gratis", weight: 7 }]);
    const drink = w.prizes.find((p) => p.id === "drink")!;
    expect(drink.name.ro).toBe("Bere gratis");
    expect(drink.name.en).toBe("Bere gratis");
    expect(drink.weight).toBe(7);
    expect(hasDefaultName("drink", drink.name.ro)).toBe(false);
    applyPrizeEdits(w, [...w.prizes.filter((p) => p.id !== "disc5" && !p.isFallback).map((p) => ({ id: p.id })), { id: "p-new", name: "Tricou", weight: 2, stock: 5, dailyCap: 5, unitCostLei: 30 }], true);
    expect(w.prizes.map((p) => p.id)).toEqual(["fast_lane", "nibiru", "drink", "stickers", "p-new", "badge"]);
    expect(w.prizes.find((p) => p.id === "p-new")).toMatchObject({ wonToday: 0, stock: 5, unitCostLei: 30 });
  });
});
