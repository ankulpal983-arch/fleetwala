import crypto from "node:crypto";
import { createRequire } from "node:module";

export type PgPoolLike = {
  query: <R = Record<string, unknown>>(text: string, values?: unknown[]) => Promise<{ rows: R[] }>;
  end: () => Promise<void>;
};

let cachedPool: PgPoolLike | null = null;

export async function getDbPool(): Promise<PgPoolLike> {
  const conn = process.env.DATABASE_URL?.trim();
  if (!conn) {
    throw new Error("DATABASE_URL is required for persistent SMS security controls");
  }
  if (!cachedPool) {
    try {
      const dbMod = await import("@workspace/db");
      cachedPool = dbMod.pool as unknown as PgPoolLike;
    } catch {
      const req = createRequire(import.meta.url);
      const dbPkgPath = req.resolve("@workspace/db/package.json");
      const pgMod = createRequire(dbPkgPath)("pg") as {
        Pool: new (opts: { connectionString: string }) => PgPoolLike;
      };
      cachedPool = new pgMod.Pool({ connectionString: conn });
    }
  }
  return cachedPool;
}

export interface ReserveSmsSlotInput {
  webhookId: string;
  phone: string;
  provider: string;
  mode: string;
  simulated: boolean;
  cooldownSeconds: number;
  maxPerPhoneHour: number;
  maxPerPhoneDay: number;
  maxDailyGlobal: number;
  isLiveTestMode: boolean;
  liveTestMaxTotal: number;
  preprodMaxTotal?: number | null;
  nowMs?: number;
}

export interface ReserveSmsSlotResult {
  allowed: boolean;
  decision: string;
  httpStatus: number;
  retryAfterSec: number;
  reason?: string;
  dailyCount: number;
  liveTestTotal: number;
}

export interface FinalizeSmsEventInput {
  webhookId: string;
  decision: string;
  creditConsumed: boolean;
  providerMessageId?: string;
  httpStatus?: number;
}

export interface PreproductionSmsAllowlistResult {
  restricted: boolean;
  allowed: boolean;
}

export interface SmsSecurityStore {
  reserveSlot(input: ReserveSmsSlotInput): Promise<ReserveSmsSlotResult>;
  finalizeEvent(input: FinalizeSmsEventInput): Promise<void>;
  checkPreproductionSmsAllowlist?(phone: string): Promise<PreproductionSmsAllowlistResult>;
}

/**
 * Computes a deterministic salted/hashed identifier for phone rate-limit keys
 * without storing raw phone numbers in replay/limit index rows.
 */
export function hashPhoneForLimit(e164: string, salt = process.env.SMS_PHONE_HASH_SALT || "fleetwala-sms-v2"): string {
  return crypto.createHash("sha256").update(`${salt}:${e164}`).digest("hex");
}

/**
 * Production PostgreSQL security store backed by Migration 030 atomic RPCs.
 * Fails closed (throws) when DATABASE_URL or Postgres is unavailable.
 */
export class PostgresSmsSecurityStore implements SmsSecurityStore {
  async reserveSlot(input: ReserveSmsSlotInput): Promise<ReserveSmsSlotResult> {
    const pool = await getDbPool();
    const phoneHash = hashPhoneForLimit(input.phone);
    const nowIso = new Date(input.nowMs ?? Date.now()).toISOString();

    const { rows } = await pool.query<{
      allowed: boolean;
      decision: string;
      http_status: number;
      retry_after_sec: number;
      reason: string | null;
      daily_count: number;
      live_test_total: number;
    }>(
      `select allowed, decision, http_status, retry_after_sec, reason, daily_count, live_test_total
       from public.reserve_sms_otp_slot($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12::timestamptz, $13)`,
      [
        input.webhookId,
        phoneHash,
        input.provider,
        input.mode,
        input.simulated,
        input.cooldownSeconds,
        input.maxPerPhoneHour,
        input.maxPerPhoneDay,
        input.maxDailyGlobal,
        input.isLiveTestMode,
        input.liveTestMaxTotal,
        nowIso,
        input.preprodMaxTotal ?? null,
      ],
    );

    const row = rows[0];
    if (!row) {
      throw new Error("Persistent SMS rate-limit store returned an empty reservation result");
    }

    return {
      allowed: Boolean(row.allowed),
      decision: row.decision,
      httpStatus: Number(row.http_status) || (row.allowed ? 200 : 429),
      retryAfterSec: Number(row.retry_after_sec) || 0,
      reason: row.reason ?? undefined,
      dailyCount: Number(row.daily_count) || 0,
      liveTestTotal: Number(row.live_test_total) || 0,
    };
  }

  async finalizeEvent(input: FinalizeSmsEventInput): Promise<void> {
    const pool = await getDbPool();

    await pool.query(
      `select public.finalize_sms_otp_event($1, $2, $3, $4, $5)`,
      [
        input.webhookId,
        input.decision,
        input.creditConsumed,
        input.providerMessageId ?? null,
        input.httpStatus ?? null,
      ],
    );
  }

  async checkPreproductionSmsAllowlist(phone: string): Promise<PreproductionSmsAllowlistResult> {
    const pool = await getDbPool();
    const { rows } = await pool.query<{ restricted: boolean; allowed: boolean }>(
      `select restricted, allowed from public.is_sms_phone_allowlisted($1)`,
      [phone],
    );
    const row = rows[0];
    if (!row) {
      return { restricted: true, allowed: false };
    }
    return {
      restricted: Boolean(row.restricted),
      allowed: Boolean(row.allowed),
    };
  }
}

export const defaultPostgresSmsSecurityStore = new PostgresSmsSecurityStore();
