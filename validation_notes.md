# Live UI validation notes

The Vite frontend loaded successfully at `http://127.0.0.1:5173` and preserved the supplied marketing visual language. The existing signup screen loaded at `/signup`; its previously inert social-login controls now explicitly state that OAuth has not been configured, preventing a misleading fake action. The form shows the real email/password account inputs and terms checkbox required for backend registration.

Live validation remains in progress for account creation and dashboard loading against the Fastify backend at `http://127.0.0.1:8787`.

The isolated live signup form accepted input and the terms checkbox. On submission it displayed the generic client error “Could not create your account.” This indicates the static build and form handler rendered correctly but the live browser request did not complete successfully; the request path and backend availability now require diagnosis before sign-off.

After the CORS correction, live registration completed and displayed the verification confirmation. Attempting to open the workspace redirected to the sign-in screen, indicating that the browser session was not accepted on the dashboard request. The cookie/session request path requires diagnosis before completing live validation.

The frontend was updated to proxy `/api` requests through Vite, making the browser API session same-origin. After restart, the sign-in screen still renders correctly and is ready for a fresh secure-session validation.

During the fresh sign-in validation, normal browser field targeting reported stale interaction stamps after the Vite restart. The visible controls remained present; the test account credentials were therefore populated through the page DOM while preserving the application’s React input events. The next step is the normal visible submit action.

The restarted browser’s element-index automation retained stale stamps and its first DOM-input attempt was reset by the controlled React form. This is a browser-driving artifact rather than a backend error; direct DOM inspection confirmed the fields remained empty. Coordinate targeting will be retried at the measured input centers.

The corrected same-origin browser API path was validated successfully: a real `POST /api/auth/login` returned HTTP 200 and its HTTP-only session cookie was accepted by a subsequent `GET /api/auth/me` request, which returned HTTP 200 and one workspace. The field-targeting issue is confined to the test browser’s visual automation stamps, not the application session implementation.

The authenticated dashboard then loaded successfully through the real frontend integration. It displayed the newly created workspace and owner role, selected no project, zero-valued real analytics, and explicit empty states rather than the original hardcoded dashboard statistics.


## Provider settings validation

The updated backend started successfully. A new isolated local account was created through the same-origin `/api/auth/register` request path; the backend returned HTTP 201, created a workspace, and issued the persisted browser session cookie. Provider Settings UI validation is continuing with this account.
The authenticated dashboard Settings view loaded with the existing AutoQA visual language intact. It now contains the **Settings / AI Providers** section, default and fallback selectors, and separate OpenRouter, NVIDIA, and Ollama cards with masked-key, model, model-discovery, test-connection, save, enablement, and removal controls. All three initially show a backend-derived **Not configured** state.
The local Ollama configuration was saved through the same authenticated dashboard API route and returned HTTP 201 with only non-secret provider fields. No API key was involved or exposed. The dashboard is being re-opened to verify that its Settings card reflects the persisted configuration.
After reload, the Ollama card displayed the persisted `qwen2.5:3b` model and enabled/removal controls, while no API key was returned because Ollama does not use one. The visible **Test connection** action was invoked against the locally configured endpoint; its backend-driven result will be checked during the final live audit.
