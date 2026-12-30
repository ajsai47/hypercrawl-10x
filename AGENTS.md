# hypercrawl

Notes for coding agents and contributors.

- Build, test and run commands are in the root `package.json` and `README.md`.
- Run `npm run typecheck` and the relevant `npm test -- <path>` before opening a pull request.
- Never commit secrets, `.env` files, `hosted.json` or saved browser sessions.
- Keep provider credentials in environment variables; nothing in the code should name a
  specific deployment, host or account.

## Read routing

- Follow [Where a read runs](README.md#where-a-read-runs). Keep approved current-profile
  LinkedIn reads on Collector and other device-bound tasks on the user's device.
- Use the hosted engine for public pages. For repeated collection, job boards, directories
  and explicit IP protection, use `hypercrawl_read` with `protectIp: true` from the start.
- Keep IPRoyal credentials in the engine environment. Never retry denied or protected
  traffic directly. Confirm the observed exit separately from the configured route.
