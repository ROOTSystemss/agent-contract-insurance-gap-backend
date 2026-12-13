import { readFile, mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import type { FastifyInstance } from "fastify";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { buildApp } from "../src/app.js";
import { loadConfig } from "../src/config/env.js";
import { OutboxMailer } from "../src/security/mailer.js";
import { MemoryStore } from "../src/persistence/memory-store.js";

// Live QA 2026-12-13 (AI Agent Trust signup): a new account's confirmation email was opened by the
// mailbox's link scanner 18 seconds after signup, before any person saw it. The /account page confirms the
// address as soon as it loads, so the scanner used up the one-time link. When the buyer then clicked the
// link themselves, the page said "This link did not work ... not valid any more", although their address
// WAS confirmed. Business mailboxes (Microsoft 365 Safe Links, Mimecast, Zoho, Proofpoint) do this, so most
// MSP buyers would see a broken signup.
// Fix: the same link opened again by the account it belongs to answers "already confirmed" (200) instead of
// an error. Every other bad link (unknown, altered, replaced, expired and never used) still fails.

const PASSWORD = "Correct Horse Battery 123!";

let app: FastifyInstance;
let dir: string;
let outbox: OutboxMailer;
let store: MemoryStore;

beforeAll(async () => {
  dir = await mkdtemp(path.join(tmpdir(), "gap-verify-scan-"));
  outbox = new OutboxMailer();
  store = new MemoryStore();
  app = await buildApp({
    config: loadConfig({
      NODE_ENV: "test",
      JWT_SECRET: "test-secret-with-at-least-thirty-two-characters",
      UPLOAD_DIRECTORY: dir,
      LOG_LEVEL: "silent",
      EMAIL_VERIFICATION: "1",
      PUBLIC_BASE_URL: "https://agent-contract-gap.example",
    }),
    store,
    logger: false,
    certificateVerifier: null,
    pqSigner: null,
    mailer: outbox,
  });
  await app.ready();
});
afterAll(async () => {
  await app.close();
  await rm(dir, { recursive: true, force: true });
});

const json = <T>(r: { body: string }) => JSON.parse(r.body) as T;
let client = 10;
async function register(email: string): Promise<string> {
  // A different visitor address per signup keeps the per-visitor signup limit out of the way.
  const r = await app.inject({
    method: "POST",
    url: "/api/v1/auth/register",
    remoteAddress: `198.51.100.${client++}`,
    payload: {
      email,
      name: "Scan Tester",
      organizationName: "Fictional Scan Ltd",
      password: PASSWORD,
    },
  });
  expect(r.statusCode).toBe(201);
  return json<{ data: { accessToken: string } }>(r).data.accessToken;
}
function link(to: string): string {
  const match = outbox.last(to)?.text.match(/\/account#verify=([A-Za-z0-9_-]{43})/);
  if (!match) throw new Error(`no confirmation link was emailed to ${to}`);
  return match[1]!;
}
const open = (token: string) =>
  app.inject({ method: "POST", url: "/api/v1/auth/verify-email", payload: { token } });

describe("confirmation link opened first by a mail scanner", () => {
  it("the person's own click afterwards says the email is confirmed, not that the link failed", async () => {
    const access = await register("scanned@example.test");
    const token = link("scanned@example.test");

    const scanner = await open(token);
    expect(scanner.statusCode).toBe(200);
    expect(
      json<{ data: { emailVerified: boolean; alreadyConfirmed?: boolean } }>(scanner).data,
    ).toEqual({ emailVerified: true });

    const person = await open(token);
    expect(person.statusCode).toBe(200);
    expect(
      json<{ data: { emailVerified: boolean; alreadyConfirmed: boolean } }>(person).data,
    ).toEqual({ emailVerified: true, alreadyConfirmed: true });

    // And activation is open to the account (it is not blocked by EMAIL_NOT_VERIFIED).
    const me = await app.inject({
      method: "GET",
      url: "/api/v1/auth/me",
      headers: { authorization: `Bearer ${access}` },
    });
    expect(json<{ data: { emailVerified: boolean } }>(me).data.emailVerified).toBe(true);
  });

  it("links that were never used still fail: unknown, altered, replaced by a newer one, expired", async () => {
    const access = await register("still-strict@example.test");
    const first = link("still-strict@example.test");
    const altered = (first[0] === "A" ? "B" : "A") + first.slice(1);
    expect((await open(altered)).statusCode).toBe(400);
    expect((await open("x".repeat(43))).statusCode).toBe(400);

    // A newer link replaces the first one; the first was never used, so it is not "already confirmed".
    const resend = await app.inject({
      method: "POST",
      url: "/api/v1/auth/resend-verification",
      headers: { authorization: `Bearer ${access}` },
    });
    expect(resend.statusCode).toBe(200);
    expect((await open(first)).statusCode).toBe(400);

    // Expired and never used.
    const second = link("still-strict@example.test");
    const tokens = (store as unknown as { authTokens: Map<string, { expiresAt: string }> })
      .authTokens;
    for (const record of tokens.values())
      record.expiresAt = new Date(Date.now() - 1000).toISOString();
    const expired = await open(second);
    expect(expired.statusCode).toBe(400);
    expect(json<{ error: { code: string } }>(expired).error.code).toBe("INVALID_OR_EXPIRED_LINK");
  });

  it("a used password-reset link is never treated as fine a second time", async () => {
    await register("reset-once@example.test");
    const forgot = await app.inject({
      method: "POST",
      url: "/api/v1/auth/forgot-password",
      payload: { email: "reset-once@example.test" },
    });
    expect(forgot.statusCode).toBe(202);
    const reset = outbox
      .last("reset-once@example.test")!
      .text.match(/\/account#reset=([A-Za-z0-9_-]{43})/)![1]!;
    const first = await app.inject({
      method: "POST",
      url: "/api/v1/auth/reset-password",
      payload: { token: reset, password: "Another Correct Horse 456!" },
    });
    expect(first.statusCode).toBe(200);
    const again = await app.inject({
      method: "POST",
      url: "/api/v1/auth/reset-password",
      payload: { token: reset, password: "Third Correct Horse 789!!" },
    });
    expect(again.statusCode).toBe(400);
    // A used reset link does not confirm an email either.
    expect((await open(reset)).statusCode).toBe(400);
  });

  it("the account page tells the person their email is already confirmed", async () => {
    const js = await readFile(path.join(__dirname, "..", "public", "account.js"), "utf8");
    expect(js).toMatch(/alreadyConfirmed/);
    expect(js).toMatch(/already confirmed/i);
  });
});

// The Postgres store answers the same way as the memory store.
const databaseUrl = process.env.ACG_TEST_DATABASE_URL;
describe.skipIf(!databaseUrl)("used confirmation link on Postgres", () => {
  it("usedAuthTokenOwner names the user only for a used token of the asked purpose", async () => {
    const { openTestDatabase } = await import("./helpers.js");
    const { PrismaStore } = await import("../src/persistence/prisma-store.js");
    const { EmailVault } = await import("../src/persistence/email-vault.js");
    const { hashToken } = await import("../src/security/account-security.js");
    const client = await openTestDatabase(databaseUrl!);
    const pg = new PrismaStore(client, new EmailVault(Buffer.alloc(32, 9)));
    try {
      const reg = await pg.createRegistration({
        email: "pg-1213-scan@example.com",
        name: "Scan",
        passwordHash: "hash",
        organizationName: "PG 1213",
      });
      const hash = hashToken("t".repeat(43));
      await pg.saveAuthToken({
        userId: reg.user.id,
        purpose: "verify_email",
        tokenHash: hash,
        expiresAt: new Date(Date.now() + 60_000).toISOString(),
      });
      expect(await pg.usedAuthTokenOwner(hash, "verify_email")).toBeNull();
      expect(await pg.consumeAuthToken(hash, "verify_email", new Date().toISOString())).toEqual({
        userId: reg.user.id,
      });
      expect(await pg.usedAuthTokenOwner(hash, "verify_email")).toEqual({ userId: reg.user.id });
      expect(await pg.usedAuthTokenOwner(hash, "reset_password")).toBeNull();
      expect(await pg.usedAuthTokenOwner(hashToken("u".repeat(43)), "verify_email")).toBeNull();
      await pg.deleteOrganization(reg.organization.id);
      await pg.deleteOrAnonymiseUser(reg.user.id, {
        email: "gone-1213@example.com",
        passwordHash: "x",
        at: new Date().toISOString(),
      });
    } finally {
      await client.$disconnect();
    }
  });
});
