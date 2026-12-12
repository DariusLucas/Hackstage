/**
 * crypto.randomUUID only exists on secure origins (https or localhost). Phones that open the dev
 * server over the LAN (http://192.168.x.x:5173/p) don't have it, so fall back to getRandomValues,
 * which works everywhere, and build an RFC 4122 v4 id from it.
 */
export function uuid(): string {
  if (typeof crypto.randomUUID === "function") return crypto.randomUUID();
  const b = crypto.getRandomValues(new Uint8Array(16));
  b[6] = (b[6] & 0x0f) | 0x40;
  b[8] = (b[8] & 0x3f) | 0x80;
  const h = [...b].map((x) => x.toString(16).padStart(2, "0")).join("");
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20)}`;
}
