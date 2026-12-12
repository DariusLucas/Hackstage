import { useEffect } from "react";
import { motion, useMotionValue, useReducedMotion, useSpring, useTransform } from "motion/react";

export type CountFormat = "int" | "pct1" | "min" | "lei";
function formatted(value: number, format: CountFormat): string {
  if (format === "pct1") return `${value.toFixed(1)}%`;
  if (format === "min") return `${value.toFixed(1)} min`;
  if (format === "lei") return `${Math.round(value).toLocaleString("ro-RO")} lei`;
  return Math.round(value).toLocaleString("ro-RO");
}
export function CountUp({ value, format = "int", className = "" }: { value: number; format?: CountFormat; className?: string }) {
  const reduce = useReducedMotion();
  const target = useMotionValue(value);
  const spring = useSpring(target, { stiffness: 120, damping: 24, mass: 0.6 });
  const text = useTransform(spring, (n) => formatted(n, format));
  useEffect(() => { target.set(value); }, [target, value]);
  useEffect(() => { if (reduce) spring.jump(value); }, [reduce, spring, value]);
  return <motion.span className={`inline-block font-mono tabular-nums ${className}`} aria-label={formatted(value, format)}>{text}</motion.span>;
}
