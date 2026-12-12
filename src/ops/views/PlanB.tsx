import { useState } from "react";
import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import { Bar, BarChart, CartesianGrid, Cell, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { Clock3, DoorOpen, CloudRain, LockKeyhole, Check, Sparkles } from "lucide-react";
import { formatClock } from "@shared/time";
import { LINEUP } from "@shared/venue";
import type { PlanBScenario, TicketType } from "@shared/types";
import { useOpsPulse } from "../data";
import { Btn, Card, cx, Eyebrow } from "../kit/primitives";
import { CountUp } from "../kit/CountUp";
import { chartTheme } from "../kit/chartTheme";
import { locale, useOpsLang } from "../i18n";

const L = {
  ro: {
    sub: "scenarii operaționale", kinds: { artist_delay: "Artist întârziat", gate_moved: "Poartă mutată", rain: "Ploaie" } as Record<string, string>, configure: "Configurează scenariul",
    artist: "Artist", delay: "Întârziere", from: "Din", to: "Spre", gateA: "Poartă A", gateB: "Poartă B", ticket: "Tip bilet", intensity: "Intensitate", heavy: "Ploaie puternică", light: "Ploaie ușoară", duration: "Durată",
    simulate: "Simulează impactul", approvalTitle: "Aprobare pentru mesaje critice", approvalText: "Trimite numai după ce operatorul aprobă manual fiecare șablon de siguranță și acces.", ready: "Toate aprobările sunt gata", waiting: "Așteaptă aprobarea umană",
    prepare: "Pregătește scenariul", prepareText: "Alege un eveniment și simulează schimbarea. Vezi sloturile afectate, mesajele și costul estimat înainte de trimitere.",
    affectedSlots: "Sloturi afectate", impact: "Impact în program", before: "ÎNAINTE", after: "DUPĂ PLAN B", schedule: "Program", wave: "Val",
    notices: "Notificări pregătite", critical: "CRITIC", aiAdapted: "adaptat AI", template: "Șablon", approved: "Aprobat", approve: "Aprobă",
    costs: "Costul fiecărei opțiuni", costsHint: "compensații estimate", estCost: "Cost estimat", eligible: "eligibili", total: "Total estimat", sent: "Notificări trimise", send: "Trimite notificările",
    comp: {} as Record<string, string>,
  },
  en: {
    sub: "operational scenarios", kinds: { artist_delay: "Artist delayed", gate_moved: "Gate moved", rain: "Rain" } as Record<string, string>, configure: "Set up the scenario",
    artist: "Artist", delay: "Delay", from: "From", to: "To", gateA: "Gate A", gateB: "Gate B", ticket: "Ticket type", intensity: "Intensity", heavy: "Heavy rain", light: "Light rain", duration: "Duration",
    simulate: "Simulate the impact", approvalTitle: "Approval for critical messages", approvalText: "Sends only after the operator approves each safety and access template by hand.", ready: "All approvals done", waiting: "Waiting for human approval",
    prepare: "Prepare the scenario", prepareText: "Pick an event and simulate the change. See the affected slots, the messages and the estimated cost before sending.",
    affectedSlots: "Affected slots", impact: "Schedule impact", before: "BEFORE", after: "AFTER PLAN B", schedule: "Schedule", wave: "Wave",
    notices: "Prepared notifications", critical: "CRITICAL", aiAdapted: "AI adapted", template: "Template", approved: "Approved", approve: "Approve",
    costs: "Cost of each option", costsHint: "estimated compensations", estCost: "Estimated cost", eligible: "eligible", total: "Estimated total", sent: "Notifications sent", send: "Send notifications",
    comp: { voucher: "Drink voucher 10 lei", fastlane: "Bar Fast Lane 1h", merch: "15% merch discount", entry_fastlane: "Entry Fast Lane", shuttle: "Golf-cart shuttle", poncho: "Free poncho", tea: "Hot tea happy hour" } as Record<string, string>,
  },
};

export function PlanB({ pulse }: { pulse: ReturnType<typeof useOpsPulse> }) {
  const w = pulse.world!;
  const [kind, setKind] = useState<PlanBScenario["kind"]>("artist_delay");
  const [slot, setSlot] = useState("m4");
  const [delay, setDelay] = useState(20);
  const [lang, setLang] = useState("ro");
  const [approved, setApproved] = useState<Record<string, boolean>>({});
  const [gate, setGate] = useState("gate_nw");
  const [toGate, setToGate] = useState("gate_se");
  const [ticket, setTicket] = useState<TicketType>("GA");
  const [rain, setRain] = useState<"light" | "heavy">("heavy");
  const [duration, setDuration] = useState(60);
  const reduce = useReducedMotion();
  const ol = useOpsLang();
  const t = L[ol];
  const nf = (n: number) => n.toLocaleString(locale(ol));
  const compLabel = (id: string, label: string) => t.comp[id] ?? label;
  const plan = w.planB;

  const simulate = () =>
    pulse.runPlanB(
      kind === "artist_delay"
        ? { kind, slotId: slot, delayMin: delay }
        : kind === "gate_moved"
          ? { kind, fromFacilityId: gate, toFacilityId: toGate, ticket }
          : { kind, intensity: rain, durationMin: duration },
    );

  const critical = plan?.messages.map((m, i) => ({ m, i })).filter((x) => x.m.critical) ?? [];
  const ready = critical.every(({ m, i }) => m.approved || approved[String(i)]);
  const total = plan?.compensations.filter((c) => c.enabled).reduce((n, c) => n + c.totalLei, 0) ?? 0;
  const selected = LINEUP.find((x) => x.id === slot);
  const slotEnd = selected?.end ?? 335;
  const costs = plan?.compensations.map((c) => ({ name: compLabel(c.id, c.label), amount: c.enabled ? c.totalLei : 0, fill: c.enabled ? c.totalLei : 0 })) ?? [];

  return (
    <div className="grid grid-cols-12 gap-4 pb-6">
      <div className="col-span-12 lg:col-span-4 space-y-3">
        <div className="flex items-baseline justify-between">
          <h1 className="display text-[32px] leading-none lg:text-[40px]">Plan B</h1>
          <span className="font-mono text-[11px] text-muted">{t.sub}</span>
        </div>

        <div className="grid grid-cols-3 gap-2">
          {([
            ["artist_delay", t.kinds.artist_delay!, Clock3],
            ["gate_moved", t.kinds.gate_moved!, DoorOpen],
            ["rain", t.kinds.rain!, CloudRain],
          ] as const).map(([k, label, Icon]) => (
            <button
              key={k}
              type="button"
              onClick={() => setKind(k)}
              className={cx("min-h-[76px] rounded-lg border p-3 text-left transition", kind === k ? "border-neon bg-neon/5" : "border-line bg-surface hover:bg-surface-2")}
            >
              <Icon size={17} className={kind === k ? "text-neon" : "text-muted"} />
              <div className="mt-2 text-[11.5px] font-semibold">{label}</div>
            </button>
          ))}
        </div>

        <Card>
          <h2 className="h-section">{t.configure}</h2>
          {kind === "artist_delay" ? (
            <div className="mt-3 space-y-3">
              <label className="block text-xs text-muted">
                {t.artist}
                <select value={slot} onChange={(e) => setSlot(e.target.value)} className="mt-1 h-10 w-full rounded-md border border-line bg-surface-2 px-3 text-ink">
                  {LINEUP.map((s) => <option key={s.id} value={s.id}>{s.artist}</option>)}
                </select>
              </label>
              <label className="block text-xs text-muted">
                {t.delay} · <b className="font-mono text-ink">{delay} min</b>
                <input type="range" min="5" max="60" step="5" value={delay} onChange={(e) => setDelay(+e.target.value)} className="mt-3 w-full accent-neon" />
              </label>
            </div>
          ) : kind === "gate_moved" ? (
            <div className="mt-3 grid grid-cols-2 gap-2">
              <label className="text-xs text-muted">
                {t.from}
                <select value={gate} onChange={(e) => setGate(e.target.value)} className="mt-1 w-full rounded bg-surface-2 p-2 text-ink">
                  <option value="gate_nw">{t.gateA}</option>
                  <option value="gate_se">{t.gateB}</option>
                </select>
              </label>
              <label className="text-xs text-muted">
                {t.to}
                <select value={toGate} onChange={(e) => setToGate(e.target.value)} className="mt-1 w-full rounded bg-surface-2 p-2 text-ink">
                  <option value="gate_nw">{t.gateA}</option>
                  <option value="gate_se">{t.gateB}</option>
                </select>
              </label>
              <label className="col-span-2 text-xs text-muted">
                {t.ticket}
                <select value={ticket} onChange={(e) => setTicket(e.target.value as TicketType)} className="mt-1 w-full rounded bg-surface-2 p-2 text-ink">
                  {["GA", "GOLDEN", "VIP", "CAMPING"].map((t) => <option key={t}>{t}</option>)}
                </select>
              </label>
            </div>
          ) : (
            <div className="mt-3 space-y-3">
              <label className="block text-xs text-muted">
                {t.intensity}
                <select value={rain} onChange={(e) => setRain(e.target.value as "light" | "heavy")} className="mt-1 w-full rounded bg-surface-2 p-2 text-ink">
                  <option value="heavy">{t.heavy}</option>
                  <option value="light">{t.light}</option>
                </select>
              </label>
              <label className="block text-xs text-muted">
                {t.duration} · {duration} min
                <input type="range" min="15" max="120" step="15" value={duration} onChange={(e) => setDuration(+e.target.value)} className="mt-2 w-full accent-neon" />
              </label>
            </div>
          )}
          <Btn className="mt-4 w-full" onClick={simulate}>{t.simulate}</Btn>
        </Card>

        <Card className="border-warn/30">
          <div className="flex items-center gap-2 text-warn">
            <LockKeyhole size={15} />
            <span className="text-[12.5px] font-semibold">{t.approvalTitle}</span>
          </div>
          <p className="mt-1.5 text-xs leading-5 text-muted">{t.approvalText}</p>
          <div className={cx("mt-2 font-mono text-xs", ready ? "text-neon" : "text-warn")}>
            {ready ? t.ready : t.waiting}
          </div>
        </Card>
      </div>

      <div className="col-span-12 lg:col-span-8 space-y-3">
        {!plan ? (
          <Card className="flex min-h-[72vh] flex-col items-center justify-center text-center">
            <h2 className="display text-3xl">{t.prepare}</h2>
            <p className="mt-2 max-w-md text-sm text-muted">{t.prepareText}</p>
          </Card>
        ) : (
          <>
            <Card>
              <div className="flex items-center justify-between">
                <h2 className="h-section">{kind === "artist_delay" ? t.affectedSlots : t.impact}</h2>
                <span className="font-mono text-[12px] font-semibold text-warn">+{kind === "artist_delay" ? delay : 0} MIN</span>
              </div>
              <div className="mt-3 grid grid-cols-[90px_1fr] items-center gap-x-3 gap-y-2 text-[10px]">
                <span className="text-muted">{t.before}</span>
                <div className="relative h-8 rounded bg-surface-2">
                  <div className="absolute inset-y-1 left-[28%] flex items-center rounded bg-info/20 px-2 text-info" style={{ width: "34%" }}>
                    {selected?.artist ?? t.schedule} · {formatClock(selected?.start ?? slotEnd - 60)}–{formatClock(slotEnd)}
                  </div>
                </div>
                <span className="text-neon">{t.after}</span>
                <div className="relative h-8 rounded bg-surface-2">
                  <motion.div initial={false} animate={{ left: `${Math.min(58, 28 + delay * .35)}%`, width: "34%" }} transition={{ type: "spring", stiffness: 90, damping: 18 }} className="absolute inset-y-1 flex items-center rounded-[3px] border border-warn/60 bg-warn/10 px-2 text-ink">
                    {selected?.artist ?? t.schedule} · {formatClock(selected?.start ?? slotEnd - 60)}–{formatClock(slotEnd + delay)}
                  </motion.div>
                  <motion.div initial={false} animate={{ left: `${Math.min(92, 62 + delay * .35)}%` }} transition={{ type: "spring", stiffness: 90, damping: 18 }} className="absolute -top-1 bottom-0 border-l border-dashed border-warn">
                    <span className="absolute top-8 whitespace-nowrap text-[9px] text-warn">{t.wave} {formatClock(slotEnd + delay)}</span>
                  </motion.div>
                </div>
              </div>

              {/* Unified 4-column ticket bar instead of 4 nested cards */}
              <div className="mt-4 grid grid-cols-2 gap-y-3 lg:grid-cols-4 lg:gap-y-0 lg:divide-x divide-line rounded-md border border-line bg-surface-2">
                {plan.affected.map((a) => (
                  <div key={a.ticket} className="p-2.5">
                    <Eyebrow>{a.ticket}</Eyebrow>
                    <div className="mt-1 font-mono text-lg font-semibold tabular-nums text-ink">{nf(a.count)}</div>
                    <div className="mt-2 h-1 rounded bg-line">
                      <motion.div initial={{ width: 0 }} animate={{ width: `${Math.min(100, a.count / 320)}%` }} className="h-full rounded bg-ink-2" />
                    </div>
                  </div>
                ))}
              </div>
            </Card>

            <Card>
              <div className="flex items-center justify-between">
                <h2 className="h-section">{t.notices}</h2>
                <div className="flex overflow-hidden rounded-md border border-line-strong">
                  {["ro", "en", "bg", "hu"].map((x) => (
                    <button onClick={() => setLang(x)} key={x} className={cx("border-l border-line-strong px-2.5 py-1 font-mono text-[11px] uppercase first:border-l-0 transition-colors", lang === x ? "bg-ink text-bg font-semibold" : "text-muted hover:text-ink")}>
                      {x}
                    </button>
                  ))}
                </div>
              </div>
              <AnimatePresence mode="wait">
                <motion.div key={lang} initial={reduce ? false : { opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -4 }} transition={{ duration: reduce ? 0 : .18 }} className="mt-3 grid grid-cols-2 gap-2.5">
                  {plan.messages.map((m, index) => ({ m, index })).filter(({ m }) => m.lang === lang).map(({ m, index }) => (
                    <div key={m.ticket} className="rounded-md border border-line bg-surface-2 p-3">
                      <div className="flex items-center justify-between">
                        <b className="font-mono text-xs">{m.ticket}</b>
                        {m.critical ? (
                          <span className="flex items-center gap-1 font-mono text-[9.5px] text-warn"><LockKeyhole size={11} /> {t.critical}</span>
                        ) : m.aiAdapted ? (
                          <span className="flex items-center gap-1 font-mono text-[9.5px] text-info"><Sparkles size={11} /> {t.aiAdapted}</span>
                        ) : (
                          <span className="font-mono text-[9.5px] text-muted">{t.template}</span>
                        )}
                      </div>
                      <p className="mt-2 text-[12px] leading-relaxed text-ink-2">{m.text}</p>
                      {m.critical && (
                        <button
                          onClick={() => { setApproved((a) => ({ ...a, [String(index)]: true })); pulse.approvePlanBMessage(index); }}
                          className={cx("mt-2.5 flex items-center gap-1 rounded px-2.5 py-1 font-mono text-[10.5px] font-semibold", m.approved || approved[String(index)] ? "border border-neon/60 text-neon" : "border border-line-strong text-ink hover:border-ink-2")}
                        >
                          {m.approved || approved[String(index)] ? <><Check size={12} /> {t.approved}</> : <><LockKeyhole size={11} /> {t.approve}</>}
                        </button>
                      )}
                    </div>
                  ))}
                </motion.div>
              </AnimatePresence>
            </Card>

            <Card>
              <div className="flex items-baseline justify-between">
                <h2 className="h-section">{t.costs}</h2>
                <span className="font-mono text-[11px] text-muted">{t.costsHint}</span>
              </div>
              <div className="mt-2.5 h-[110px]">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={costs} margin={{ left: -10, right: 8, top: 4, bottom: 0 }}>
                    <CartesianGrid {...chartTheme.grid} />
                    <XAxis dataKey="name" tick={chartTheme.tick} />
                    <YAxis tick={chartTheme.tick} />
                    <Tooltip contentStyle={chartTheme.tooltip.contentStyle} formatter={(v) => `${nf(Number(v ?? 0))} lei`} />
                    <Bar dataKey="amount" name={t.estCost} radius={[2, 2, 0, 0]} barSize={40}>
                      {costs.map((c) => <Cell key={c.name} fill={c.fill ? "var(--color-ink-2)" : "var(--color-line-strong)"} fillOpacity={c.fill ? .65 : 1} />)}
                    </Bar>
                  </BarChart>
                </ResponsiveContainer>
              </div>
              {plan.compensations.map((c) => (
                <div key={c.id} className="grid grid-cols-[24px_1fr_80px_100px] items-center gap-2 border-t border-line py-2 text-xs">
                  <input type="checkbox" checked={c.enabled} onChange={(e) => pulse.togglePlanBComp(c.id, e.target.checked)} className="accent-neon" />
                  <span>{compLabel(c.id, c.label)} <span className="text-muted">· {nf(c.eligibleCount)} {t.eligible}</span></span>
                  <label className="font-mono text-[10px]">
                    {Math.round(c.redemptionRate * 100)}%
                    <input type="range" min="0" max="100" defaultValue={c.redemptionRate * 100} className="w-full accent-neon" />
                  </label>
                  <b className="text-right font-mono">{c.enabled ? nf(c.totalLei) : "—"} lei</b>
                </div>
              ))}
            </Card>

            {/* Clean non-overlapping summary & send bar outside the compensations Card */}
            <div className="mt-4 flex items-center justify-between rounded-lg border border-line-strong bg-surface px-4 py-3">
              <div>
                <Eyebrow>{t.total}</Eyebrow>
                <div className="display mt-0.5 text-3xl"><CountUp value={total} format="lei" /></div>
              </div>
              <Btn disabled={!ready} onClick={() => pulse.sendPlanB()}>
                {plan.status === "sent" ? t.sent : t.send}
              </Btn>
            </div>
          </>
        )}
      </div>
    </div>
  );
}
