import "dotenv/config";

import path from "node:path";
import { z } from "zod";

const envSchema = z.object({
  NODE_ENV: z.enum(["development", "test", "production"]).default("development"),
  PORT: z.coerce.number().int().min(1).max(65535).default(8787),
  DATABASE_URL: z.string().url(),
  FRONTEND_URL: z.string().url().default("http://localhost:5173"),
  SESSION_SECRET: z.string().min(32),
  RESEND_API_KEY: z.string().min(1).optional(),
  RESEND_FROM_EMAIL: z.string().min(3).default("AutoQA <onboarding@resend.dev>"),
  OPENROUTER_API_KEY: z.string().min(1).optional(),
  OPENROUTER_MODEL: z.string().min(1).optional(),
  NVIDIA_API_KEY: z.string().min(1).optional(),
  NVIDIA_MODEL: z.string().min(1).optional(),
  OLLAMA_BASE_URL: z.string().url().default("http://localhost:11434"),
  OLLAMA_MODEL: z.string().min(1).optional(),
  ENCRYPTION_KEY: z.string().min(1),
  ARTIFACTS_DIR: z.string().default("storage"),
});

const parsed = envSchema.safeParse(process.env);
if (!parsed.success) {
  throw new Error(`Invalid environment configuration: ${parsed.error.issues.map((issue) => issue.path.join(".")).join(", ")}`);
}

const encryptionKey = Buffer.from(parsed.data.ENCRYPTION_KEY, "base64");
if (encryptionKey.length !== 32) {
  throw new Error("ENCRYPTION_KEY must be a base64-encoded 32-byte key.");
}

export const config = {
  ...parsed.data,
  encryptionKey,
  artifactsDir: path.resolve(process.cwd(), parsed.data.ARTIFACTS_DIR),
  isProduction: parsed.data.NODE_ENV === "production",
  cookieName: "autoqa_session",
} as const;
