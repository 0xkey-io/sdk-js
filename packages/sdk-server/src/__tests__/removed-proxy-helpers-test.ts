import { expect, test } from "@jest/globals";
import * as sdk from "../index";
import type { ZeroXKey as ZeroXKeyInstance } from "../index";

type RemovedFromTypes = Extract<
  keyof ZeroXKeyInstance,
  "apiProxy" | "expressProxyHandler" | "nextProxyHandler"
>;
const removedFromTypes: [RemovedFromTypes] extends [never] ? true : false =
  true;

test("ZeroXKey signs only what server code asks for", () => {
  const zeroXKey = new sdk.ZeroXKey({
    apiBaseUrl: "https://api.example.test",
    apiPrivateKey: "unused",
    apiPublicKey: "unused",
    defaultOrganizationId: "org-1",
  });
  expect(removedFromTypes).toBe(true);
  expect(Object.keys(zeroXKey).sort()).toEqual(["apiClient", "config"]);
  expect(typeof zeroXKey.apiClient).toBe("function");
  for (const name of Object.keys(sdk)) {
    expect(name).not.toMatch(/proxy/i);
  }
});
