import { createHmac, timingSafeEqual } from "node:crypto";
export const cookieName = "darkroom_session";
export function accessCode() { const code = process.env.DARKROOM_ACCESS_CODE; return code && code.length >= 16 ? code : null; }
export function equal(a: string, b: string) { const aa = Buffer.from(a), bb = Buffer.from(b); return aa.length === bb.length && timingSafeEqual(aa, bb); }
function signature(exp: string, code: string) { return createHmac("sha256", code).update("darkroom-session-v1:" + exp).digest("hex"); }
export function makeSession(code: string) { const exp = String(Math.floor(Date.now()/1000) + 7*86400); return exp + "." + signature(exp, code); }
export function authorized(request: Request) { const code = accessCode(); if (!code) return false; const token = request.headers.get("cookie")?.split(";").map(s=>s.trim()).find(s=>s.startsWith(cookieName+"="))?.slice(cookieName.length+1) || ""; const [exp,sig,extra] = token.split("."); if(extra !== undefined || !exp || !sig || !/^\d{1,12}$/.test(exp) || Number(exp) <= Math.floor(Date.now()/1000)) return false; return equal(sig,signature(exp,code)); }
