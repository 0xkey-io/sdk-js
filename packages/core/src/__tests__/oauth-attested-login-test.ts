import { afterEach, describe, expect, jest, test } from "@jest/globals";
import { createECDH, createPrivateKey, createSign, createVerify } from "crypto";
import { ZeroXKeyErrorCodes } from "@0xkey-io/sdk-types";
import type { CrossPlatformApiKeyStamper } from "../__stampers__/api/base";
import type { StorageBase } from "../__types__";
import { createReadyClient } from "./test-support/ready-client";

const originalFetch = global.fetch;
afterEach(() => {
  global.fetch = originalFetch;
  jest.restoreAllMocks();
  delete (globalThis as any).document;
  delete (globalThis as any).window;
});

const ecdh = createECDH("prime256v1");
ecdh.setPrivateKey(Buffer.alloc(32, 1));
const point = ecdh.getPublicKey(undefined, "uncompressed");
const privateKey = createPrivateKey({
  key: {
    kty: "EC",
    crv: "P-256",
    x: point.subarray(1, 33).toString("base64url"),
    y: point.subarray(33).toString("base64url"),
    d: Buffer.alloc(32, 1).toString("base64url"),
  },
  format: "jwk",
});
const publicKey = ecdh.getPublicKey("hex", "compressed");
const oidcToken = "header.claims.signature";

const API = "https://api.example.test/public/v1";
const STAMP_LOGIN = `${API}/submit/stamp_login`;
const GET_MFA_STATUS = `${API}/query/get_mfa_status`;
const GET_ACTIVITY = `${API}/query/get_activity`;
const ACCOUNT = "https://auth.example.test/v1/account";
const SIGNUP = "https://auth.example.test/v1/signup";
const OAUTH_LOGIN = "https://auth.example.test/v1/oauth_login";

type Reply = { status: number; body: unknown };
const refusal = (status: number, reason?: string): Reply => ({
  status,
  body: {
    code: 16,
    message: "rejected",
    details: reason
      ? [
          {
            "@type": "type.googleapis.com/google.rpc.ErrorInfo",
            reason,
            domain: "0xkey.io",
          },
        ]
      : [],
  },
});
const login = (status: string, session?: string): Reply => ({
  status: 200,
  body: {
    activity: {
      id: "login-1",
      organizationId: "user-org",
      type: "ACTIVITY_TYPE_STAMP_LOGIN",
      status,
      fingerprint: "sha256:login",
      result: session ? { stampLoginResult: { session } } : {},
    },
  },
});
const completed = login("ACTIVITY_STATUS_COMPLETED", "attested-session");

async function setup(config: Record<string, unknown> = {}) {
  const client = await createReadyClient();
  (globalThis as any).window.location = { hostname: "wallet.example.test" };
  const stored: Array<{ sessionToken: string; sessionKey: string }> = [];
  Object.assign(client, {
    config: {
      apiBaseUrl: "https://api.example.test",
      authProxyUrl: "https://auth.example.test",
      authProxyConfigId: "config-1",
      organizationId: "parent-org",
      ...config,
    },
    apiKeyStamper: {
      listKeyPairs: async () => [publicKey],
      sign: async (payload: string) => {
        const sign = createSign("SHA256");
        sign.update(payload);
        return sign.sign(privateKey, "hex");
      },
    } as unknown as CrossPlatformApiKeyStamper,
    storageManager: {
      getActiveSession: async () => ({ organizationId: "another-org" }),
    } as unknown as StorageBase,
    storeSession: async (value: any) => {
      stored.push(value);
    },
  });
  const httpClient = client.createHttpClient();
  httpClient.config.activityPoller = { intervalMs: 0, numRetries: 1 };
  Object.assign(client, { httpClient });
  return { client, stored, httpClient };
}

type Request = { url: string; body: any; raw: string; stamp?: any };

function mockNetwork(replies: Record<string, Reply[]>): Request[] {
  const requests: Request[] = [];
  global.fetch = (async (url: RequestInfo | URL, init?: RequestInit) => {
    const raw = String(init?.body ?? "{}");
    const header = new Headers(init?.headers).get("X-Stamp-Attested");
    requests.push({
      url: String(url),
      body: JSON.parse(raw),
      raw,
      ...(header && {
        stamp: JSON.parse(Buffer.from(header, "base64url").toString()),
      }),
    });
    const queue = replies[String(url)];
    if (!queue?.length) throw new Error(`unexpected request ${String(url)}`);
    const reply = queue.length > 1 ? queue.shift()! : queue[0]!;
    return new Response(
      typeof reply.body === "string" ? reply.body : JSON.stringify(reply.body),
      {
        status: reply.status,
        headers: {
          "content-type":
            typeof reply.body === "string" ? "text/plain" : "application/json",
        },
      },
    );
  }) as typeof fetch;
  return requests;
}

const urls = (requests: Request[]) => requests.map(({ url }) => url);

describe("loginWithOauth", () => {
  test("stamps the login with the OIDC token and its key", async () => {
    const { client, stored } = await setup();
    const requests = mockNetwork({ [STAMP_LOGIN]: [completed] });
    await expect(
      client.loginWithOauth({
        oidcToken,
        publicKey,
        organizationId: "user-org",
        invalidateExisting: true,
        sessionKey: "named",
        expirationSeconds: "3600",
        sessionProfileId: "profile-1",
      }),
    ).resolves.toEqual({ sessionToken: "attested-session" });

    expect(urls(requests)).toEqual([STAMP_LOGIN]);
    const { body, raw, stamp } = requests[0]!;
    expect(body.organizationId).toBe("user-org");
    expect(body.parameters).toEqual({
      publicKey,
      expirationSeconds: "3600",
      invalidateExisting: true,
      sessionProfileId: "profile-1",
    });
    expect(stamp).toMatchObject({
      publicKeyAttestation: oidcToken,
      publicKey,
      scheme: "STAMP_ATTESTED_SCHEME_P256_OIDC",
    });
    const verify = createVerify("SHA256");
    verify.update(raw);
    expect(verify.verify(privateKey, stamp.signature, "hex")).toBe(true);
    expect(stored).toEqual([
      { sessionToken: "attested-session", sessionKey: "named" },
    ]);
  });

  test("looks up the organization the OIDC token belongs to", async () => {
    const { client } = await setup();
    const requests = mockNetwork({
      [ACCOUNT]: [{ status: 200, body: { organizationId: "user-org" } }],
      [STAMP_LOGIN]: [completed],
    });
    await client.loginWithOauth({ oidcToken, publicKey });
    expect(urls(requests)).toEqual([ACCOUNT, STAMP_LOGIN]);
    expect(requests[0]!.body).toEqual({
      filterType: "OIDC_TOKEN",
      filterValue: oidcToken,
    });
    expect(requests[1]!.body.organizationId).toBe("user-org");
    expect(requests[1]!.body.parameters.expirationSeconds).toBe("900");
  });

  test("does not log in to the default organization when none is linked", async () => {
    const { client } = await setup();
    const requests = mockNetwork({
      [ACCOUNT]: [{ status: 200, body: { organizationId: "" } }],
    });
    await expect(
      client.loginWithOauth({ oidcToken, publicKey }),
    ).rejects.toBeDefined();
    expect(urls(requests)).toEqual([ACCOUNT]);
  });

  test("stays with the client it started on", async () => {
    const { client, httpClient } = await setup();
    const requests = mockNetwork({
      [ACCOUNT]: [{ status: 200, body: { organizationId: "user-org" } }],
      [STAMP_LOGIN]: [completed],
    });
    const other = client.createHttpClient();
    other.config.apiBaseUrl = "https://other.example.test";
    httpClient.proxyGetAccount = async () => {
      Object.assign(client, { httpClient: other });
      return { organizationId: "user-org" };
    };
    await client.loginWithOauth({ oidcToken, publicKey });
    expect(urls(requests)).toEqual([STAMP_LOGIN]);
  });

  test("waits for a second factor and polls the login's own organization", async () => {
    const { client, httpClient } = await setup();
    const contexts: any[] = [];
    httpClient.config.onMfaRequired = async (context) => {
      contexts.push(context);
    };
    const requests = mockNetwork({
      [STAMP_LOGIN]: [login("ACTIVITY_STATUS_AUTHENTICATORS_NEEDED")],
      [GET_MFA_STATUS]: [{ status: 200, body: { mfaStatuses: [] } }],
      [GET_ACTIVITY]: [completed],
    });
    await expect(
      client.loginWithOauth({
        oidcToken,
        publicKey,
        organizationId: "user-org",
      }),
    ).resolves.toEqual({ sessionToken: "attested-session" });
    expect(contexts).toHaveLength(1);
    for (const request of requests) {
      expect(request.body.organizationId).toBe("user-org");
      expect(request.stamp.publicKeyAttestation).toBe(oidcToken);
    }
    expect(urls(requests)).toContain(GET_ACTIVITY);
  });
});

describe("loginWithOauth on a server without attested logins", () => {
  test.each<[string, Reply]>([
    ["plain-text 401", { status: 401, body: "unauthorized" }],
    ["plain-text 503", { status: 503, body: "unavailable" }],
    ["JSON 503", refusal(503)],
    ["ATTESTED_STAMP_NOT_ENABLED", refusal(503, "ATTESTED_STAMP_NOT_ENABLED")],
    ["404", refusal(404)],
  ])("%s falls back to the Auth Proxy", async (_name, reply) => {
    const { client, stored } = await setup();
    const requests = mockNetwork({
      [STAMP_LOGIN]: [reply],
      [OAUTH_LOGIN]: [{ status: 200, body: { session: "proxy-session" } }],
    });
    await expect(
      client.loginWithOauth({
        oidcToken,
        publicKey,
        organizationId: "user-org",
        invalidateExisting: true,
      }),
    ).resolves.toEqual({ sessionToken: "proxy-session" });
    expect(urls(requests)).toEqual([STAMP_LOGIN, OAUTH_LOGIN]);
    expect(requests[1]!.body).toEqual({
      oidcToken,
      publicKey,
      invalidateExisting: true,
      organizationId: "user-org",
    });
    expect(stored).toHaveLength(1);
  });

  test("a session profile is never dropped by the fallback", async () => {
    const { client, stored } = await setup();
    const requests = mockNetwork({
      [STAMP_LOGIN]: [refusal(503, "ATTESTED_STAMP_NOT_ENABLED")],
    });
    await expect(
      client.loginWithOauth({
        oidcToken,
        publicKey,
        organizationId: "user-org",
        sessionProfileId: "profile-1",
      }),
    ).rejects.toMatchObject({ code: ZeroXKeyErrorCodes.OAUTH_LOGIN_ERROR });
    expect(urls(requests)).toEqual([STAMP_LOGIN]);
    expect(stored).toEqual([]);
  });

  test.each<[string, Reply]>([
    ["MFA refusal", refusal(403, "ATTESTED_LOGIN_MFA_UNSUPPORTED")],
    ["rejected stamp", refusal(401, "ATTESTED_STAMP_INVALID")],
    ["rejected login", refusal(400)],
  ])("%s does not fall back", async (_name, reply) => {
    const { client, stored } = await setup();
    const requests = mockNetwork({ [STAMP_LOGIN]: [reply] });
    await expect(
      client.loginWithOauth({
        oidcToken,
        publicKey,
        organizationId: "user-org",
      }),
    ).rejects.toMatchObject({ code: ZeroXKeyErrorCodes.OAUTH_LOGIN_ERROR });
    expect(urls(requests)).toEqual([STAMP_LOGIN]);
    expect(stored).toEqual([]);
  });
});

describe("OAuth flows pass the session options on", () => {
  const options = { expirationSeconds: "3600", sessionProfileId: "profile-1" };

  test("completeOauth for an existing account", async () => {
    const { client } = await setup();
    const requests = mockNetwork({
      [ACCOUNT]: [{ status: 200, body: { organizationId: "user-org" } }],
      [STAMP_LOGIN]: [completed],
    });
    await client.completeOauth({ oidcToken, publicKey, ...options });
    expect(urls(requests)).toEqual([ACCOUNT, STAMP_LOGIN]);
    expect(requests[1]!.body.parameters).toMatchObject(options);
  });

  test("completeOauth for a new account", async () => {
    const { client } = await setup();
    const requests = mockNetwork({
      [ACCOUNT]: [{ status: 200, body: { organizationId: "" } }],
      [SIGNUP]: [{ status: 200, body: { organizationId: "user-org" } }],
      [STAMP_LOGIN]: [completed],
    });
    await client.completeOauth({ oidcToken, publicKey, ...options });
    expect(urls(requests)).toEqual([ACCOUNT, SIGNUP, STAMP_LOGIN]);
    expect(requests[2]!.body.organizationId).toBe("user-org");
    expect(requests[2]!.body.parameters).toMatchObject(options);
  });
});
