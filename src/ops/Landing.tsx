import { Link } from "react-router-dom";
import { useReducedMotion } from "motion/react";
import { ArrowRight } from "lucide-react";
import { QRCodeSVG } from "qrcode.react";
import { Logo } from "@/ui/Logo";

// Editorial landing: one idea per block, left-aligned, a single ECG line as the only ornament.
const STEPS: [string, string, string][] = [
  ["01", "Simte", "Senzori la porți și baruri, plus un tap de la oamenii din zonă."],
  ["02", "Decide", "Grupează semnalele și propune o soluție, simulată înainte."],
  ["03", "Acționează", "Echipa primește sarcina, publicul primește o alternativă."],
  ["04", "Închide bucla", "Cine a raportat află în cât timp s-a rezolvat."],
];

export default function Landing() {
  const reduce = useReducedMotion();
  const phoneUrl = `${window.location.origin}/p`;
  return <main className="relative min-h-screen overflow-hidden bg-bg text-ink">
    <div className="relative mx-auto flex min-h-screen max-w-[1180px] flex-col px-8 py-10 lg:px-12">
      <header className="flex items-center justify-between">
        <Logo size={30} />
        <nav className="flex items-center gap-6 text-[13px] text-ink-2">
          <Link to="/p" className="hover:text-ink">Aplicația publicului</Link>
          <Link to="/ops" className="hover:text-ink">Dashboard</Link>
        </nav>
      </header>

      <section className="mt-auto grid items-end gap-12 pb-10 pt-16 lg:grid-cols-[1fr_auto]">
        <div>
          <p className="label-mono">Concept pentru Beach, Please! și NIBIRU</p>
          <h1 className="display mt-4 text-[clamp(3.25rem,8.5vw,7.5rem)] leading-[.88]">Sistemul nervos<br />al festivalului.</h1>
          <p className="mt-7 max-w-[560px] text-[17px] leading-[1.6] text-ink-2">
            Pulse vede unde se formează cozile înainte să se vadă din scenă, trimite oamenii proporțional ca să nu apară cozi noi și le spune celor care au raportat când problema a fost rezolvată.
          </p>
          <div className="mt-9 flex flex-wrap items-center gap-6">
            <Link to="/ops" className="inline-flex items-center gap-2 rounded-md bg-neon px-5 py-3 text-[14px] font-semibold text-on-neon hover:bg-neon-soft">Deschide dashboard-ul <ArrowRight size={16} /></Link>
            <Link to="/p" className="text-[14px] text-ink underline decoration-line-strong underline-offset-[6px] hover:decoration-ink">Intră ca participant</Link>
          </div>
        </div>
        <figure className="w-[188px] shrink-0">
          <div className="rounded-md bg-white p-3"><QRCodeSVG value={phoneUrl} size={164} className="h-auto w-full" /></div>
          <figcaption className="mt-3 text-[13px] leading-snug text-ink-2">Pe telefon: scanează și răspunde la prima întrebare.</figcaption>
          <p className="mt-1 break-all font-mono text-[10.5px] text-muted">{phoneUrl.replace(/^https?:\/\//, "")}</p>
        </figure>
      </section>

      {/* the one ornament: a live ECG trace used as the divider */}
      <svg aria-hidden className="pointer-events-none -mx-8 h-12 w-[calc(100%+4rem)] lg:-mx-12 lg:w-[calc(100%+6rem)]" viewBox="0 0 1200 48" preserveAspectRatio="none">
        <path d="M0 40 H520 L532 40 L544 37 L556 6 L570 47 L584 28 L596 40 H1200" fill="none" stroke="var(--color-neon)" strokeOpacity=".7" strokeWidth="1.25" vectorEffect="non-scaling-stroke"
          />
      </svg>
      <section className="grid grid-cols-2 lg:grid-cols-4">
        {STEPS.map(([n, title, body], i) => <div key={n} className={`py-5 pr-6 ${i > 0 ? "lg:border-l lg:border-line lg:pl-6" : ""}`}>
          <div className="font-mono text-[11px] text-muted">{n}</div>
          <div className="mt-2 text-[15px] font-semibold">{title}</div>
          <p className="mt-1 text-[13px] leading-relaxed text-muted">{body}</p>
        </div>)}
      </section>

      <footer className="mt-6 flex justify-between font-mono text-[10.5px] text-muted"><span>hackstage.ai · 2026</span><span>Costinești · RO · EN · BG · HU</span></footer>
    </div>
    <style>{"@keyframes landing-ecg{from{stroke-dashoffset:1200}to{stroke-dashoffset:-1200}}"}</style>
  </main>;
}
