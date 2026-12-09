---
title: "Build the Evaluation Harness First: A Practical Playbook for Reliable LLM Systems"
slug: "evaluation-harnesses-before-prompt-tuning"
date: "2026-10-12"
category: "Tutorials"
tags: ["evals", "ai-engineering", "testing", "production-ai", "tutorials"]
summary: "Why prompt tweaking without automated evals is like practicing without a metronome, plus a lightweight blueprint for measuring accuracy, latency, and regressions from day one."
featured: false
readTime: "9 min read"
author: "Brian Tervo"
---

Every musician learns early that **your ears lie when you practice without a metronome or a recording device**. A passage feels completely locked in while you are playing it, right up until you listen back and hear the tempo rushing by six BPM on the bridge.

In AI engineering, **"vibe-checking" prompts in a playground is practicing without a metronome.** You tweak a system instruction to fix one awkward response, feel great about the improvement, and unknowingly introduce silent regressions on twelve other edge cases you forgot to re-test.

The cure is refreshingly unglamorous: **build a compact, automated evaluation harness before you optimize prompts, models, or retrieval pipelines.**

## Start Small: The 30-Case Golden Dataset

Teams often stall on evaluations because they assume they need 5,000 annotated examples and an enterprise MLOps suite. In practice, a disciplined **25–40 case golden dataset** catches the vast majority of real failures.

Build your dataset across four explicit buckets:

1. **Happy-path core cases (40%):** Representative everyday inputs the system must handle cleanly every time.
2. **Boundary & ambiguity cases (25%):** Missing fields, conflicting instructions, messy formatting, or multi-intent requests.
3. **Failure-mode regressions (25%):** Every real bug discovered during development gets promoted permanently into the test suite.
4. **Adversarial & refusal checks (10%):** Out-of-scope asks, prompt injection attempts, or inputs where the right behavior is to say *"I don't have enough evidence."*

## Layer Deterministic Checks Ahead of LLM-as-a-Judge

Not every requirement needs another language model to grade it. Fast, deterministic assertions should do the first round of filtering:

| Check Tier | What It Measures | Cost & Speed | Examples |
| :--- | :--- | :--- | :--- |
| **Tier 1: Structural / Code** | Schema validity, citations, constraints | Instant, $0 | Valid JSON, required keys present, IDs exist in retrieved sources, word count bounds |
| **Tier 2: Semantic Reference** | Exact or fuzzy factual alignment | Fast, minimal | Classification F1, SQL result-set equivalence, tool-call argument match |
| **Tier 3: Rubric-Based Judge** | Nuanced quality, tone, faithfulness | Moderate | Pairwise or 1–5 rubric grading grounded strictly in cited context |

## A Minimal Eval Runner Pattern

You can get real engineering leverage with fewer than 60 lines of clean code, storing test cases in JSONL and logging pass rates, latency (`p50`/`p95`), and token cost per run:

```typescript
interface EvalCase {
  id: string;
  input: string;
  expectedTool?: string;
  requiredFacts: string[];
  forbiddenClaims?: string[];
}

interface EvalResult {
  id: string;
  passed: boolean;
  latencyMs: number;
  failures: string[];
}

function gradeDeterministic(tc: EvalCase, output: string, toolUsed?: string): string[] {
  const failures: string[] = [];
  if (tc.expectedTool && toolUsed !== tc.expectedTool) {
    failures.push(`Expected tool "${tc.expectedTool}", got "${toolUsed ?? "none"}"`);
  }
  const normalized = output.toLowerCase();
  for (const fact of tc.requiredFacts) {
    if (!normalized.includes(fact.toLowerCase())) {
      failures.push(`Missing required fact: "${fact}"`);
    }
  }
  for (const forbidden of tc.forbiddenClaims ?? []) {
    if (normalized.includes(forbidden.toLowerCase())) {
      failures.push(`Contains forbidden claim: "${forbidden}"`);
    }
  }
  return failures;
}
```

## Track Three Numbers Every Time You Change a Prompt

When you compare Prompt A against Prompt B, or swap a frontier model for a faster, lower-cost tier, record a compact scorecard side by side:

- **Task Pass Rate (%):** Fraction of golden cases passing *all* deterministic and rubric criteria.
- **Faithfulness / Groundedness:** Rate of unsupported claims when working over retrieved documents.
- **Latency & Unit Cost (`p95` ms, $/1k runs):** Because an architecture that gains 1% accuracy at 4× latency often fails in live user workflows.

> **Practical Rule of Thumb:** Treat prompt templates, retrieval parameters, and model versions like production code. Commit your golden dataset alongside the repository, diff your eval scorecards on every change, and never ship a prompt rewrite that only "felt better" on two examples.

Just like recording yourself in the practice room, an evaluation harness can feel humbling on day one, and it is the fastest path to real mastery.
