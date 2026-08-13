# AutoQA Backend Implementation and Audit

**Prepared by:** Manus AI  
**Status:** Completed and validated  
**Scope:** Existing React/Vite frontend retained; Node.js, Fastify, PostgreSQL, Prisma, Zod, secure cookies, Resend, Playwright, AI-provider abstraction, real test execution, analytics, and an independent audit were added.

## Implementation Summary

The supplied repository was a frontend-only Vite application. Its sign-in and sign-up views used simulated timeouts, while the dashboard was composed entirely of hardcoded statistics, suites, and test runs. The existing visual system and routes were preserved. The project now contains a Fastify API server, Prisma/PostgreSQL persistence layer, validated session authentication, workspace RBAC, invitation workflows, project/suite/test management, controlled Playwright and HTTP API execution, failure-analysis integration points, real analytics, and live run events.

| Area | Delivered behavior |
|---|---|
| Authentication | Passwords use parameterized Node `scrypt`; sessions are signed HTTP-only cookies backed by persisted, expiring, revocable database session records. Registration creates an owner workspace and email-verification token. Password reset revokes all prior sessions. |
| Authorization | Every workspace, project, suite, test, run, provider, and artifact operation validates membership and the minimum OWNER, ADMIN, MEMBER, or VIEWER role. |
| Invitations | Invitation tokens are random, hashed at rest, expire after seven days, prevent reuse and duplicate pending invitations, and require acceptance by the invited email address. |
| Testing | Browser and API test definitions are stored as structured data. Browser tests execute Playwright steps; API tests persist sanitized request/response/assertion details. Runs are asynchronous and stream status events through SSE. |
| Test safety | Generated Playwright source is display-only and is never executed. The runner executes structured steps only, restricts browser network requests to the configured project origin, constrains API URLs to the project origin, blocks private targets in production, captures failure screenshots and traces, and authorizes artifact retrieval. |
| AI providers | OpenRouter, NVIDIA, and Ollama are represented by a server-side provider abstraction. Stored API keys use AES-256-GCM encryption and are never returned by API responses. Missing configuration produces an explicit `AI_PROVIDER_NOT_CONFIGURED` response. The generation flow sends structured discovery evidence and validates the model output with Zod before creating draft tests. |
| Dashboard integration | Sign-up, sign-in, password reset, email verification, invitation acceptance, dashboard data, suites, run triggering, settings, provider configuration, project creation, and real empty/loading/error states now use a centralized API client. Hardcoded dashboard metrics were removed. |
| Operations | Prisma migrations, environment template, lint configuration, integration tests, production build scripts, restart recovery for queued runs, and a development same-origin Vite API proxy are included. |

## Database and Migrations

The PostgreSQL schema includes `User`, `Session`, `AuthToken`, `Workspace`, `WorkspaceMember`, `Invitation`, `Project`, `TestSuite`, `TestCase`, `TestRun`, `TestResult`, `FailureAnalysis`, and `AIProviderConfig`, together with required enums, unique constraints, indexes, and cascading relationships.

Three migrations are present and were applied to the local validation database:

| Migration | Purpose |
|---|---|
| `initial_autoqa_backend` | Introduces the core AutoQA data model. |
| `direct_test_runs` | Ensures `/api/tests/:id/run` executes exactly the selected test case. |
| `persisted_sessions` | Adds expiring, revocable server-side session records. |

## Validation Evidence

All final checks passed in the completed project directory.

| Check | Result |
|---|---|
| `pnpm db:generate` | Passed. |
| `pnpm db:migrate` | Passed against a local PostgreSQL 16 database. |
| `pnpm lint` | Passed with no warnings or errors. |
| `pnpm exec tsc --noEmit` | Passed. |
| `pnpm test` | Passed: **7/7** integration tests. |
| `pnpm build` | Passed. Vite emitted a non-blocking bundle-size advisory only. |
| `pnpm audit --prod --audit-level=low` | Passed: **No known vulnerabilities found**. |
| Live frontend/backend check | Passed. Account registration, same-origin cookie session, `/api/auth/me`, and authenticated zero-data dashboard rendering were verified in a browser. |

The integration suite covers registration, verification, invalid and valid login, logout revocation, reset password, workspace isolation, role permissions, invitation creation/duplication/acceptance/expiration/reuse, project/suite/test CRUD, asynchronous API execution, direct-test execution isolation, and the missing-AI-provider error path.

## Independent Audit

The final audit reviewed authentication, authorization, token storage, network boundaries, run concurrency, artifact exposure, dependency vulnerabilities, static placeholders, and frontend-backend behavior. The following issues were discovered during the work and remediated before sign-off.

| Finding | Severity before fix | Resolution |
|---|---:|---|
| Development frontend using `127.0.0.1` could fail CORS/session behavior against a `localhost` API. | High | Added restricted development loopback CORS support and a same-origin Vite `/api` proxy. Browser session validation now succeeds. |
| Logout originally only removed the browser cookie and did not invalidate a credential server-side. | High | Added persisted hashed sessions, server-side session revocation on logout, and session revocation on password reset. |
| Browser tests could potentially create cross-origin requests after a click even though explicit `goto` steps were constrained. | High | Added Playwright context request routing that permits only HTTP(S) traffic to the configured project origin. |
| A high-severity transitive `effect` package advisory appeared through Prisma configuration. | High | Applied a supported workspace-level override to version `3.22.1`; the final production dependency audit reports no known vulnerabilities. |
| Single-test execution used the suite target and could execute neighboring tests. | High | Added `TestRun.testCaseId`, an index, migration, runner selection logic, and a focused test proving only the requested test runs. |
| Test-run claiming was not safe if multiple server processes observed the same queued row. | Medium | Added atomic `QUEUED → RUNNING` claims and conditional completion/failure updates, preventing duplicate completion and cancellation overwrite. |
| Generated test discovery was not grounded in actual application evidence. | Medium | Added controlled HTML discovery of title, links, forms, fields, and controls; generation receives that evidence and still validates structured output. |
| Failure artifact paths were stored but not accessible through an authorization check. | Medium | Added `GET /api/artifacts/*`, which verifies the artifact belongs to an accessible run and rejects traversal outside the storage root. |
| Several unused imports and no flat ESLint configuration prevented a clean lint workflow. | Low | Added `eslint.config.js` and resolved warnings; final lint passes cleanly. |

> **Audit result:** No unresolved critical or high-severity implementation defects were found after remediation and validation.

## Remaining Production Considerations

The project is runnable and functionally complete for the provided local stack. The following are deliberate deployment considerations rather than current defects.

| Consideration | Recommended production treatment |
|---|---|
| Run workers | The current worker is asynchronous, database-backed, restart-aware, and atomically claims jobs. For higher throughput or strict process isolation, move execution to a dedicated queue/worker service and use isolated browser containers. |
| Network isolation | Production blocks private project targets and browser tests are same-origin constrained. A deployment that tests untrusted applications should additionally enforce network egress controls at the worker/container boundary. |
| External providers | No Resend, OpenRouter, NVIDIA, or Ollama credential was supplied, so no external account or provider was claimed as configured. Development without Resend writes a local delivery log rather than pretending an email was sent. |
| OAuth | The original GitHub/Google buttons were placeholders. They now explicitly state that OAuth is unconfigured rather than presenting a dead action. Add an OAuth provider only after supplying its credentials and callback URLs. |
| Client bundle size | The Vite build completes, but produces a non-blocking JavaScript size advisory. Route-level splitting is the recommended next performance optimization. |

## Required Manual Configuration

Copy `.env.example` to `.env` and supply real deployment values. Do not commit `.env`.

| Setting | Required for | Notes |
|---|---|---|
| `DATABASE_URL` | All application data | PostgreSQL connection string. Run `pnpm db:deploy` in deployment. |
| `SESSION_SECRET` | Signed session cookies | Use a long, cryptographically random secret. |
| `ENCRYPTION_KEY` | Stored AI-provider keys | Must be a base64-encoded **32-byte** key. |
| `FRONTEND_URL` | CORS and email links | Set the public frontend origin exactly. |
| `RESEND_API_KEY` and `RESEND_FROM_EMAIL` | Verification, reset, and invitation email | Verify the sender/domain in Resend. |
| `OPENROUTER_API_KEY` / `OPENROUTER_MODEL` | OpenRouter generation and analysis | Optional when configuring a workspace provider in Settings instead. [1] |
| `NVIDIA_API_KEY` / `NVIDIA_MODEL` | NVIDIA generation and analysis | Optional when configuring a workspace provider in Settings instead. [2] |
| `OLLAMA_BASE_URL` / `OLLAMA_MODEL` | Local Ollama generation and analysis | Ensure the model service is reachable from the backend worker. [3] |
| OAuth client credentials | Social sign-in | Not implemented because none were supplied. |

## Runbook

```bash
pnpm install
cp .env.example .env
# Set the values listed above.
pnpm db:generate
pnpm db:migrate --name initial
pnpm start:server
# In another terminal:
pnpm dev
```

The API listens on `http://localhost:8787` and the Vite frontend serves on `http://localhost:5173`. During development, the frontend proxies `/api` to the backend, preserving the secure HTTP-only session flow.

## References

[1] [OpenRouter Quickstart — chat completions endpoint](https://openrouter.ai/docs/quickstart)  
[2] [NVIDIA NIM LLM API Reference — OpenAI-compatible chat completions](https://docs.nvidia.com/nim/large-language-models/latest/api-reference.html)  
[3] [Ollama Chat API Reference](https://docs.ollama.com/api/chat)
