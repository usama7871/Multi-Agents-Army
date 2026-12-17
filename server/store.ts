import {
  createCipheriv,
  createDecipheriv,
  randomBytes,
  randomUUID,
  scryptSync,
} from "node:crypto";
import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import type { ArmyConfig, Provider, Role } from "../src/config.js";

export const DATA_DIR = process.env["DATA_DIR"] ?? "data";
const USERS_FILE = join(DATA_DIR, "users.json");
const SETTINGS_FILE = join(DATA_DIR, "settings.json");
const SECRET_FILE = join(DATA_DIR, "session.secret");

export interface User {
  id: string;
  email: string;
  name: string;
  passwordHash: string;
  createdAt: string;
}

export interface StoredSettings {
  provider: Provider;
  models: Record<Role, string>;
  apiKeys: Partial<Record<Provider, string>>;
  criticThreshold: number;
  maxRevisions: number;
  maxOutputTokens: number;
  reflect: boolean;
}

type SettingsMap = Record<string, StoredSettings>;

function ensureDir(file: string): void {
  mkdirSync(dirname(file), { recursive: true });
}

function readJson<T>(file: string, fallback: T): T {
  try {
    if (!existsSync(file)) return fallback;
    return JSON.parse(readFileSync(file, "utf8")) as T;
  } catch {
    return fallback;
  }
}

function writeJson(file: string, value: unknown): void {
  ensureDir(file);
  const tmp = `${file}.${process.pid}.tmp`;
  writeFileSync(tmp, `${JSON.stringify(value, null, 2)}\n`, "utf8");
  renameSync(tmp, file);
}

export function loadSecret(): string {
  ensureDir(SECRET_FILE);
  if (existsSync(SECRET_FILE)) {
    const existing = readFileSync(SECRET_FILE, "utf8").trim();
    if (existing) return existing;
  }
  const secret = randomUUID().replace(/-/g, "") + randomUUID().replace(/-/g, "");
  writeFileSync(SECRET_FILE, `${secret}\n`, { encoding: "utf8", mode: 0o600 });
  return secret;
}

/**
 * API keys are encrypted at rest. The key is derived from data/session.secret,
 * so deleting that file makes stored keys unrecoverable (they must be re-entered).
 */
let encryptionKey: Buffer | null = null;

function settingsKey(): Buffer {
  encryptionKey ??= scryptSync(loadSecret(), "army-settings-v1", 32);
  return encryptionKey;
}

function seal(value: string): string {
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", settingsKey(), iv);
  const data = Buffer.concat([cipher.update(value, "utf8"), cipher.final()]);
  const tag = cipher.getAuthTag();
  return `enc:v1:${iv.toString("base64url")}:${tag.toString("base64url")}:${data.toString("base64url")}`;
}

function openSealed(value: string): string {
  if (!value.startsWith("enc:v1:")) return value; // tolerate older plaintext entries
  const [, , ivPart, tagPart, dataPart] = value.split(":");
  if (!ivPart || !tagPart || !dataPart) return "";
  try {
    const decipher = createDecipheriv("aes-256-gcm", settingsKey(), Buffer.from(ivPart, "base64url"));
    decipher.setAuthTag(Buffer.from(tagPart, "base64url"));
    const data = Buffer.concat([
      decipher.update(Buffer.from(dataPart, "base64url")),
      decipher.final(),
    ]);
    return data.toString("utf8");
  } catch {
    return "";
  }
}

export function listUsers(): User[] {
  return readJson<User[]>(USERS_FILE, []);
}

function saveUsers(users: User[]): void {
  writeJson(USERS_FILE, users);
}

export function findUserByEmail(email: string): User | undefined {
  const normalized = email.trim().toLowerCase();
  return listUsers().find((user) => user.email === normalized);
}

export function findUserById(id: string): User | undefined {
  return listUsers().find((user) => user.id === id);
}

export function createUser(input: {
  email: string;
  name: string;
  passwordHash: string;
}): User {
  const user: User = {
    id: randomUUID(),
    email: input.email.trim().toLowerCase(),
    name: input.name.trim(),
    passwordHash: input.passwordHash,
    createdAt: new Date().toISOString(),
  };
  saveUsers([...listUsers(), user]);
  return user;
}

export function updateUser(
  id: string,
  patch: Partial<Pick<User, "name" | "passwordHash">>,
): User | undefined {
  const users = listUsers();
  const index = users.findIndex((user) => user.id === id);
  if (index === -1) return undefined;
  const existing = users[index];
  if (!existing) return undefined;
  const updated: User = { ...existing, ...patch };
  users[index] = updated;
  saveUsers(users);
  return updated;
}

function readSettingsMap(): SettingsMap {
  return readJson<SettingsMap>(SETTINGS_FILE, {});
}

export function defaultSettings(base: ArmyConfig): StoredSettings {
  return {
    provider: base.provider,
    models: { ...base.models },
    apiKeys: {},
    criticThreshold: base.criticThreshold,
    maxRevisions: base.maxRevisions,
    maxOutputTokens: base.maxOutputTokens,
    reflect: base.reflect,
  };
}

export function getStoredSettings(userId: string, base: ArmyConfig): StoredSettings {
  const stored = readSettingsMap()[userId];
  if (!stored) return defaultSettings(base);

  const apiKeys: Partial<Record<Provider, string>> = {};
  for (const [provider, sealed] of Object.entries(stored.apiKeys ?? {})) {
    const value = openSealed(String(sealed)).trim();
    if (value) apiKeys[provider as Provider] = value;
  }
  return { ...stored, apiKeys };
}

export function putStoredSettings(userId: string, settings: StoredSettings): StoredSettings {
  const sealedKeys: Partial<Record<Provider, string>> = {};
  for (const [provider, value] of Object.entries(settings.apiKeys)) {
    const trimmed = value?.trim();
    if (trimmed) sealedKeys[provider as Provider] = seal(trimmed);
  }

  const map = readSettingsMap();
  map[userId] = { ...settings, apiKeys: sealedKeys };
  writeJson(SETTINGS_FILE, map);
  return settings;
}
