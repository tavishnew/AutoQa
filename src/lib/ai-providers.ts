import { api } from "./api";

export type ProviderName = "OPENROUTER" | "NVIDIA" | "OLLAMA";
export type ProviderStatus = "NOT_CONFIGURED" | "CONNECTED" | "CONNECTION_FAILED" | "DISABLED";

export type AIProviderSettings = {
  provider: ProviderName;
  label: string;
  configured: boolean;
  enabled: boolean;
  status: ProviderStatus;
  model: string | null;
  baseUrl: string | null;
  apiKeyPreview?: string;
  lastTestedAt: string | null;
};

export type AIProviderSettingsData = {
  providers: AIProviderSettings[];
  defaultProvider: ProviderName | null;
  fallbackProvider: ProviderName | null;
  fallbackEnabled: boolean;
};

export type ProviderInput = { provider: ProviderName; model: string; apiKey?: string; baseUrl?: string; enabled?: boolean };
type WorkspaceRequest = { headers: Record<string, string> };
const forWorkspace = (workspaceId: string): WorkspaceRequest => ({ headers: { "X-AutoQA-Workspace": workspaceId } });

export async function getAIProviders(workspaceId: string): Promise<AIProviderSettingsData> {
  return (await api<{ success: true; data: AIProviderSettingsData }>("/api/settings/ai-providers", forWorkspace(workspaceId))).data;
}

export async function saveAIProvider(workspaceId: string, input: ProviderInput): Promise<void> {
  await api("/api/settings/ai-providers", { method: "POST", body: input, ...forWorkspace(workspaceId) });
}

export async function updateAIProvider(workspaceId: string, provider: ProviderName, input: Partial<Omit<ProviderInput, "provider">>): Promise<void> {
  await api(`/api/settings/ai-providers/${provider}`, { method: "PATCH", body: input, ...forWorkspace(workspaceId) });
}

export async function deleteAIProvider(workspaceId: string, provider: ProviderName): Promise<void> {
  await api(`/api/settings/ai-providers/${provider}`, { method: "DELETE", ...forWorkspace(workspaceId) });
}

export async function testAIProvider(workspaceId: string, provider: ProviderName): Promise<{ connected: boolean; message: string }> {
  return (await api<{ success: true; data: { connected: boolean; message: string } }>(`/api/settings/ai-providers/${provider}/test`, { method: "POST", ...forWorkspace(workspaceId) })).data;
}

export async function getAIProviderModels(workspaceId: string, provider: ProviderName): Promise<string[]> {
  return (await api<{ success: true; data: { models: string[] } }>(`/api/settings/ai-providers/${provider}/models`, forWorkspace(workspaceId))).data.models;
}

export async function getDefaultAIProvider(workspaceId: string): Promise<Pick<AIProviderSettingsData, "defaultProvider" | "fallbackProvider" | "fallbackEnabled">> {
  return (await api<{ success: true; data: Pick<AIProviderSettingsData, "defaultProvider" | "fallbackProvider" | "fallbackEnabled"> }>("/api/settings/ai/default", forWorkspace(workspaceId))).data;
}

export async function setDefaultAIProvider(workspaceId: string, input: Partial<Pick<AIProviderSettingsData, "defaultProvider" | "fallbackProvider" | "fallbackEnabled">>): Promise<void> {
  await api("/api/settings/ai/default", { method: "PATCH", body: input, ...forWorkspace(workspaceId) });
}
