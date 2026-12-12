/** Festival time helpers. t = festival minutes since 18:00. */
export const formatClock = (t: number): string => {
  const total = Math.floor(18 * 60 + t) % (24 * 60);
  const h = Math.floor(total / 60);
  const m = total % 60;
  return `${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}`;
};

/** "în 4 min" / "acum 6 min" style relative minutes (RO). */
export const relMinRo = (delta: number): string =>
  delta >= 0 ? `în ${Math.round(delta)} min` : `acum ${Math.round(-delta)} min`;
