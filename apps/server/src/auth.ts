import { createHash, randomBytes, scrypt, timingSafeEqual } from "node:crypto";
import { promisify } from "node:util";
import { SqlStore, SubzeroError, type ServerUser } from "@subzero/core";
import type { ServerDb } from "./db";

const scryptAsync = promisify(scrypt) as (pw: string, salt: Buffer, len: number, opts: object) => Promise<Buffer>;
const N = 2 ** 15;
const R = 8;
const P = 1;
const KEYLEN = 64;
const SESSION_DAYS = 30;

export const USERNAME_RE = /^[a-zA-Z0-9._-]{3,32}$/;
export const MIN_PASSWORD = 10;

export async function hashPassword(password: string): Promise<string> {
  const salt = randomBytes(16);
  const hash = await scryptAsync(password, salt, KEYLEN, { N, r: R, p: P, maxmem: 128 * N * R * 2 });
  return `scrypt$${N}$${R}$${P}$${salt.toString("base64")}$${hash.toString("base64")}`;
}

export async function verifyPassword(password: string, stored: string): Promise<boolean> {
  const [algo, n, r, p, salt, hash] = stored.split("$");
  if (algo !== "scrypt") return false;
  const expected = Buffer.from(hash, "base64");
  const actual = await scryptAsync(password, Buffer.from(salt, "base64"), expected.length, {
    N: Number(n),
    r: Number(r),
    p: Number(p),
    maxmem: 128 * Number(n) * Number(r) * 2,
  });
  return timingSafeEqual(actual, expected);
}

const sha256 = (s: string) => createHash("sha256").update(s).digest("hex");

/** Constant-time string comparison (hashing first makes the lengths equal). */
export const safeEqual = (a: string, b: string) => timingSafeEqual(createHash("sha256").update(a).digest(), createHash("sha256").update(b).digest());

/** A setup code like "7KQ2-M9XD": 8 characters from an alphabet without look-alikes (0/O, 1/I/L). ~40 bits. */
export function newSetupCode(): string {
  const alphabet = "ABCDEFGHJKMNPQRSTUVWXYZ23456789";
  const bytes = randomBytes(8);
  const chars = [...bytes].map((b) => alphabet[b % alphabet.length]);
  return `${chars.slice(0, 4).join("")}-${chars.slice(4).join("")}`;
}

// Burns the same time as a real check, so unknown usernames are not revealed by timing.
const DUMMY_HASH = hashPassword(randomBytes(16).toString("hex"));

interface UserRow {
  id: string;
  username: string;
  password_hash: string;
  display_name: string | null;
  is_admin: number;
}

const toUser = (r: UserRow): ServerUser => ({ id: r.id, username: r.username, displayName: r.display_name, isAdmin: Number(r.is_admin) === 1 });

export class Auth {
  constructor(private db: ServerDb) {}

  async userCount(): Promise<number> {
    return Number((await this.db.all<{ n: number }>(`SELECT COUNT(*) AS n FROM users`))[0].n);
  }

  async createUser(username: string, password: string, isAdmin = false): Promise<ServerUser> {
    if (!USERNAME_RE.test(username)) throw new SubzeroError("validation", "Username: 3-32 characters, letters, digits, . _ -");
    if (password.length < MIN_PASSWORD) throw new SubzeroError("validation", `Password must have at least ${MIN_PASSWORD} characters`);
    if (password.length > 1024) throw new SubzeroError("validation", "Password too long");
    const id = crypto.randomUUID();
    const n = await this.db.run(
      `INSERT INTO users (id, username, password_hash, display_name, is_admin, created_at) VALUES ($1, $2, $3, $4, $5, $6) ON CONFLICT (username) DO NOTHING`,
      [id, username.toLowerCase(), await hashPassword(password), username, isAdmin ? 1 : 0, new Date().toISOString()],
    );
    if (!n) throw new SubzeroError("conflict", "Username already taken");
    return { id, username: username.toLowerCase(), displayName: username, isAdmin };
  }

  async listUsers(): Promise<ServerUser[]> {
    return (await this.db.all<UserRow>(`SELECT * FROM users ORDER BY username`)).map(toUser);
  }

  async deleteUser(id: string): Promise<void> {
    // Remove the user's data with the same user-scoped deletes the app uses.
    await new SqlStore(this.db, id, "server").deleteAllData();
    await this.db.run(`DELETE FROM sessions WHERE user_id = $1`, [id]);
    const n = await this.db.run(`DELETE FROM users WHERE id = $1`, [id]);
    if (!n) throw new SubzeroError("not_found", "User not found");
  }

  async setPassword(userId: string, password: string): Promise<void> {
    if (password.length < MIN_PASSWORD) throw new SubzeroError("validation", `Password must have at least ${MIN_PASSWORD} characters`);
    await this.db.run(`UPDATE users SET password_hash = $1 WHERE id = $2`, [await hashPassword(password), userId]);
    // Changing the password signs out every device.
    await this.db.run(`DELETE FROM sessions WHERE user_id = $1`, [userId]);
  }

  async findByUsername(username: string): Promise<UserRow | undefined> {
    return (await this.db.all<UserRow>(`SELECT * FROM users WHERE username = $1`, [username.toLowerCase()]))[0];
  }

  async checkPassword(userId: string, password: string): Promise<boolean> {
    const row = (await this.db.all<UserRow>(`SELECT * FROM users WHERE id = $1`, [userId]))[0];
    return !!row && (await verifyPassword(password, row.password_hash));
  }

  async login(username: string, password: string, userAgent?: string) {
    const row = await this.findByUsername(username);
    const ok = row ? await verifyPassword(password, row.password_hash) : (await verifyPassword(password, await DUMMY_HASH), false);
    if (!row || !ok) throw new SubzeroError("auth", "Invalid username or password");
    return { ...(await this.createSession(row.id, userAgent)), user: toUser(row) };
  }

  async createSession(userId: string, userAgent?: string) {
    const token = randomBytes(32).toString("base64url");
    const expiresAt = new Date(Date.now() + SESSION_DAYS * 86_400_000).toISOString();
    await this.db.run(`INSERT INTO sessions (token_hash, user_id, created_at, expires_at, user_agent) VALUES ($1, $2, $3, $4, $5)`, [
      sha256(token),
      userId,
      new Date().toISOString(),
      expiresAt,
      userAgent?.slice(0, 200) ?? null,
    ]);
    return { token, expiresAt };
  }

  async userForToken(token: string): Promise<ServerUser | null> {
    const rows = await this.db.all<UserRow & { expires_at: string }>(
      `SELECT u.*, s.expires_at FROM sessions s JOIN users u ON u.id = s.user_id WHERE s.token_hash = $1`,
      [sha256(token)],
    );
    const row = rows[0];
    if (!row) return null;
    if (row.expires_at < new Date().toISOString()) {
      await this.logout(token);
      return null;
    }
    return toUser(row);
  }

  async logout(token: string): Promise<void> {
    await this.db.run(`DELETE FROM sessions WHERE token_hash = $1`, [sha256(token)]);
  }

  async purgeExpiredSessions(): Promise<void> {
    await this.db.run(`DELETE FROM sessions WHERE expires_at < $1`, [new Date().toISOString()]);
  }
}

/** Fixed-window limiter, in memory (one server process). */
export class RateLimiter {
  private hits = new Map<string, { count: number; reset: number }>();
  constructor(
    private limit: number,
    private windowMs: number,
  ) {}

  /** Returns false when the key is over its limit. */
  take(key: string): boolean {
    const now = Date.now();
    const h = this.hits.get(key);
    if (!h || h.reset < now) {
      this.hits.set(key, { count: 1, reset: now + this.windowMs });
      if (this.hits.size > 50_000) for (const [k, v] of this.hits) if (v.reset < now) this.hits.delete(k);
      return true;
    }
    h.count++;
    return h.count <= this.limit;
  }
}
