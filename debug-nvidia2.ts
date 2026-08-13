import { prisma } from "./server/db";
import { decryptSecret } from "./server/security";

async function test() {
  const workspaceId = 'cmsq7ezrt0002vvwk0aqxhvez';
  const provider = 'NVIDIA' as any; // AIProvider.NVIDIA

  const saved = await prisma.aIProviderConfig.findUnique({
    where: { workspaceId_provider: { workspaceId, provider } },
    select: { provider: true, model: true, baseUrl: true, encryptedApiKey: true, enabled: true }
  });

  if (!saved || (provider !== 'OLLAMA' && !saved.encryptedApiKey)) {
    console.log('Provider not configured');
    return;
  }

  const baseUrl = 'https://integrate.api.nvidia.com/v1'; // providerUrl(provider, saved.baseUrl ?? undefined);
  const apiKey = decryptSecret(saved.encryptedApiKey);
  const model = saved.model;

  console.log('Base URL:', baseUrl);
  console.log('Model:', model);
  console.log('API Key (first 10 chars):', apiKey.substring(0, 10));

  const url = `${baseUrl}/chat/completions`;
  const body = JSON.stringify({ model, max_tokens: 1, temperature: 0, messages: [{ role: "user", content: "ping" }] });
  const headers = { "Content-Type": "application/json", Authorization: `Bearer ${apiKey}` };

  try {
    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), 30000); // 30 seconds
    const response = await fetch(url, { method: "POST", headers, body, redirect: "error", signal: controller.signal });
    clearTimeout(timeoutId);
    console.log('Response status:', response.status);
    console.log('Response ok:', response.ok);
    if (!response.ok) {
      const text = await response.text();
      console.log('Response body:', text);
    } else {
      const json = await response.json();
      console.log('Response JSON:', json);
    }
  } catch (error) {
    console.error('Fetch error:', error);
  }
}

test().catch(console.error);