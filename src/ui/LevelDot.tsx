import type { ReactNode } from "react";

/**
 * Crowding / status colour without the "neon side bar" look (Mihai 2026-12-13):
 * a small dot with a soft halo, or a quiet tinted pill around the value itself.
 */
export function LevelDot({ color, size = 8, className = "" }: { color: string; size?: number; className?: string }) {
  return <i aria-hidden className={`inline-block shrink-0 rounded-full ${className}`} style={{ width: size, height: size, background: color, boxShadow: `0 0 0 3px color-mix(in srgb, ${color} 18%, transparent)` }} />;
}

export function LevelPill({ color, children, className = "" }: { color: string; children: ReactNode; className?: string }) {
  return (
    <span className={`inline-flex items-center gap-1.5 whitespace-nowrap rounded-full px-2 py-[3px] font-semibold leading-none ${className}`} style={{ color, background: `color-mix(in srgb, ${color} 12%, transparent)`, boxShadow: `inset 0 0 0 1px color-mix(in srgb, ${color} 28%, transparent)` }}>
      <i aria-hidden className="h-1.5 w-1.5 shrink-0 rounded-full" style={{ background: color }} />
      {children}
    </span>
  );
}
