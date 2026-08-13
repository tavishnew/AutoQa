# AutoQA User-Configurable AI Providers — Implementation and Audit Handoff

**Prepared by:** Manus AI  
**Status:** Completed, audited, and validated  
**Feature scope:** Workspace-scoped OpenRouter, NVIDIA, and Ollama configuration in the existing AutoQA dashboard Settings view.

## Completion Summary

The existing AutoQA provider abstraction and `AIProviderConfig` model were extended rather than replaced. The original dashboard visual language, navigation, and Settings route were retained. The former single generic provider field was replaced with an **AI Providers** section containing distinct OpenRouter, NVIDIA, and Ollama cards, along with default-provider and optional fallback controls.

| Capability | Delivered behavior |
|---|---|
| Provider support | OpenRouter, NVIDIA, and Ollama are represented through one extensible server-side provider service. |
| Credentials | OpenRouter and NVIDIA credentials are AES-256-GCM encrypted before persistence. Ollama has no API-key field. |
| Workspace isolation | Every provider settings request derives the workspace from an authenticated membership-checked `X-AutoQA-Workspace` request header; no `workspaceId` query parameter exposes another workspace. |
| Permissions | OWNER and ADMIN can save, edit, delete, test, enable/disable, and select defaults/fallbacks. MEMBER and VIEWER can read safe provider summaries but cannot mutate credentials. |
| Safe API responses | Settings responses return provider metadata and an optional `••••••••last4` preview only. They never return plaintext or encrypted API keys. |
| Status | The backend returns **Not configured**, **Connected**, **Connection failed**, or **Disabled** based on persisted configuration, enablement, and the last backend connection test. |
| Model discovery | OpenRouter and NVIDIA use their OpenAI-compatible models endpoints. Ollama uses `GET /api/tags`. Users can still enter a model manually if discovery is unavailable. [1] [2] [3] |
| Connection testing | The backend decrypts only at request time, issues a minimal request, stores only `CONNECTED` or `FAILED` state and timestamp, and returns sanitized messages. |
| Default/fallback | A workspace must select an enabled configured default before database-backed AI generation or failure analysis runs. A fallback is used only when its explicit toggle is enabled and the primary call fails. |
| AI provenance | AI-generated test cases record the provider and model that created them. Failure analyses already record both values. |

## Files Changed

| File | Change |
|---|---|
| `prisma/schema.prisma` | Extended `Workspace`, `AIProviderConfig`, and `TestCase`; added `ProviderConnectionStatus`. |
| `prisma/migrations/20260811170228_user_configurable_ai_providers/migration.sql` | Non-destructive migration for provider status, masked suffixes, default/fallback selection, and generation provenance. |
| `server/ai.ts` | Reworked into the unified secure provider service, including encryption, settings projection, model discovery, connection tests, default/fallback resolution, and AI invocation. |
| `server/routes.ts` | Added the authenticated `/api/settings/ai-*` and `/api/settings/ai-providers*` endpoints; persists generation provider/model provenance. |
| `server/runner.ts` | Suppresses expected missing-default configuration during automatic failure analysis rather than treating it as a worker warning. |
| `src/lib/ai-providers.ts` | Added typed centralized frontend settings helpers. |
| `src/routes/dashboard.tsx` | Extended the existing Settings page with provider cards, model selection, tests, defaults, fallback, enablement, removal, and safe status UI. |
| `tests/api.integration.test.ts` | Added encryption, masked response, discovery, connection test, OWNER/ADMIN/MEMBER/VIEWER/outsider access, default, fallback, and AI selection coverage. |
| `.env.example` | Documents dashboard credentials as the primary flow and infrastructure-level keys as optional fallbacks only. |

## Database Migration

The migration **`20260811170228_user_configurable_ai_providers`** was created and applied locally. It is additive and does not destroy existing data.

| Model / field | Purpose |
|---|---|
| `AIProviderConfig.apiKeyLastFour` | Stores only a non-secret suffix for masked UI preview, avoiding decryption during settings reads. |
| `AIProviderConfig.lastConnectionStatus` | Stores `CONNECTED` or `FAILED` based on backend connection tests. |
| `AIProviderConfig.lastTestedAt` | Records when a connection was last tested. |
| `Workspace.defaultAIProvider` | The explicit database-backed provider used for generation and failure analysis. |
| `Workspace.fallbackAIProvider` / `fallbackEnabled` | Optional, opt-in fallback configuration. |
| `TestCase.generatedProvider` / `generatedModel` | Provenance for AI-generated test definitions. |

## APIs Added

All endpoints require an authenticated session. Provider endpoints use the membership-validated `X-AutoQA-Workspace` header and never accept workspace identity in a URL query parameter.

| Method | Endpoint | Permission | Behavior |
|---|---|---|---|
| `GET` | `/api/settings/ai-providers` | MEMBER+ | Returns safe provider summaries, status, model, base URL, masked key suffix, default, and fallback settings. |
| `POST` | `/api/settings/ai-providers` | ADMIN+ | Validates, encrypts, and saves a provider. |
| `PATCH` | `/api/settings/ai-providers/:provider` | ADMIN+ | Updates model, optional replacement key, Ollama URL, or enabled state; blank keys preserve stored ciphertext. |
| `DELETE` | `/api/settings/ai-providers/:provider` | ADMIN+ | Removes configuration and clears matching default/fallback selection. |
| `POST` | `/api/settings/ai-providers/:provider/test` | ADMIN+ | Decrypts only for the outbound request, tests safely, and records backend status. |
| `GET` | `/api/settings/ai-providers/:provider/models` | MEMBER+ | Retrieves safe model identifiers; the UI permits manual entry if retrieval fails. |
| `GET` | `/api/settings/ai/default` | MEMBER+ | Returns default/fallback selection. |
| `PATCH` | `/api/settings/ai/default` | ADMIN+ | Sets a default and optional distinct fallback after validating that both are configured and enabled. |

## Security Implementation and Audit

> **Audit conclusion:** No unresolved credential-exposure defect was found after remediation and final validation.

The credential security design is intentionally server-side. A submitted key travels to the authenticated API over the application's HTTPS-capable request path, is validated with Zod, encrypted through the existing AES-256-GCM system using the server `ENCRYPTION_KEY`, and stored as `encryptedApiKey`. The browser receives only a masked `apiKeyPreview` generated from `apiKeyLastFour`.

| Audit item | Result |
|---|---|
| Plaintext API keys returned by provider APIs | **Not found.** Responses select only safe metadata and a masked suffix. |
| Plaintext API keys stored in the database | **Not found.** OpenRouter/NVIDIA values are encrypted before `upsert`/`update`; Ollama stores no key. |
| Provider keys in frontend environment or browser storage | **Not found.** Frontend keys exist only briefly in password-type React state while being submitted. No `localStorage` or `sessionStorage` provider credential use exists. |
| Keys in URLs or query strings | **Not found.** Provider credentials are body fields only; workspace selection uses an authenticated header. |
| Keys in logs or error messages | **Not found.** External failures are mapped to controlled error codes/messages, and no provider response body is returned or logged. |
| Unauthorized workspace access | **Blocked.** A membership check runs for every provider operation; tests cover an outsider and MEMBER/VIEWER mutations. |
| Disabled provider use | **Blocked.** Provider resolution only uses enabled configurations. |
| Silent fallback | **Blocked.** Fallback is used only when `fallbackEnabled` is true and a distinct fallback has been configured. |
| Dependency vulnerabilities | **No known production vulnerabilities.** `pnpm audit --prod --audit-level=low` passes. |

The static audit searched repository source for `OPENROUTER_API_KEY`, `NVIDIA_API_KEY`, `API_KEY`, `encryptedApiKey`, browser storage calls, URL/key combinations, and logging patterns. The only environment references are optional server-level fallback configuration and the only encryption/decryption logic is server-side in `server/ai.ts` and `server/security.ts`.

## Provider and Model Behavior

OpenRouter model discovery calls its Models API under the configured API base URL. NVIDIA NIM supports an OpenAI-compatible `/v1/models` endpoint in compatible deployments. Ollama lists locally installed models using `/api/tags`; its configured base URL defaults to `http://localhost:11434`. [1] [2] [3]

If discovery is unavailable or a provider is offline, the UI retains a manual model field. Saving a model validates provider names and model syntax via Zod. The Test Connection action is deliberately separate: it verifies credentials or reachability at the backend, updates the persisted status, and avoids exposing raw provider errors.

## AI Test Generation and Failure Analysis Selection

When generation or analysis occurs, the server follows this sequence:

```text
Authenticated workspace → explicit default provider → enabled encrypted configuration
→ decrypt only for provider request → selected model → validated provider response
→ persisted test/analysis provenance
```

If no workspace default is selected, the server returns `AI_DEFAULT_PROVIDER_NOT_CONFIGURED` with direction to **Settings → AI Providers**. It does not invent output or silently choose a workspace provider. When the optional fallback switch is enabled, the server records the provider/model actually returned from the fallback response.

## Local Configuration

```bash
pnpm install
cp .env.example .env
# Set DATABASE_URL, SESSION_SECRET, and a base64-encoded 32-byte ENCRYPTION_KEY.
pnpm db:generate
pnpm db:deploy
pnpm start:server
# In another terminal:
pnpm dev
```

Open `http://localhost:5173`, sign in, and navigate to **Dashboard → Settings → AI Providers**. Add a provider, choose/enter a model, test it, save it, then set it as the default. OpenRouter/NVIDIA keys do not need to be placed in `.env` for normal workspace operation. They remain optional server-level fallback values only.

For Ollama, start an Ollama service reachable from the backend and use its base URL, normally `http://localhost:11434`. The Test Connection action will report a sanitized offline failure if it is not reachable.

## Tests Performed

| Check | Result |
|---|---|
| `pnpm db:migrate --name user_configurable_ai_providers` | Passed; migration created and applied. |
| `pnpm lint` | Passed with no warnings. |
| `pnpm exec tsc --noEmit` | Passed. |
| `pnpm test` | Passed: **9/9** integration tests. |
| `pnpm build` | Passed. Vite reports only a non-blocking JavaScript bundle-size advisory. |
| `pnpm audit --prod --audit-level=low` | Passed: **No known vulnerabilities found**. |
| Live browser check | Passed for authenticated dashboard loading, initial provider cards, Ollama configuration save, and persisted model rendering. |

## Residual Deployment Consideration

Ollama intentionally permits a workspace owner/admin to configure a private-LAN endpoint because that is required for remote or local Ollama servers. In a production environment that accepts untrusted administrators, isolate provider network requests in an egress-controlled worker/container and restrict reachable address ranges according to the organization's network policy.

## References

[1] [OpenRouter Models API documentation](https://openrouter.ai/docs/guides/overview/models)  
[2] [NVIDIA NIM LLM API reference — list models](https://docs.nvidia.com/nim/large-language-models/latest/api-reference.html)  
[3] [Ollama API — list local models](https://docs.ollama.com/api/tags)
