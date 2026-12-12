import { useSyncExternalStore } from "react";
export type Listener=()=>void;
export function makeStore<T>(initial:T){let state=initial;const listeners=new Set<Listener>();return {get:()=>state,set:(next:T|((prev:T)=>T))=>{state=typeof next==="function"?(next as (p:T)=>T)(state):next;for(const listener of listeners)listener();},subscribe:(listener:Listener)=>{listeners.add(listener);return()=>{listeners.delete(listener);};},use:()=>useSyncExternalStore((listener)=>{listeners.add(listener);return()=>{listeners.delete(listener);};},()=>state,()=>state)};}
