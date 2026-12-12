import Anthropic from "@anthropic-ai/sdk";
import { z } from "zod";
import { zodOutputFormat } from "@anthropic-ai/sdk/helpers/zod";
import type { PostEventReport } from "../shared/types";

const client = process.env.ANTHROPIC_API_KEY ? new Anthropic() : null;
export const aiEnabled=!!client;
const ClusterOut=z.object({summary:z.string(),what:z.string()});
let active=0; const cache=new Map<string,unknown>();
async function parsed<T>(key:string,schema:typeof ClusterOut,context:unknown,fallback:T):Promise<T>{const prior=cache.get(key) as T|undefined;if(prior)return prior;if(!client||active>=2)return fallback;active++;try{const res=await client.messages.parse({model:"claude-opus-5-5",max_tokens:2000,output_config:{effort:"low",format:zodOutputFormat(schema)},system:"Ești dispecerul de operațiuni al unui festival. Răspunzi scurt, în română, concret, fără emoji.",messages:[{role:"user",content:JSON.stringify(context)}]},{timeout:12_000});if(res.stop_reason==="refusal"||!res.parsed_output)return fallback;const out=res.parsed_output as T;cache.set(key,out);return out;}catch{return fallback;}finally{active--;}}
export function summarizeCluster(ctx:unknown,fallback:{summary:string;what:string}){return parsed(`cluster:${JSON.stringify(ctx)}`,ClusterOut,ctx,fallback);}
export async function adaptMessages(baseRo:string,langs:{ro:string;en:string;bg:string;hu:string},ticket:string){return parsed(`adapt:${baseRo}:${ticket}`,ClusterOut,{baseRo,langs,ticket},{summary:baseRo,what:JSON.stringify(langs)});}
export function narrateReport(report:PostEventReport){return parsed(`report:${report.totals.reports}`,ClusterOut,report,{summary:report.narrative,what:""}).then(x=>x.summary);}
