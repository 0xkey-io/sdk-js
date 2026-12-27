---
"@0xkey-io/http": patch
---

Report a used-up quota as an error. The service answers it with status 429, and
the client took it for a rate limit and sent the request again. The second
answer has status 200 and a failed activity, so the error went unnoticed. Rate
limits are still retried.
