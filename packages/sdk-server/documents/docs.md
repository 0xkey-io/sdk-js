---
title: "JavaScript Server"
description: "The [`@0xkey-io/sdk-server`](https://www.npmjs.com/package/@0xkey-io/sdk-server) package exposes functionality that lets developers build server-side functionality for applications that interact with the 0xkey API."
---

## Overview

It exposes a ready-made API client class which manages the process of constructing requests to the 0xkey API and authenticating them with a valid API key.

Use the [`@0xkey-io/sdk-server`](https://www.npmjs.com/package/@0xkey-io/sdk-server) package to handle server-side interactions for applications that interact with the 0xkey API.

## Installation

<CodeGroup>

```bash npm
npm install @0xkey-io/sdk-server
```

```bash Yarn
yarn add @0xkey-io/sdk-server
```

</CodeGroup>

## Initializing

```js
import { ZeroXKey } from "@0xkey-io/sdk-server";

const zeroXKey = new ZeroXKey({
  defaultOrganizationId: process.env.ZEROXKEY_ORGANIZATION_ID,
  apiBaseUrl: "https://api.0xkey.io",
  apiPrivateKey: process.env.ZEROXKEY_API_PRIVATE_KEY,
  apiPublicKey: process.env.ZEROXKEY_API_PUBLIC_KEY,
});
```

#### Parameters

<ParamField
body="config"
type="ZeroXKeySDKServerConfig"
required

>

An object containing configuration settings for the Server Client.

</ParamField>

<ParamField
body="defaultOrganizationId"
type="string"
required

>

The root organization that requests will be made from unless otherwise specified

</ParamField>
<ParamField
  body="apiBaseUrl"
  type="string"
  required
>

The base URL that API requests will be sent to (use [https://api.0xkey.io](https://api.0xkey.io) when making requests to 0xkey's API)

</ParamField>
<ParamField
  body="apiPrivateKey"
  type="string"
>

The API Private Key to sign requests with (this will normally be the API Private Key to your root organization)

</ParamField>
<ParamField
  body="apiPublicKey"
  type="string"
>

The API Public Key associated with the configured API Private Key above

</ParamField>
## Creating Clients

Calls to 0xkey's API must be signed with a valid credential (often referred to in the docs as [stamping](https://docs.0xkey.io/developer-reference/api-overview/stamps)) from the user initiating the API call. When using the Server SDK, the user initiating the API call is normally your root organization, and the API call is authenticated with the API keypair you create on the 0xkey dashboard.

#### `apiClient()`

The `apiClient` method returns an instance of the `ZeroXKeyApiClient` which will sign requests with the injected `apiPrivateKey`, and `apiPublicKey` credentials.

```js
const apiClient = zeroXKey.apiClient();
const walletsResponse = await apiClient.getWallets();

// this will sign the request with the configured api credentials
```

## Signing for your users

Some actions a user starts must be signed by the root organization, such as creating the user's sub-organization. Add a server endpoint for each of these actions. The endpoint checks who the caller is, builds the request on the server and calls `apiClient()`.

```typescript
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

`getSignedInUser` stands for your own session check. Do not let a client choose the method or pass the parameters through unchecked.

`expressProxyHandler()`, `nextProxyHandler()` and `apiProxy()` were removed in 0.2.0. Replace a proxy route by one endpoint per action.

## ZeroXKeyServerClient

The `@0xkey-io/sdk-server` exposes NextJS Server Actions. These server actions can be used to facilitate implementing common authentication flows.

### `sendOtp()`

Initiate an OTP authentication flow for either an `EMAIL` or `SMS`.

```typescript
import { server } from "@0xkey-io/sdk-server";

const initAuthResponse = await server.sendOtp({
  suborgID: suborgId!,
  otpType,
  contact: value,
  ...(emailCustomization && { emailCustomization }),
  ...(sendFromEmailAddress && { sendFromEmailAddress }),
  ...(customSmsMessage && { customSmsMessage }),
  userIdentifier: authIframeClient?.iframePublicKey!,
});

if (initAuthResponse && initAuthResponse.otpId) {
  // proceed to verifyOtp
} else {
  // error handling
}
```

#### Parameters

<ParamField body="request" type="SendOtpRequest" required>
  An object containing the parameters to initiate an `EMAIL` or `SMS` OTP
  authentication flow.
</ParamField>

<ParamField body="suborgID" type="string" required>
  The ID of the sub organization for the given request.
</ParamField>

<ParamField body="otpType" type="string" required>
  The type of OTP request, either `EMAIL` or `SMS`.
</ParamField>

<ParamField body="contact" type="string" required>
  The contact information (email or phone number) where the OTP will be sent.
</ParamField>

<ParamField body="customSmsMessage" type="string">
  Use to customize the SMS message.
</ParamField>

<ParamField body="userIdentifier" type="string">
  IP Address, iframePublicKey, or other unique identifier used for rate
  limiting.
</ParamField>

### `verifyOtp()`

Verify the OTP Code sent to the user via `EMAIL` or `SMS`. If verification is successful, a Session is returned which is used to log in with.

```typescript
import { server } from "@0xkey-io/sdk-server";

const authSession = await server.verifyOtp({
  suborgID: suborgId,
  otpId,
  otpCode: otp,
  targetPublicKey: authIframeClient!.iframePublicKey!,
  sessionLengthSeconds,
});

if (authSession?.token) {
  // log in with Session
  await authIframeClient!.loginWithSession(authSession);
  // call onValidateSuccess callback
  await onValidateSuccess();
} else {
  // error handling
}
```

#### Parameters

<ParamField body="request" type="VerifyOtpRequest" required>
  An object containing the parameters to verify an OTP authentication attempt.
</ParamField>

<ParamField body="suborgID" type="string" required>
  The ID of the sub organization for the given request.
</ParamField>

<ParamField body="otpId" type="string" required>
  The ID for the given OTP request. This ID is returned in the `SendOtpResponse`
  from `sendOtp()`.
</ParamField>

<ParamField body="otpCode" type="string" required>
  The OTP Code sent to the user.
</ParamField>

<ParamField body="targetPublicKey" type="string" required>
  The public key of the target user.
</ParamField>

<ParamField body="sessionLengthSeconds" type="number">
  Specify the length of the session in seconds. Defaults to 900 seconds or 15
  minutes.
</ParamField>

### `oauth()`

Complete an OAuth authentication flow once the OIDC Token has been obtained from the OAuth provider.

```typescript
import { server } from "@0xkey-io/sdk-server";

const oauthSession = await server.oauth({
  suborgID: suborgId!,
  oidcToken: credential,
  targetPublicKey: authIframeClient?.iframePublicKey!,
  sessionLengthSeconds: authConfig.sessionLengthSeconds,
});

if (oauthSession && oauthSession.token) {
  // log in with Session
  await authIframeClient!.loginWithSession(oauthSession);
  // call onAuthSuccess callback
  await onAuthSuccess();
} else {
  // error handling
}
```

#### Parameters

<ParamField body="request" type="OauthRequest" required>
  An object containing the parameters to complete an OAuth authentication flow.
</ParamField>

<ParamField body="suborgID" type="string" required>
  The ID of the sub organization for the given request.
</ParamField>

<ParamField body="oidcToken" type="string" required>
  The OIDC (OpenID Connect) Token issued by the OAuth provider which contains
  basic profile information about the user.
</ParamField>

<ParamField body="targetPublicKey" type="string" required>
  The public key of the target user.
</ParamField>

<ParamField body="sessionLengthSeconds" type="number">
  Specify the length of the session in seconds. Defaults to 900 seconds or 15
  minutes.
</ParamField>

### `sendCredential()`

Send a login credential to a user's email address.

```typescript
import { server } from "@0xkey-io/sdk-server";

const sendCredentialResponse = await server.sendCredential({
  email,
  targetPublicKey: authIframeClient?.iframePublicKey!,
  organizationId: suborgId!,
  ...(apiKeyName && { apiKeyName }),
  ...(sendFromEmailAddress && { sendFromEmailAddress }),
  ...(sessionLengthSeconds && { sessionLengthSeconds }),
  ...(invalidateExisting && { invalidateExisting }),
  ...(emailCustomization && { emailCustomization }),
  ...(sendFromEmailAddress && { sendFromEmailAddress }),
});
```

#### Parameters

<ParamField body="request" type="InitEmailAuthRequest" required>
  An object containing the parameters to send a login credential via email.
</ParamField>

<ParamField body="email" type="string" required>
  The email address provided by the user.
</ParamField>

<ParamField body="targetPublicKey" type="string" required>
  The public key of the target user.
</ParamField>

<ParamField body="organizationId" type="string" required>
  The ID of the sub organization for the given request.
</ParamField>

<ParamField body="apiKeyName" type="string">
  The name of the API Key.
</ParamField>

<ParamField body="userIdentifier" type="string">
  IP Address, iframePublicKey, or other unique identifier used for rate
  limiting.
</ParamField>

<ParamField body="sessionLengthSeconds" type="number">
  Specify the length of the session in seconds. Defaults to 900 seconds or 15
  minutes.
</ParamField>

<ParamField body="invalidateExisting" type="boolean">
  Invalidate all pre-existing sessions. Defaults to `false`.
</ParamField>

<ParamField body="emailCustomization" type="EmailCustomization">
  An option to customize the email.
</ParamField>

<ParamField body="sendFromEmailAddress" type="string">
  Provide a custom email address which will be used as the sender of the email.
</ParamField>
