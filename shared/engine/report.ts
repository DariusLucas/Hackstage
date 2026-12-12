import type { PostEventReport, Report, Facility, DeviceProfile, TicketType, LineupSlot } from "../types";
import { STAGES } from "../venue";
import { formatClock } from "../time";

export function buildPostEventReport(
  history: { t: number; waits: Record<string, number> }[],
  reports: Report[], facilities: Facility[], profiles: Map<string, DeviceProfile> = new Map(),
  lineup: LineupSlot[] = [], loopsClosed = 0, medianResolveMin = 0,
): PostEventReport {
  const problems = facilities.map(f => {
    const series = history.map(x => x.waits[f.id] ?? 0);
    const peak = Math.max(0, ...series);
    const peakAt = history[series.indexOf(peak)]?.t ?? 0;
    const critical = series.filter(x => x > 15).length;
    const trigger = lineup.filter(s => s.end <= peakAt && peakAt - s.end <= 25).sort((a, b) => b.end - a.end)[0];
    const stage = STAGES.find(s => s.id === trigger?.stageId);
    const from = formatClock(trigger?.end ?? Math.max(0, peakAt - 25));
    const to = formatClock(trigger ? trigger.end + 25 : peakAt);
    const tickets = new Map<TicketType, number>();
    for (const r of reports.filter(x => x.facilityId === f.id)) {
      const ticket = profiles.get(r.deviceId)?.ticket ?? "GA";
      tickets.set(ticket, (tickets.get(ticket) ?? 0) + 1);
    }
    const topTicket = [...tickets].sort((a, b) => b[1] - a[1])[0]?.[0] ?? "GA";
    return {
      facilityId: f.id,
      pattern: trigger ? `dup\u0103 setul ${trigger.artist} (${stage?.name ?? "scen\u0103"}), ${from}\u2013${to}` : `interval ${from}\u2013${to}`,
      peakWaitMin: Math.round(peak), criticalMinutes: critical, topTicket,
      recommendation: f.kind === "toilet" ? `+${Math.max(1, Math.ceil(peak / 10))} cabine` : f.kind === "bar" ? "+2 barmani \u00een v\u00e2rf" : "Preg\u0103te\u0219te capacitate suplimentar\u0103",
    };
  }).filter(problem => problem.peakWaitMin > 0)
    .sort((a, b) => b.peakWaitMin - a.peakWaitMin || b.criticalMinutes - a.criticalMinutes)
    .slice(0, 10).map((x, i) => ({ rank: i + 1, ...x }));
  // Absolute festival time: bucket i covers t in [i*15, (i+1)*15) for t = 0..420 (28 buckets).
  // A bucket with no history yet holds NO_DATA (-1) so the UI can render it as "future".
  const bucketMin = 15, buckets = 28;
  const heat = facilities.map(f => ({ facilityId: f.id, buckets: Array.from({ length: buckets }, (_, i) => {
    const group = history.filter(h => h.t >= i * bucketMin && h.t < (i + 1) * bucketMin);
    return group.length ? group.reduce((n, h) => n + (h.waits[f.id] ?? 0), 0) / group.length : -1;
  }) }));
  const worst = problems[0];
  const triggered = problems.find(problem => problem.pattern.startsWith("dup\u0103 setul"));
  const narrative = worst
    ? `Punctul cu cea mai mare presiune a fost ${facilities.find(f => f.id === worst.facilityId)?.short}, cu un vârf de ${worst.peakWaitMin} minute (${worst.pattern}). Au fost închise ${loopsClosed} bucle, iar timpul median de rezolvare a fost ${medianResolveMin} minute.\n\n${triggered && triggered.facilityId !== worst.facilityId ? `Un alt val a urmat ${triggered.pattern}. ` : ""}Pentru următoarea ediție, ${worst.recommendation} și verifică timpul de așteptare în aceeași fereastră de 25 de minute după set.`
    : `Nu s-au înregistrat cozi în fereastra raportului. Au fost închise ${loopsClosed} bucle, iar timpul median de rezolvare a fost ${medianResolveMin} minute.\n\nPăstrează monitorizarea punctelor și compară următoarele raportări cu fereastra de 25 de minute după fiecare set.`;
  return { topProblems: problems, heat, bucketStartT: 0, bucketMin, narrative,
    totals: { reports: reports.length, validatedReports: reports.filter(r => r.validated).length, questionsSent: 0, loopsClosed, medianResolveMin } };
}
