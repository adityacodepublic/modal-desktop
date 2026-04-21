# Modal Desktop

Desktop agent session orchestration, and relay-backed worker routing.

## Services

- `session-service` on port `3458`
- `session-relay` on port `8787`

## Common usage

```powershell
bun run dev:session-service
bun run dev:session-relay
```
