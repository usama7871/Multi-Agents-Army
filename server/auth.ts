import { createHmac, randomBytes, scryptSync, timingSafeEqual } from "node:crypto";
import type { NextFunction, Request, Response } from "express";
import { findUserById, loadSecret, type User } from "./store.js";

const COOKIE = "army_session";
const TTL_MS = 30 * 24 * 60 * 60 * 1000;

export interface AuthedRequest extends Request {
  user: User;
}

export function hashPassword(password: string): string {
  const salt = randomBytes(16).toString("hex");
  const hash = scryptSync(password, salt, 64).toString("hex");
  return `scrypt:${salt}:${hash}`;
}

export function verifyPassword(password: string, stored: string): boolean {
  const [scheme, salt, hash] = stored.split(":");
  if (scheme !== "scrypt" || !salt || !hash) return false;
  const expected = Buffer.from(hash, "hex");
  const actual = scryptSync(password, salt, expected.length);
  return expected.length === actual.length && timingSafeEqual(expected, actual);
}

function sign(payload: string): string {
  return createHmac("sha256", loadSecret()).update(payload).digest("base64url");
}

export function issueSession(userId: string): string {
  const payload = Buffer.from(JSON.stringify({ sub: userId, exp: Date.now() + TTL_MS })).toString(
    "base64url",
  );
  return `${payload}.${sign(payload)}`;
}

function verifySession(token: string): User | null {
  const [payload, signature] = token.split(".");
  if (!payload || !signature) return null;
  const expected = Buffer.from(sign(payload));
  const provided = Buffer.from(signature);
  if (expected.length !== provided.length || !timingSafeEqual(expected, provided)) return null;
  try {
    const data = JSON.parse(Buffer.from(payload, "base64url").toString("utf8")) as {
      sub?: string;
      exp?: number;
    };
    if (!data.sub || !data.exp || data.exp < Date.now()) return null;
    return findUserById(data.sub) ?? null;
  } catch {
    return null;
  }
}

export function sessionCookie(token: string): string {
  return `${COOKIE}=${encodeURIComponent(token)}; HttpOnly; Path=/; SameSite=Lax; Max-Age=${Math.floor(TTL_MS / 1000)}`;
}

export function expiredSessionCookie(): string {
  return `${COOKIE}=; HttpOnly; Path=/; SameSite=Lax; Max-Age=0`;
}

function cookieValue(req: Request, name: string): string | undefined {
  const header = req.headers.cookie;
  if (!header) return undefined;
  for (const part of header.split(";")) {
    const [key, ...rest] = part.trim().split("=");
    if (key === name) return decodeURIComponent(rest.join("="));
  }
  return undefined;
}

export function currentUser(req: Request): User | null {
  const token = cookieValue(req, COOKIE);
  return token ? verifySession(token) : null;
}

export function requireAuth(req: Request, res: Response, next: NextFunction): void {
  const user = currentUser(req);
  if (!user) {
    res.status(401).json({ error: "Not signed in" });
    return;
  }
  (req as AuthedRequest).user = user;
  res.locals["user"] = user;
  next();
}

/** Typed access to the user set by requireAuth. */
export function authedUser(res: Response): User {
  const user = res.locals["user"] as User | undefined;
  if (!user) throw new Error("requireAuth must run before this handler");
  return user;
}

export function publicUser(user: User): {
  id: string;
  email: string;
  name: string;
  createdAt: string;
} {
  return { id: user.id, email: user.email, name: user.name, createdAt: user.createdAt };
}
