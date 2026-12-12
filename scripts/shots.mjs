// Design-review screenshots: drives headless Chrome over CDP against a running server (npm start, :3000).
// Usage: node scripts/shots.mjs [outDir]
import { spawn } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { io } from "socket.io-client";

const BASE = process.env.BASE ?? "http://localhost:3000";
const OUT = path.resolve(process.argv[2] ?? "docs/screens");
const CHROME = process.env.CHROME ?? "C:/Program Files/Google/Chrome/Application/chrome.exe";
const PORT = Number(process.env.CDP_PORT ?? 9333);
fs.mkdirSync(OUT, { recursive: true });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const profileDir = fs.mkdtempSync(path.join(os.tmpdir(), "pulse-shots-"));
const chrome = spawn(CHROME, [`--headless=new`, `--remote-debugging-port=${PORT}`, `--user-data-dir=${profileDir}`, "--no-first-run", "--hide-scrollbars", "--force-device-scale-factor=1", "about:blank"], { stdio: "ignore" });

let ws, id = 0;
const pending = new Map();
async function connect() {
  for (let i = 0; i < 40; i++) {
    try {
      const list = await (await fetch(`http://127.0.0.1:${PORT}/json`)).json();
      const page = list.find((t) => t.type === "page");
      if (page) { ws = new WebSocket(page.webSocketDebuggerUrl); break; }
    } catch {}
    await sleep(250);
  }
  await new Promise((r) => ws.addEventListener("open", r));
  ws.addEventListener("message", (e) => { const m = JSON.parse(e.data); if (m.id && pending.has(m.id)) { pending.get(m.id)(m); pending.delete(m.id); } });
}
const cdp = (method, params = {}) => new Promise((res) => { const i = ++id; pending.set(i, res); ws.send(JSON.stringify({ id: i, method, params })); });
const evaluate = async (expression) => (await cdp("Runtime.evaluate", { expression, awaitPromise: true, returnByValue: true })).result?.result?.value;
async function viewport(width, height, mobile) {
  await cdp("Emulation.setDeviceMetricsOverride", { width, height, deviceScaleFactor: mobile ? 2 : 1, mobile });
  await cdp("Emulation.setTouchEmulationEnabled", { enabled: mobile });
}
async function go(url, wait = 2500) { await cdp("Page.navigate", { url: BASE + url }); await sleep(wait); }
async function shot(name, fullPage = false) {
  const params = { format: "png" };
  if (fullPage) {
    const { result } = await cdp("Page.getLayoutMetrics");
    params.clip = { x: 0, y: 0, width: result.cssContentSize.width, height: result.cssContentSize.height, scale: 1 };
    params.captureBeyondViewport = true;
  }
  const r = await cdp("Page.captureScreenshot", params);
  fs.writeFileSync(path.join(OUT, `${name}.png`), Buffer.from(r.result.data, "base64"));
  console.log("shot", name);
}
const clickText = (txt) => evaluate(`(() => { const el = [...document.querySelectorAll('button,a')].find(b => b.innerText.trim().toUpperCase().includes(${JSON.stringify(txt.toUpperCase())})); if (el) { el.click(); return true } return false })()`);
const clickTestId = (id) => evaluate(`(() => { const el = document.querySelector('[data-testid="${id}"]'); if (el) { el.click(); return true } return false })()`);

// ops socket for director actions
const ops = io(BASE, { transports: ["websocket"] });
let world = null;
ops.on("world", (w) => (world = w));
ops.emit("hello", { deviceId: "shots-ops", role: "ops" });

await connect();
await cdp("Page.enable");
await cdp("Runtime.enable");

// ---------- reset ----------
ops.emit("ops:demo", { type: "reset" });
await sleep(800);

// ---------- landing ----------
await viewport(1440, 900, false);
await go("/");
await shot("landing-1440");

// ---------- phone ----------
await viewport(375, 812, true);
await go("/p", 500);
await evaluate("localStorage.clear()");
await go("/p", 2000);
await shot("p-01-onboarding-lang");
await clickTestId("onboarding-language-en"); await sleep(200); await clickTestId("onboarding-language-ro"); await sleep(200);
const advanced = await evaluate(`(() => { const b=document.querySelector('[data-testid="onboarding-next"]'); b && b.click(); return b && b.innerText })()`);
await sleep(600); await shot("p-02-onboarding-ticket");
await clickTestId("onboarding-next");
await sleep(600); await shot("p-03-onboarding-consent");
await clickTestId("onboarding-next"); await sleep(2500);
await shot("p-04-home");
await evaluate("window.scrollTo(0,0); true");
await sleep(100);
const deviceId = await evaluate("localStorage.getItem('pulse.deviceId')");
console.log("device", deviceId, "advanced:", advanced);

ops.emit("ops:demo", { type: "end_set_now" });
await sleep(1500);
const previousQuestionId = await evaluate(`document.querySelector('[data-testid="lockscreen"]')?.dataset.questionId ?? null`);
const questionSentAt = Date.now();
ops.emit("ops:demo", { type: "fire_question", facilityId: "wc_lidl" });
let lockState = null;
while (Date.now() - questionSentAt < 1000) {
  lockState = await evaluate(`(() => { const el=document.querySelector('[data-testid="lockscreen"]'); if(!el)return null; const r=el.getBoundingClientRect(),s=getComputedStyle(el); return {visible:s.display!=="none"&&s.visibility!=="hidden"&&Number(s.opacity)>.95&&Number(s.zIndex)>=50&&r.x<=1&&r.y<=1&&r.width>=innerWidth-1&&r.height>=innerHeight-1&&[...(el.querySelectorAll('button'))].some(b=>b.innerText.trim().startsWith("Mare"))&&el.dataset.questionId!==${JSON.stringify(previousQuestionId)},opacity:Number(s.opacity),questionId:el.dataset.questionId,position:s.position,x:r.x,y:r.y,width:r.width,height:r.height,zIndex:s.zIndex,text:el.innerText.slice(0,120)} })()`);
  if (lockState?.visible) break;
  await sleep(40);
}
if (!lockState?.visible) throw new Error(`lockscreen did not become visible within 1 second after fire_question: ${JSON.stringify(lockState)}`);
console.log("lockscreen visible", JSON.stringify(lockState));
await shot("p-06-lockscreen");
await evaluate(`(() => { const root=document.querySelector('[data-testid="lockscreen"]'); const button=[...(root?.querySelectorAll('button')??[])].find(b=>b.innerText.trim().startsWith("Mare")); button?.click(); return !!button; })()`); await sleep(500);
await shot("p-07-thanks");
await sleep(2500);

// resolve open clusters -> loop closure toast
for (const c of world?.clusters ?? []) if (c.status !== "resolved") { ops.emit("ops:fix:approve", { clusterId: c.id }); }
await sleep(600);
for (const c of world?.clusters ?? []) if (c.status !== "resolved") ops.emit("ops:cluster:resolve", { clusterId: c.id });
await sleep(1500);
await shot("p-08-loop-toast");

// 5 more validated reports from this device, then the wheel
const phone = io(BASE, { transports: ["websocket"] });
phone.emit("hello", { deviceId, role: "public" });
await sleep(500);
for (const f of ["wc_lidl", "wc_beach", "bar_central", "food_court", "gate_b", "wc_ring"]) {
  phone.emit("report", { reportId: `shot-${f}-${Date.now()}`, facilityId: f, level: "M", clientAt: 0 });
  await sleep(1000);
}
await go("/p", 2500);
await shot("p-09-home-spin-ready");
await go("/p/roata", 2000);
await shot("p-10-wheel");
await clickTestId("spin-now"); await sleep(5500);
await shot("p-11-wheel-result");
await clickTestId("wheel-odds"); await sleep(600);
await shot("p-12-odds");
await go("/p", 2500);
await shot("p-05-home-full", true);
await evaluate("window.scrollTo(0,0); true");

// ---------- ops ----------
for (const [w, h] of [[1440, 900], [1920, 1080]]) {
  await viewport(w, h, false);
  ops.emit("ops:demo", { type: "end_set_now" });
  await go("/ops", 8500);
  await shot(`ops-live-${w}`);
  if (w === 1920) {
    await go("/ops?map=real", 8500); await shot("ops-live-real-1920");
    await go("/ops?map=schema", 1500); await shot("ops-live-schema-1920");
  }
  await go("/ops/incidente", 2000); await shot(`ops-incidente-${w}`);
  await go("/ops/planb", 1500);
  ops.emit("ops:planb:run", { scenario: { kind: "artist_delay", slotId: "m4", delayMin: 20 } });
  await sleep(2500); await shot(`ops-planb-${w}`);
  await go("/ops/ab", 1500);
  ops.emit("ops:ab:run", { kind: "toilet" });
  await sleep(7000); await shot(`ops-ab-${w}`);
  await go("/ops/roata", 2000); await shot(`ops-roata-${w}`);
  await go("/ops/raport", 3500); await shot(`ops-raport-${w}`);
  await evaluate("window.scrollTo(0, document.documentElement.scrollHeight)"); await sleep(400); await shot(`ops-raport-lower-${w}`);
  await evaluate("window.scrollTo(0, 0)");
  await go("/ops/demo", 1500); await shot(`ops-demo-${w}`);
}

ops.close(); phone.close(); ws.close(); chrome.kill();
console.log("done ->", OUT);
process.exit(0);
