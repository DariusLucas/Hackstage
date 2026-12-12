import { useEffect, useRef, useState, type CSSProperties, type PointerEvent as ReactPointerEvent, type ReactNode } from "react";
import { Link } from "react-router-dom";
import { motion, useMotionValue, useReducedMotion, useScroll, useSpring, useTransform } from "motion/react";
import { ArrowRight, Megaphone, Radio, Smartphone, Users } from "lucide-react";
import { QRCodeSVG } from "qrcode.react";
import { Logo, PulseMark } from "@/ui/Logo";
import { AnimatedBeam } from "@/components/magicui/animated-beam";
import { Iphone } from "@/components/magicui/iphone";
import { Particles } from "@/components/magicui/particles";

// The four steps really are a sequence (sense -> decide -> act -> close the loop), so they are numbered.
const STEPS: [string, string][] = [
  ["Simte", "Senzori la porți și baruri, plus un tap de la oamenii din zonă."],
  ["Explică", "Grupează semnalele și arată de unde vine coada și cât mai ține."],
  ["Acționează", "Organizatorii decid ce fac; publicul primește o alternativă doar când o trimit ei."],
  ["Închide bucla", "Cine a raportat află în cât timp s-a rezolvat."],
];

/** Renders a page at its real size (e.g. 390x844) and scales it to fit the box, so it lays out like on a real screen. */
function ScaledFrame({ src, title, width, height, lazy = false, interactive = true }: { src: string; title: string; width: number; height: number; lazy?: boolean; interactive?: boolean }) {
  const box = useRef<HTMLDivElement>(null);
  const [scale, setScale] = useState(0);
  useEffect(() => {
    const el = box.current; if (!el) return;
    const ro = new ResizeObserver(([e]) => setScale(e.contentRect.width / width));
    ro.observe(el); return () => ro.disconnect();
  }, [width]);
  return <div ref={box} className="relative h-full w-full overflow-hidden" style={{ aspectRatio: `${width} / ${height}` }}>
    {scale > 0 && <iframe title={title} src={src} loading={lazy ? "lazy" : undefined} tabIndex={interactive ? undefined : -1} className={`absolute left-0 top-0 origin-top-left border-0 bg-bg ${interactive ? "" : "pointer-events-none"}`} style={{ width, height, transform: `scale(${scale})` }} />}
  </div>;
}

const beam = (from: string, to: string): CSSProperties => ({ "--beam-from": from, "--beam-to": to } as CSSProperties);

/** The live phone app inside a phone frame, turned in 3D. Scroll straightens it; the pointer tilts it. */
function HeroPhone() {
  const reduce = useReducedMotion();
  const ref = useRef<HTMLDivElement>(null);
  const { scrollYProgress } = useScroll({ target: ref, offset: ["start end", "end start"] });
  const baseY = useTransform(scrollYProgress, [0.3, 0.8], [reduce ? 0 : -22, 0]);
  const baseX = useTransform(scrollYProgress, [0.3, 0.8], [reduce ? 0 : 10, 0]);
  const lift = useTransform(scrollYProgress, [0.3, 1], [0, reduce ? 0 : -80]);
  const mx = useMotionValue(0), my = useMotionValue(0);
  const tiltY = useSpring(useTransform(mx, [-.5, .5], [-8, 8]), { stiffness: 120, damping: 20 });
  const tiltX = useSpring(useTransform(my, [-.5, .5], [6, -6]), { stiffness: 120, damping: 20 });
  const rotateY = useTransform(() => baseY.get() + tiltY.get());
  const rotateX = useTransform(() => baseX.get() + tiltX.get());
  const onMove = (e: ReactPointerEvent) => {
    if (reduce || e.pointerType !== "mouse") return;
    const r = e.currentTarget.getBoundingClientRect();
    mx.set((e.clientX - r.left) / r.width - .5); my.set((e.clientY - r.top) / r.height - .5);
  };
  return (
    <div ref={ref} onPointerMove={onMove} onPointerLeave={() => { mx.set(0); my.set(0); }} className="relative mx-auto w-[min(78vw,330px)]" style={{ perspective: 1400 }}>
      <div aria-hidden className="absolute inset-x-[-30%] bottom-[-8%] top-[20%] rounded-full bg-[radial-gradient(closest-side,rgb(162_89_255_/_.45),transparent)] blur-3xl" />
      <motion.div style={{ rotateY, rotateX, y: lift, transformStyle: "preserve-3d" }} className="relative">
        <Iphone className="drop-shadow-[0_40px_60px_rgba(0,0,0,.55)]">
          {/* Same origin, simulated data: the visitor sees the real phone app without joining the live demo. */}
          <ScaledFrame title="Aplicația Pulse pe telefon" src="/p?mock=1" width={390} height={844} />
        </Iphone>
      </motion.div>
    </div>
  );
}

/** Organizer dashboard rising out of the page: starts tipped back, lies flat as it scrolls into view. */
function DashboardStage() {
  const reduce = useReducedMotion();
  const ref = useRef<HTMLDivElement>(null);
  const { scrollYProgress } = useScroll({ target: ref, offset: ["start end", "center center"] });
  const rotateX = useTransform(scrollYProgress, [0, 1], [reduce ? 0 : 32, 0]);
  const scale = useTransform(scrollYProgress, [0, 1], [reduce ? 1 : .88, 1]);
  const y = useTransform(scrollYProgress, [0, 1], [reduce ? 0 : 60, 0]);
  return (
    <div ref={ref} style={{ perspective: 1600 }} className="relative">
      <motion.div style={{ rotateX, scale, y, transformOrigin: "50% 100%" }} className="relative overflow-hidden rounded-2xl border border-line-strong bg-bg shadow-[0_50px_120px_-40px_rgb(162_89_255_/_.55)]">
        <div className="flex h-8 items-center gap-1.5 border-b border-line bg-surface px-3">
          <i className="h-2.5 w-2.5 rounded-full bg-crit/70" /><i className="h-2.5 w-2.5 rounded-full bg-warn/70" /><i className="h-2.5 w-2.5 rounded-full bg-neon/70" />
          <span className="ml-3 truncate font-mono text-[11px] text-muted">pulse / ops</span>
        </div>
        {/* the real 1440px dashboard, scaled to the frame width */}
        <ScaledFrame title="Dashboard-ul organizatorilor" src="/ops?mock=1" width={1440} height={860} lazy interactive={false} />
      </motion.div>
    </div>
  );
}

function Node({ children, label, refEl, accent = false }: { children: ReactNode; label: string; refEl: React.RefObject<HTMLDivElement | null>; accent?: boolean }) {
  return (
    <div className="flex flex-col items-center gap-2">
      <div ref={refEl} className={`relative z-10 grid place-items-center rounded-2xl border bg-surface ${accent ? "h-20 w-20 border-neon/50 shadow-[0_0_40px_-10px_var(--color-neon)]" : "h-14 w-14 border-line-strong"}`}>{children}</div>
      <span className="text-[12px] text-ink-2">{label}</span>
    </div>
  );
}

/** Signals flow in from sensors and phones, Pulse decides, crews and the public get told. */
function SignalFlow() {
  const container = useRef<HTMLDivElement>(null);
  const sensors = useRef<HTMLDivElement>(null), phones = useRef<HTMLDivElement>(null);
  const core = useRef<HTMLDivElement>(null);
  const crews = useRef<HTMLDivElement>(null), crowd = useRef<HTMLDivElement>(null);
  const reduce = useReducedMotion();
  const common = { containerRef: container, pathColor: "var(--color-line-strong)", pathOpacity: 1, pathWidth: 1.5, duration: reduce ? 0 : 4 } as const;
  return (
    <div ref={container} className="relative flex items-center justify-between gap-4 rounded-3xl border border-line bg-surface/40 px-6 py-10 sm:px-12">
      <div className="flex flex-col gap-10">
        <Node refEl={sensors} label="Senzori"><Radio size={20} className="text-info" /></Node>
        <Node refEl={phones} label="Telefoane"><Smartphone size={20} className="text-info" /></Node>
      </div>
      <Node refEl={core} label="Pulse" accent><PulseMark size={40} /></Node>
      <div className="flex flex-col gap-10">
        <Node refEl={crews} label="Echipe"><Users size={20} className="text-stage-soft" /></Node>
        <Node refEl={crowd} label="Public"><Megaphone size={20} className="text-stage-soft" /></Node>
      </div>
      {!reduce && <>
        <AnimatedBeam {...common} fromRef={sensors} toRef={core} curvature={-40} gradientStartColor="#00f2ea" gradientStopColor="var(--color-neon)" />
        <AnimatedBeam {...common} fromRef={phones} toRef={core} curvature={40} gradientStartColor="#00f2ea" gradientStopColor="var(--color-neon)" delay={.6} />
        <AnimatedBeam {...common} fromRef={core} toRef={crews} curvature={-40} gradientStartColor="var(--color-neon)" gradientStopColor="#a259ff" delay={1.6} />
        <AnimatedBeam {...common} fromRef={core} toRef={crowd} curvature={40} gradientStartColor="var(--color-neon)" gradientStopColor="#a259ff" delay={2.2} />
      </>}
    </div>
  );
}

export default function Landing() {
  const reduce = useReducedMotion();
  const phoneUrl = `${window.location.origin}/p`;
  const hero = useRef<HTMLElement>(null);
  const { scrollYProgress } = useScroll({ target: hero, offset: ["start start", "end start"] });
  const beamsY = useTransform(scrollYProgress, [0, 1], [0, reduce ? 0 : 220]);
  const titleY = useTransform(scrollYProgress, [0, 1], [0, reduce ? 0 : -120]);
  const titleOpacity = useTransform(scrollYProgress, [0, .8], [1, reduce ? 1 : 0]);

  return <main className="relative min-h-screen overflow-x-clip bg-bg text-ink">
    <header className="glass fixed inset-x-0 top-0 z-30 border-b border-line">
      <div className="mx-auto flex h-16 max-w-[1180px] items-center justify-between px-5 lg:px-12">
        <Logo size={26} />
        <nav className="flex items-center gap-5 text-[13px] text-ink-2">
          <Link to="/p" className="hidden hover:text-ink sm:inline">Aplicația publicului</Link>
          <Link to="/ops" className="rounded-lg border border-line-strong px-3 py-1.5 hover:border-ink-2 hover:text-ink">Dashboard</Link>
        </nav>
      </div>
    </header>

    {/* Hero: headline on the left, the real phone app on the right. */}
    <section ref={hero} className="relative isolate overflow-hidden bg-gradient-to-b from-navy via-[#0a1230] to-bg pt-28 lg:pt-32">
      <motion.div aria-hidden style={{ y: beamsY }} className="pointer-events-none absolute inset-0 -z-10">
        <span className="stage-beam animate-beam-sway left-[-4%]" style={beam("-18deg", "2deg")} />
        <span className="stage-beam animate-beam-sway left-[30%] opacity-60 [animation-delay:-3s]" style={{ ...beam("-6deg", "10deg"), background: "linear-gradient(180deg, color-mix(in srgb, var(--color-neon) 20%, transparent), color-mix(in srgb, var(--color-neon) 4%, transparent) 55%, transparent 80%)" }} />
        <span className="stage-beam animate-beam-sway right-[-4%] [animation-delay:-6s]" style={beam("16deg", "-4deg")} />
        <Particles className="absolute inset-0" quantity={reduce ? 0 : 70} staticity={50} size={0.55} color="#c39bff" />
      </motion.div>

      <div className="mx-auto grid max-w-[1180px] items-center gap-12 px-5 pb-20 lg:grid-cols-[minmax(0,1.2fr)_minmax(0,.8fr)] lg:px-12 lg:pb-28">
        <motion.div style={{ y: titleY, opacity: titleOpacity }}>
          <p className="text-[14px] font-medium text-stage-soft">Beach, Please! și NIBIRU, Costinești</p>
          <h1 className="display mt-4 text-[clamp(3.4rem,9vw,8rem)] leading-[.86]">Sistemul nervos al festivalului.</h1>
          <p className="mt-7 max-w-[540px] text-[17px] leading-[1.65] text-ink-2">
            Pulse vede unde se formează cozile înainte să se vadă din scenă, trimite oamenii proporțional ca să nu apară cozi noi și le spune celor care au raportat când problema a fost rezolvată.
          </p>
          <div className="mt-9 flex flex-wrap items-center gap-5">
            <Link to="/ops" className="group inline-flex items-center gap-2 rounded-xl bg-neon px-5 py-3.5 text-[14.5px] font-semibold text-on-neon shadow-[0_0_40px_-10px_var(--color-neon)] transition hover:bg-neon-soft">Deschide dashboard-ul <ArrowRight size={16} className="transition-transform group-hover:translate-x-0.5" /></Link>
            <Link to="/p" className="text-[14.5px] text-ink underline decoration-line-strong underline-offset-[6px] hover:decoration-ink">Intră ca participant</Link>
          </div>
        </motion.div>
        <HeroPhone />
      </div>
    </section>

    {/* How it works */}
    <section className="relative mx-auto max-w-[1180px] px-5 py-20 lg:px-12 lg:py-28">
      <div className="grid items-center gap-12 lg:grid-cols-2">
        <div>
          <h2 className="display text-[clamp(2.4rem,5vw,4rem)] leading-[1]">De la un tap la o coadă rezolvată.</h2>
          <ol className="mt-10 grid gap-x-8 gap-y-7 sm:grid-cols-2">
            {STEPS.map(([title, body], i) => (
              <li key={title} className="relative pl-12">
                <span className="absolute left-0 top-0 font-display text-[30px] leading-none text-stage">{i + 1}</span>
                <div className="text-[16px] font-semibold">{title}</div>
                <p className="mt-1.5 text-[14px] leading-relaxed text-muted">{body}</p>
              </li>
            ))}
          </ol>
        </div>
        <SignalFlow />
      </div>
    </section>

    {/* Organizer dashboard */}
    <section className="relative mx-auto max-w-[1180px] px-5 pb-24 lg:px-12">
      <div className="mb-10 flex flex-wrap items-end justify-between gap-6">
        <h2 className="display max-w-[640px] text-[clamp(2.4rem,5vw,4rem)] leading-[1]">Camera de control vede tot festivalul pe o hartă.</h2>
        <Link to="/ops" className="inline-flex items-center gap-2 text-[14px] text-ink-2 hover:text-ink">Deschide dashboard-ul <ArrowRight size={15} /></Link>
      </div>
      <DashboardStage />
    </section>

    {/* Join */}
    <section className="relative mx-auto max-w-[1180px] px-5 pb-16 lg:px-12">
      <div className="flex flex-col items-start justify-between gap-8 rounded-3xl border border-line bg-gradient-to-br from-navy to-surface p-8 sm:flex-row sm:items-center lg:p-12">
        <div>
          <h2 className="display text-[clamp(2rem,4vw,3.25rem)] leading-[1]">Scanează și răspunde la prima întrebare.</h2>
          <p className="mt-3 max-w-md text-[15px] leading-relaxed text-ink-2">Pe telefon, aplicația publicului se deschide direct. Fără cont, fără număr de telefon.</p>
          <p className="mt-4 break-all font-mono text-[12px] text-muted">{phoneUrl.replace(/^https?:\/\//, "")}</p>
        </div>
        <figure className="w-[196px] shrink-0 rounded-2xl bg-white p-3 shadow-[0_0_60px_-20px_var(--color-neon)]">
          <QRCodeSVG value={phoneUrl} size={172} className="h-auto w-full" />
        </figure>
      </div>
      <footer className="mt-8 flex flex-wrap justify-between gap-2 text-[12px] text-muted"><span>Concept pentru Beach, Please! și NIBIRU, hackstage.ai 2026</span><span>Română, English, Български, Magyar</span></footer>
    </section>
  </main>;
}
