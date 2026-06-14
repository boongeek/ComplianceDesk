# Compliance Desk

Compliance Desk is an internal tool I built to review marketing copy against company compliance rules. Compliance policies are stored in a vector database, enabling the application to retrieve only the most relevant context for each request and provide more accurate compliance assessments.


### What I built and what I cut

I built a small, focused workflow: paste marketing copy, search the rule
library, identify risks, and produce a safer rewrite. The result includes a
score, verdict, rule references, findings, and practical examples.

I made two implementations with different providers:

- OpenAI using the Responses API, `file_search`, and structured output.
- DeepSeek using its OpenAI-compatible API, thinking mode, and Langfuse tracing.

My main reason for keeping both providers was cost testing. The model is configurable, but I compared OpenAI GPT-4.1 Mini and DeepSeek V4 Flash on the same per-million-token basis.

| Model | Input | Cached input | Output |
| --- | ---: | ---: | ---: |
| DeepSeek V4 Flash | $0.14 | $0.0028 | $0.28 |
| OpenAI GPT-4.1 Mini | $0.40 | $0.10 | $1.60 |

GPT-4.1 Mini is about **2.9× more expensive** for normal input and **5.7× more expensive** for output.

For a workload of **100,000 input tokens** and **20,000 output tokens**, the approximate cost is:

- **DeepSeek V4 Flash:** `$0.0196`
- **OpenAI GPT-4.1 Mini:** `$0.072`

Prices were checked on June 14, 2026:

- [DeepSeek pricing](https://api-docs.deepseek.com/quick_start/pricing)
- [OpenAI GPT-4.1 Mini pricing](https://developers.openai.com/api/docs/models/gpt-4.1-mini)


I intentionally scoped out user accounts, review history, rule editing, and online deployment. Since the tool is designed for internal use within a single company, I kept the product small, simple, and local.

### Recommended modes

| Provider | Model | Recommended Use |
| --- | --- | --- |
| OpenAI | GPT-4.1 Mini | Fast and cost-effective general-purpose tasks |
| OpenAI | GPT-4.1 | Higher-quality reasoning and complex analysis |
| OpenAI | o3 | Advanced reasoning, planning, and multi-step decision making |
| DeepSeek | DeepSeek V4 Flash | Lowest-cost option for high-volume workloads |
| DeepSeek | DeepSeek V4 Pro | Strong reasoning capabilities at a lower cost than premium OpenAI models |

During development I tested multiple models to compare response quality, reasoning performance, latency, and token costs. Keeping the model configurable makes it easy to switch between providers without changing application logic and allows the reviewer to choose the best balance of quality, speed, and cost for their use case.

### Key prompt decisions

The prompt tells the model to use retrieved company rules as the source of
truth and not invent legal requirements. It checks specific risk areas such as
claims, disclosures, comparisons, guarantees, and urgency.

I also asked for short evidence, clear severity levels, and conservative
rewrites. When information is missing, the model must use a placeholder instead
of making up facts. Zod validation keeps the response format stable for the UI.

### Vector-store testing

I spent a significant amount of time optimizing retrieval. I tested different chunk sizes, chunk overlaps, and retrieval limits to balance context quality against token cost. After several iterations, the system used roughly 1.5–2× fewer retrieved tokens per request than the initial implementation while still consistently retrieving the rules needed for compliance review

### Advantages and disadvantages

**Advantages**: The document is uploaded once, requests are smaller, sensitive configuration remains on the local machine, and the company can choose between lower-cost and higher-cost models depending on its needs.

**Disadvantages**: Retrieval quality depends heavily on chunking strategy, model output still requires human review, and installing the application separately on each PC makes updates more difficult. Maintaining two server implementations also results in some duplicated code.

### What I Would Improve

For cost, I would route simple reviews to a cheaper model and use a more expensive model only for difficult or uncertain cases. To support this, I would add a model selector to the UI so users could easily switch between models and providers. I would also continue monitoring retrieval size, caching effectiveness, and output length.

For latency, I would reuse API clients, stream status updates in real time, and avoid high reasoning effort when it is not necessary.

For quality, I would create a test set of real approved and rejected marketing copy, verify citations against the retrieved passages, and collect reviewer feedback through Langfuse.


### One thing that surprised me

The most surprising part of the project was that model integration turned out to be easier than retrieval tuning. Small changes to chunk size and overlap had a noticeable impact on both token usage and answer quality. I also learned that "OpenAI-compatible" does not necessarily mean features such as file search behave the same way across providers.

## Local Installation

Because this is an internal tool, I packaged it as a local Windows application using Inno Setup. The `Output` folder contains:

- `ComplianceDeskOpenAISetup.exe`
- `ComplianceDeskSetup.exe` (DeepSeek version)

Installation is straightforward:

1. Install Node.js from the [official website](https://nodejs.org/).
2. Run the appropriate setup file.
3. After a successful installation, a Compliance Desk shortcut will be created on the desktop.
4. Launch Compliance Desk. The application will automatically open http://localhost:3000 in your default browser.

This is a locally packaged application rather than a fully standalone executable because Node.js is still required on each PC.

## Final Note

Compliance Desk is a decision-support tool and should not be considered legal advice. Final approval decisions should always be made by a qualified reviewer.
