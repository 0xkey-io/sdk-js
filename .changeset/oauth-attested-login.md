---
"@0xkey-io/core": minor
"@0xkey-io/react-wallet-kit": minor
"@0xkey-io/react-native-wallet-kit": minor
---

OAuth login is now stamped with the OIDC token and its bound key, like OTP
login. The user's own MFA policies apply to it, and `onMfaRequired` is called
when another factor is needed. `loginWithOauth`, `signUpWithOauth` and
`completeOauth` accept `sessionProfileId` and `expirationSeconds`.

A server that does not accept attested logins still gets the previous Auth
Proxy request, unless `sessionProfileId` is set: that login fails rather than
return a session without the requested limits.

The public key must be available in the client's key storage. The session
length is now `expirationSeconds` (900 by default in core); the wallet kits
pass the configured length. The Auth Proxy fallback keeps using its own.
