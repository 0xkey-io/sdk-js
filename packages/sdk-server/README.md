# @0xkey-io/sdk-server

[![npm](https://img.shields.io/npm/v/@0xkey-io/sdk-server?color=%234C48FF)](https://www.npmjs.com/package/@0xkey-io/sdk-server)

A SDK client with server-specific abstractions for interacting with [ZeroXKey](https://0xkey.io) API. Also includes [@0xkey-io/http](https://www.npmjs.com/package/@0xkey-io/http), a lower-level, fully typed HTTP client.

0xkey API documentation lives here: https://docs.0xkey.io.

## Getting started

```bash
$ npm install @0xkey-io/sdk-server
```

Your API key signs with the authority of your organization. Give each action your
app needs its own server endpoint: check who the caller is, build the request on
the server, then call `apiClient()`.

```ts
import express from "express";
import { ZeroXKey } from "@0xkey-io/sdk-server";

const zeroXKey = new ZeroXKey({
  apiBaseUrl: "https://api.0xkey.io",
  apiPublicKey: process.env.ZEROXKEY_API_PUBLIC_KEY!,
  apiPrivateKey: process.env.ZEROXKEY_API_PRIVATE_KEY!,
  defaultOrganizationId: process.env.ZEROXKEY_ORGANIZATION_ID!,
});

const app = express();

app.get("/api/wallets", async (req, res) => {
  // 1. Your own authentication decides who is calling.
  const user = await getSignedInUser(req);
  if (!user) {
    res.status(401).json({ error: "Sign in first" });
    return;
  }

  // 2. The server builds the request. The organization comes from your
  //    records, not from the client.
  try {
    const { wallets } = await zeroXKey.apiClient().getWallets({
      organizationId: user.subOrganizationId,
    });
    res.json({ wallets });
  } catch (error) {
    console.error(error);
    res.status(502).json({ error: "Could not load wallets" });
  }
});
```

`getSignedInUser` stands for your own session check. Do not let a client choose
the method or pass the parameters through unchecked.

## Helpers

`@0xkey-io/sdk-server` provides `ZeroXKey`, which offers wrappers around commonly used 0xkey API setups. Use it to call the 0xkey API directly from your server.

## Upgrading from 0.1

`expressProxyHandler`, `nextProxyHandler` and `apiProxy` are gone. Remove the
proxy route and add one endpoint per action, as shown above.
