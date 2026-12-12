import type { DeviceProfile, Prize, SpinResult, WheelConfig } from "../types";
const L=(ro:string,en:string,bg:string,hu:string)=>({ro,en,bg,hu});
export const defaultWheel=():WheelConfig=>({dailyBudgetLei:600,spentTodayLei:0,spinsPerDayCap:2,thresholds:[5,10],enabled:true,codePrefix:"PLS",codeLength:4,maxCodesTotal:0,codeGenerationEnabled:true,prizes:[
{id:"fast_lane",name:L("Fast Lane 1 zi","Fast Lane 1 day","Fast Lane за 1 ден","Fast Lane 1 napra"),weight:4,stock:60,unitCostLei:5,dailyCap:15,wonToday:0},
{id:"nibiru",name:L("Intrare gratuită NIBIRU","Free NIBIRU entry","Безплатен вход за NIBIRU","Ingyenes NIBIRU-belépő"),weight:3,stock:40,unitCostLei:15,dailyCap:10,wonToday:0,partner:"NIBIRU"},
{id:"disc5",name:L("Reducere 5%","5% discount","5% отстъпка","5% kedvezmény"),weight:1,stock:100,unitCostLei:20,dailyCap:5,wonToday:0},
{id:"drink",name:L("Băutură partener −50%","Partner drink −50%","Напитка −50%","Partner ital −50%"),weight:20,stock:400,unitCostLei:3,dailyCap:120,wonToday:0},
{id:"stickers",name:L("Sticker pack Pulse","Pulse sticker pack","Стикери Pulse","Pulse matricacsomag"),weight:30,stock:1000,unitCostLei:1,dailyCap:300,wonToday:0},
{id:"badge",name:L("Badge digital Legendă","Legend digital badge","Дигитална значка Легенда","Legenda digitális jelvény"),weight:42,stock:999999,unitCostLei:0,dailyCap:999999,wonToday:0,isFallback:true}]});
const CODE_ALPHABET="23456789ABCDEFGHJKLMNPQRSTUVWXYZ";

export function sanitizeCodePrefix(raw?:string):string{
  const cleaned=(raw??"").toUpperCase().replace(/[^A-Z0-9]/g,"").slice(0,8);
  return cleaned.length>=2?cleaned:"PLS";
}

export function normalizeCodeLength(raw?:number):number{
  const n=Math.round(raw??4);
  return Number.isFinite(n)?Math.min(8,Math.max(4,n)):4;
}

export function normalizeCodeToken(raw:string):string{
  return raw.trim().toUpperCase().replace(/\s+/g,"");
}

export function generateWheelToken(config:Pick<WheelConfig,"codePrefix"|"codeLength">, random:()=>number=Math.random, existingTokens?:ReadonlySet<string>):string{
  const prefix=sanitizeCodePrefix(config.codePrefix);
  const len=normalizeCodeLength(config.codeLength);
  for(let attempt=0;attempt<32;attempt++){
    const code=Array.from({length:len},()=>CODE_ALPHABET[Math.floor(random()*CODE_ALPHABET.length)]).join("");
    const candidate=`${prefix}-${code}`;
    if(!existingTokens?.has(candidate))return candidate;
  }
  const fallback=Array.from({length:len},()=>CODE_ALPHABET[Math.floor(Math.random()*CODE_ALPHABET.length)]).join("");
  return `${prefix}-${fallback}`;
}

export function wheelOdds(config:WheelConfig){const eligible=config.prizes.filter(p=>p.isFallback|| (p.stock>0&&p.wonToday<p.dailyCap&&config.spentTodayLei+p.unitCostLei<=config.dailyBudgetLei));const total=eligible.reduce((s,p)=>s+Math.max(0,p.weight),0);const fallback=eligible.find(p=>p.isFallback)??eligible[eligible.length-1];const odds=config.prizes.map(prize=>({prize,probability:!eligible.includes(prize)?0:total>0?Math.max(0,prize.weight)/total:prize===fallback?1:0}));return {prizes:odds,expectedCostPerSpin:odds.reduce((s,x)=>s+x.prize.unitCostLei*x.probability,0)};}
export function spinWheel(config:WheelConfig, profile:DeviceProfile, t:number, random:()=>number=Math.random, opts?:{codesIssued?:number;existingTokens?:ReadonlySet<string>}){
  if(!config.enabled)return {ok:false as const,reason:"wheel_disabled"};
  if(config.codeGenerationEnabled===false)return {ok:false as const,reason:"codes_paused"};
  if((config.maxCodesTotal??0)>0&&(opts?.codesIssued??0)>=config.maxCodesTotal!)return {ok:false as const,reason:"codes_exhausted"};
  if(profile.spinsUsedToday>=config.spinsPerDayCap)return {ok:false as const,reason:"daily_cap"};
  if(profile.spinsAvailable<=0)return {ok:false as const,reason:"locked"};
  const odds=wheelOdds(config).prizes.filter(x=>x.probability>0);
  let r=random(), item=odds[odds.length-1]!;
  for(const x of odds){r-=x.probability;if(r<=0){item=x;break;}}
  const token=generateWheelToken(config,random,opts?.existingTokens);
  const result:SpinResult={prizeId:item.prize.id,token,at:t};
  return {ok:true as const,result,prize:item.prize};
}

export function spinMilestones(config:Pick<WheelConfig,"thresholds"|"spinsPerDayCap">):number[]{
  const t1=Math.max(1,Math.round(config.thresholds[0]));
  const t2=Math.max(t1+1,Math.round(config.thresholds[1]));
  const cap=Math.max(1,Math.round(config.spinsPerDayCap));
  if(cap===1)return [t1];
  const out=[t1,t2];
  for(let k=2;k<cap;k++)out.push(t2+(k-1)*(t2-t1));
  return out;
}

export function shouldAwardSpin(validatedReports:number, spinsUsedToday:number, spinsAvailable:number, config:Pick<WheelConfig,"thresholds"|"spinsPerDayCap">):boolean{
  if(spinsUsedToday+spinsAvailable>=config.spinsPerDayCap)return false;
  return spinMilestones(config).includes(validatedReports);
}

export function wheelProgress(validatedReports:number, spinsUsedToday:number, spinsAvailable:number, config:Pick<WheelConfig,"thresholds"|"spinsPerDayCap">){
  const milestones=spinMilestones(config);
  const capReached=spinsUsedToday>=config.spinsPerDayCap;
  const allEarned=spinsUsedToday+spinsAvailable>=config.spinsPerDayCap;
  const next=allEarned?null:(milestones.find(m=>m>validatedReports)??null);
  const prev=[...milestones].reverse().find(m=>m<=validatedReports)??0;
  const fallbackTarget=Math.max(1,config.thresholds[0]);
  const target=next!==null?Math.max(1,next-prev):fallbackTarget;
  const current=next!==null?Math.max(0,Math.min(target,validatedReports-prev)):target;
  const remaining=next!==null?Math.max(0,next-validatedReports):0;
  const nextSpinAt=next??milestones[milestones.length-1]??fallbackTarget;
  return {current,target,remaining,nextSpinAt,capReached,allEarned};
}
