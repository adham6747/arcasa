import { scryptSync, randomBytes, timingSafeEqual, createHmac, createHash } from "node:crypto";

export const randomId = (bytes = 9) => randomBytes(bytes).toString("base64url");
export const emailKey = (email) => createHash("sha256").update(email.trim().toLowerCase()).digest("hex");

export function hashPassword(password) {
  const salt = randomBytes(16).toString("hex");
  const hash = scryptSync(password, salt, 64).toString("hex");
  return { salt, hash };
}

export function verifyPassword(password, salt, hash) {
  const a = scryptSync(password, salt, 64);
  const b = Buffer.from(hash, "hex");
  return a.length === b.length && timingSafeEqual(a, b);
}

const sign = (body, secret) => createHmac("sha256", secret).update(body).digest("base64url");

export function signToken(payload, secret, days = 30) {
  const body = Buffer.from(JSON.stringify({ ...payload, exp: Date.now() + days * 864e5 })).toString("base64url");
  return body + "." + sign(body, secret);
}

export function verifyToken(token, secret) {
  if (typeof token !== "string" || !token.includes(".")) return null;
  const [body, sig] = token.split(".");
  const a = Buffer.from(sig || "");
  const b = Buffer.from(sign(body, secret));
  if (a.length !== b.length || !timingSafeEqual(a, b)) return null;
  try {
    const p = JSON.parse(Buffer.from(body, "base64url").toString());
    return p.exp && p.exp > Date.now() ? p : null;
  } catch {
    return null;
  }
}
