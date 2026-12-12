import { uuid } from "./uuid";
import type { DeviceProfile } from "../../shared/types";
const read=<T,>(key:string):T|null=>{try{const value=localStorage.getItem(key);return value?JSON.parse(value) as T:null;}catch{return null;}};
export function getDeviceId(){let id=localStorage.getItem("pulse.deviceId");if(!id){id=uuid();localStorage.setItem("pulse.deviceId",id);}return id;}
export function getStoredProfile():Partial<DeviceProfile>|null{return read("pulse.profile");}
export function storeProfile(p:Partial<DeviceProfile>){localStorage.setItem("pulse.profile",JSON.stringify({...getStoredProfile(),...p}));}
