import express from "express";
import { createServer } from "node:http";
import { Server } from "socket.io";
import { fileURLToPath } from "node:url";
import { dirname, resolve } from "node:path";
import { existsSync } from "node:fs";
import { PulseHub } from "./hub";
import { narrateReport, aiEnabled } from "./ai";
const app=express(),http=createServer(app),io=new Server(http,{path:"/socket.io",cors:{origin:true,credentials:true}}),hub=new PulseHub(io);
app.use(express.json({limit:"100kb"}));
app.get("/api/health",(_req,res)=>res.json({ok:true}));
app.get("/api/config",(req,res)=>res.json({publicUrl:process.env.PUBLIC_URL||`${req.protocol}://${req.get("host")}`,aiEnabled}));
app.get("/api/report",async(_req,res)=>{const report=hub.world.reportSummary();report.narrative=await narrateReport(report);res.json(report);});
const root=resolve(dirname(fileURLToPath(import.meta.url)),"../dist");if(process.env.NODE_ENV==="production"&&existsSync(root)){app.use(express.static(root));app.get(/^(?!\/api|\/socket\.io).*/,(_req,res)=>res.sendFile(resolve(root,"index.html")));}
const port=Number(process.env.PORT)||3000;http.listen(port,()=>console.log(`PULSE server listening on ${port}`));
process.on("SIGINT",()=>{io.close();http.close(()=>process.exit(0));});
