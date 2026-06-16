import "dotenv/config";
import { NodeSDK } from "@opentelemetry/sdk-node";
import { LangfuseSpanProcessor } from "@langfuse/otel";
import { observeOpenAI } from "@langfuse/openai";
import express from "express";
import OpenAI from "openai";
import {systemPrompt} from "./helpers/system_prompt.js";
import {Analysis} from "./helpers/structured_output.js";
import {maskTraceData} from "./helpers/mask_trace_data.js";
import { z } from "zod";


const app = express();
const port = process.env.PORT || 3000;
const deepseekApiKey =
  process.env.DEEPSEEK_API_KEY || process.env.OPENAI_API_KEY;
const deepseekModel =
  process.env.DEEPSEEK_MODEL || "deepseek-v4-flash";
const vectorStoreId = process.env.OPENAI_VECTOR_STORE_ID;
const langfuseConfigured = Boolean(
  process.env.LANGFUSE_PUBLIC_KEY && process.env.LANGFUSE_SECRET_KEY,
);



const langfuseSpanProcessor = langfuseConfigured
  ? new LangfuseSpanProcessor({
      baseUrl: process.env.LANGFUSE_BASE_URL,
      environment: process.env.LANGFUSE_TRACING_ENVIRONMENT || "development",
      release: process.env.LANGFUSE_RELEASE,
      mask: maskTraceData,
    })
  : null;

const telemetrySdk = langfuseSpanProcessor
  ? new NodeSDK({ spanProcessors: [langfuseSpanProcessor] })
  : null;

telemetrySdk?.start();



app.use(express.static("public"));
app.use(express.json());

app.get("/api/health", (_request, response) => {
  response.json({
    ok: true,
    configured: Boolean(deepseekApiKey && vectorStoreId),
    tracing: langfuseConfigured,
    model: deepseekModel,
  });
});

app.post("/api/analyze", async (request, response) => {
  try {
    if (!deepseekApiKey) {
      return response.status(503).json({
        error: "Add DEEPSEEK_API_KEY to a .env file before running a review.",
      });
    }

    if (!vectorStoreId) {
      return response.status(503).json({
        error: "Add OPENAI_VECTOR_STORE_ID to a .env file before running a review.",
      });
    }

    const copy = String(request.body.copy || "").trim();
    if (copy.length < 10) {
      return response.status(400).json({ error: "Add the marketing copy to review." });
    }

    if (copy.length > 30000) {
      return response.status(400).json({
        error: "Marketing copy must be 30,000 characters or fewer.",
      });
    }

    const deepseekClient = new OpenAI({
      apiKey: deepseekApiKey,
      baseURL: "https://api.deepseek.com",
    });
    const deepseek = langfuseConfigured
      ? observeOpenAI(deepseekClient, {
          traceName: "compliance-review",
          generationName: "deepseek-compliance-analysis",
          tags: ["compliance-review", "deepseek", "file-search"],
          generationMetadata: {
            feature: "marketing-compliance-review",
            maxFileSearchResults: 2,
          },
        })
      : deepseekClient;
    const result = await deepseek.chat.completions.create({
      model: deepseekModel,
      messages: [
        { role: "system", content: systemPrompt },
        { role: "user", content: `MARKETING COPY TO REVIEW:\n\n${copy}` },
      ],
      reasoning_effort: "high",
      extra_body: {
        thinking: { type: "enabled" },
        file_search: {
          vector_store_id: vectorStoreId,
          max_number_results: 1,
          query: `Find rules relevant to the following marketing copy:\n${copy}`,
        },
      },
      response_format: { type: "json_object" },
      temperature: 0.1,
    });

    const content = result.choices[0]?.message?.content;

    if (!content) {
      throw new Error("The model did not return a structured analysis.");
    }

    return response.json(Analysis.parse(JSON.parse(content)));
  } catch (error) {
    console.error(error);
    const message =
      error?.status === 401
        ? "The DeepSeek API key was rejected."
        : error instanceof z.ZodError || error instanceof SyntaxError
          ? "DeepSeek returned an invalid analysis. Please run the review again."
        : error?.message || "The review could not be completed.";
    return response.status(error?.status || 500).json({ error: message });
  }
});

app.use((error, _request, response, _next) => {
  return response.status(400).json({ error: error.message || "Invalid request." });
});

const server = app.listen(port, () => {
  console.log(`Compliance Desk is running at http://localhost:${port}`);
  console.log(
    langfuseConfigured
      ? "Langfuse tracing is enabled."
      : "Langfuse tracing is disabled; add LANGFUSE_PUBLIC_KEY and LANGFUSE_SECRET_KEY to enable it.",
  );
});

let shuttingDown = false;

async function shutdown(signal) {
  if (shuttingDown) return;
  shuttingDown = true;

  console.log(`Received ${signal}; shutting down.`);
  server.close(async () => {
    try {
      await telemetrySdk?.shutdown();
    } catch (error) {
      console.error("Failed to flush Langfuse traces during shutdown.", error);
    } finally {
      process.exit(0);
    }
  });
}

process.on("SIGINT", () => void shutdown("SIGINT"));
process.on("SIGTERM", () => void shutdown("SIGTERM"));
