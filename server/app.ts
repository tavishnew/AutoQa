import Fastify from "fastify";
import cookie from "@fastify/cookie";
import cors from "@fastify/cors";
import rateLimit from "@fastify/rate-limit";

import { config } from "./config.js";
import { prisma } from "./db.js";
import { registerRoutes } from "./routes.js";
import { AppError } from "./security.js";

export async function buildApp() {
  const app = Fastify({
    logger: config.NODE_ENV === "production" ? { level: "info", redact: ["req.headers.authorization", "req.headers.cookie", "req.body.password", "req.body.apiKey", "req.body.token"] } : { level: "warn", redact: ["req.headers.authorization", "req.headers.cookie", "req.body.password", "req.body.apiKey", "req.body.token"] },
    bodyLimit: 1_000_000,
    trustProxy: false,
  });

  await app.register(cookie, { secret: config.SESSION_SECRET, hook: "onRequest" });
  const allowedOrigins = new Set([config.FRONTEND_URL, ...(config.NODE_ENV === "development" ? ["http://127.0.0.1:5173", "http://127.0.0.1:5174", "http://localhost:5173", "http://localhost:5174"] : [])]);
  await app.register(cors, {
    origin: (origin, callback) => {
      if (!origin || allowedOrigins.has(origin)) callback(null, true);
      else callback(new Error("Origin not allowed"), false);
    },
    credentials: true,
    methods: ["GET", "POST", "PATCH", "PUT", "DELETE", "OPTIONS"],
  });
  await app.register(rateLimit, { global: true, max: 120, timeWindow: "1 minute", keyGenerator: (request) => request.ip });

  app.setErrorHandler((error, _request, reply) => {
    if (error instanceof AppError) return reply.code(error.statusCode).send({ error: { code: error.code, message: error.message, ...(error.details ? { details: error.details } : {}) } });
    if ("validation" in error) return reply.code(400).send({ error: { code: "VALIDATION_ERROR", message: "Request validation failed." } });
    if (typeof error.statusCode === "number" && error.statusCode >= 400 && error.statusCode < 500) {
      return reply.code(error.statusCode).send({ error: { code: error.code ?? "REQUEST_REJECTED", message: error.statusCode === 429 ? "Too many requests. Please try again later." : "Request could not be processed." } });
    }
    app.log.error({ error: error.message, code: error.code }, "Unhandled request error");
    return reply.code(500).send({ error: { code: "INTERNAL_ERROR", message: "An unexpected error occurred." } });
  });

  app.addHook("onClose", async () => { await prisma.$disconnect(); });
  await registerRoutes(app);
  return app;
}
