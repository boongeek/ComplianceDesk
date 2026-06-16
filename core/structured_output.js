import { z } from "zod";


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

export const Analysis = z.object({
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

