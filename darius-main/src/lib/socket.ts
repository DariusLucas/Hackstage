import { io, type Socket } from "socket.io-client";
import type { ClientToServer, ServerToClient } from "../../shared/types";
export type PulseSocket=Socket<ServerToClient,ClientToServer>;
let socket:PulseSocket|undefined;
export function getSocket():PulseSocket {return socket??(socket=io({path:"/socket.io",transports:["websocket","polling"],autoConnect:true}) as PulseSocket);}
