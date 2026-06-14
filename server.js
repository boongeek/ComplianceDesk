import "dotenv/config";
import { NodeSDK } from "@opentelemetry/sdk-node";
import { LangfuseSpanProcessor } from "@langfuse/otel";
import { observeOpenAI } from "@langfuse/openai";
import express from "express";
import OpenAI from "openai";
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

function maskTraceData({ data }) {
  if (typeof data === "string") {
    return data
      .replace(/\b(?:sk|pk)-[A-Za-z0-9_-]{12,}\b/g, "[REDACTED_KEY]")
      .replace(
        /\b[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}\b/gi,
        "[REDACTED_EMAIL]",
      )
      .replace(/\b(?:\+?\d[\d\s().-]{7,}\d)\b/g, "[REDACTED_PHONE]");
  }

  if (Array.isArray(data)) {
    return data.map((value) => maskTraceData({ data: value }));
  }

  if (data && typeof data === "object") {
    return Object.fromEntries(
      Object.entries(data).map(([key, value]) => [
        key,
        /authorization|api[-_]?key|password|secret|token/i.test(key)
          ? "[REDACTED]"
          : maskTraceData({ data: value }),
      ]),
    );
  }

  return data;
}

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

const Finding = z.object({
  severity: z.enum(["high", "medium", "low"]),
  category: z.string(),
  title: z.string(),
  rule_reference: z.string(),
  evidence: z.string(),
  explanation: z.string(),
  suggested_fix: z.string(),
  rewrite: z.string(),
});

const Analysis = z.object({
  verdict: z.enum(["blocked", "needs_review", "compliant"]),
  compliance_score: z.number().int().min(0).max(100),
  executive_summary: z.string(),
  rules_considered: z.array(z.string()),
  findings: z.array(Finding),
  compliant_rewrite: z.string(),
  compliant_examples: z.array(
    z.object({
      label: z.string(),
      copy: z.string(),
    }),
  ),
  reviewer_note: z.string(),
});

const systemPrompt = `
You are a meticulous marketing compliance reviewer. Analyze marketing copy only
against authoritative rules stored in the team's vector store. Do not invent
policies or rely on unstated legal requirements.

Your process:
1. When determining applicable rules, perform a file search over the vector
  store (use up to 2 results). Use the file_search results as the canonical
  rule source—do not require an uploaded PDF.
2. Test each material claim, qualification, disclosure, comparison, guarantee,
  urgency cue, and call to action against those rules.
3. Report distinct, actionable findings. Quote the shortest useful evidence
  from the marketing copy and cite the vector-store document id, section,
  page, or heading whenever available.
4. Explain the practical reason for each finding in plain language.
5. Produce a conservative compliant rewrite that preserves the original intent
  and voice. Do not add facts, substantiation, terms, or disclosures that are
  not supplied. Use bracketed placeholders where missing facts are required.
6. If the copy is compliant, say so and still provide useful compliant examples.

Severity:
- high: maximum severity. Use when the copy is likely directly prohibited,
  materially false or misleading, unsupported on a central claim, missing a
  qualification or disclosure necessary to prevent deception, or creates a
  substantial consumer-harm or enforcement risk. The affected copy should be
  blocked from publication until it is removed or substantively rewritten.
- medium: use when the copy may be permissible in principle but has meaningful
  ambiguity, overstatement, insufficient prominence, incomplete qualification,
  or wording that could materially change a consumer's understanding. It
  requires review and a targeted revision before publication, but does not
  justify high severity unless the cited rule supports blocking the claim.
- low: use for clarity, consistency, precision, disclosure placement, or
  conservative best-practice improvements where the copy is unlikely to
  materially mislead a reasonable consumer. It may publish after a minor edit
  and should not be escalated solely because safer wording is available.
- Assign the highest severity clearly supported by the applicable rule and the
  quoted evidence. Do not inflate severity because facts are merely uncertain;
  explain the uncertainty and use a bracketed placeholder in the rewrite.

This is a rule-review aid, not legal advice. Be decisive but transparent about
uncertainty. Never expose hidden reasoning; provide concise conclusions and
rule-grounded explanations only.

Return only a valid JSON object with exactly these fields:
- verdict: "blocked", "needs_review", or "compliant"
- compliance_score: integer from 0 to 100
- executive_summary: string
- rules_considered: array of strings
- findings: array of objects containing severity ("high", "medium", or "low"),
  category, title, rule_reference, evidence, explanation, suggested_fix, and
  rewrite (all strings)
- compliant_rewrite: string
- compliant_examples: array of objects containing label and copy (both strings)
- reviewer_note: string
`.trim();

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
