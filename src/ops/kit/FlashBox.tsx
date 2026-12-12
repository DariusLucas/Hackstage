import { useEffect, useRef, useState, type ReactNode } from "react";
import { motion, useReducedMotion } from "motion/react";
export function FlashBox({ when, critical = false, children, className = "" }: { when: unknown; critical?: boolean; children: ReactNode; className?: string }) {
  const reduce = useReducedMotion();
  const previous = useRef(when);
  const [flash, setFlash] = useState(false);
  useEffect(() => {
    if (previous.current === when) return;
    previous.current = when;
    if (reduce) return;
    setFlash(true);
    const timer = window.setTimeout(() => setFlash(false), 600);
    return () => window.clearTimeout(timer);
  }, [when, reduce]);
  return <motion.div className={className} animate={flash && !reduce ? { boxShadow: critical ? "var(--glow-crit)" : "var(--glow-neon)" } : { boxShadow: "0 0 0 0 transparent" }} transition={{ duration: 0.6 }}>{children}</motion.div>;
}
