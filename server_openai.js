import "dotenv/config";
import express from "express";
import OpenAI from "openai";
import {systemPrompt} from "./core/system_prompt.js";
import {Analysis} from "./core/structured_output.js";
import { zodTextFormat } from "openai/helpers/zod";


const app = express();
const port = process.env.PORT || 3000;
const openaiApiKey = process.env.OPENAI_API_KEY;
const openaiModel = process.env.OPENAI_MODEL || "gpt-4.1";
const vectorStoreId = process.env.OPENAI_VECTOR_STORE_ID;


app.use(express.static("public"));
app.use(express.json());

app.get("/api/health", (_request, response) => {
  response.json({
    ok: true,
    configured: Boolean(openaiApiKey && vectorStoreId),
    model: openaiModel,
  });
});

app.post("/api/analyze", async (request, response) => {
  try {
    if (!openaiApiKey) {
      return response.status(503).json({
        error: "Add OPENAI_API_KEY to a .env file before running a review.",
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

  
    const reasoningEffort = openaiModel === "o3" ? { effort: "high" } : {};
    const openai = new OpenAI({ apiKey: openaiApiKey });
    const result = await openai.responses.parse({
      model: openaiModel,
      reasoning: reasoningEffort,
      input: [
        { role: "system", content: systemPrompt },
        {
          role: "user",
          content: `Review this marketing copy:\n\n${copy}`,
        },
      ],
      tools: [
        {
          type: "file_search",
          vector_store_ids: [vectorStoreId],
          max_num_results: 1,
        },
      ],
      text: {
        format: zodTextFormat(Analysis, "compliance_analysis"),
      },
    });

    if (!result.output_parsed) {
      throw new Error("The model did not return a structured analysis.");
    }

    return response.json(result.output_parsed);
  } catch (error) {
   // console.error(error);
    const message =
      error?.status === 401
        ? "The OpenAI API key was rejected."
        : error?.message || "The review could not be completed.";
    return response.status(error?.status || 500).json({ error: message });
  }
});

app.use((error, _request, response, _next) => {
  return response.status(400).json({ error: error.message || "Invalid request." });
});

app.listen(port, () => {
  console.log(`Compliance Desk is running at http://localhost:${port}`);
});
