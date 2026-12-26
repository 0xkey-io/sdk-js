---
"@0xkey-io/sdk-server": minor
---

**Breaking:** security fix. Remove the API proxy helpers `expressProxyHandler`,
`nextProxyHandler` and `apiProxy`, and the `ZeroXKeyProxyHandlerConfig` type.

If you use these helpers, take the proxy route out. For each action your app
needs, add a server endpoint that checks who the caller is, builds the request on
the server, and calls `zeroXKey.apiClient()` directly.
