import type { ReactNode } from "react";
export function SectionHeader({ eyebrow, title, actions }: { eyebrow?: ReactNode; title: ReactNode; actions?: ReactNode }) {
  return <div className="mb-3 flex items-end justify-between gap-4"><div>{eyebrow && <div className="label-mono">{eyebrow}</div>}<h2 className="h-section mt-1">{title}</h2></div>{actions && <div className="flex shrink-0 items-center gap-2">{actions}</div>}</div>;
}
