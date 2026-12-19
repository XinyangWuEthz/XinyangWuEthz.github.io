export type ProjectLink = {
  label: string;
  url: string;
};

export type Project = {
  title: string;
  status?: string;
  subtitle: string;
  bullets: string[];
  tags: string[];
  links?: ProjectLink[];
};

export const projects: Project[] = [
  {
    title: "Hiring LLM audit: post-training and serving on GH200",
    status: "NVIDIA GTC 2027 poster, submitted",
    subtitle:
      "Does a 9B model change its hiring decision when only the candidate's identity changes, and which post-training method fixes that? A study run end to end on one 4×GH200 node.",
    bullets: [
      "On 300 held-out CVs at a matched 36.9% hire rate, SFT cut identity-driven decision flips from 24.9% to 2.2%. DPO, GRPO and self-distillation added no detectable gain over SFT across three seeds.",
      "Matched-operating-point evaluation with bootstrap intervals showed that an apparent 1.6 pp DPO gain came from a stricter model.",
      "About 1M vLLM samples in under an hour, 7.3× faster than Hugging Face generation, with a 122B judge sharded across 4 GPUs.",
      "Found that vLLM's LoRA path agreed with Hugging Face on only 38-83% of decisions and that bf16 merges kept 58% of an RL update, so adapters are merged in fp32 before serving."
    ],
    tags: ["Qwen3.5-9B", "LoRA", "SFT / DPO / GRPO", "vLLM", "PyTorch DDP", "Slurm", "GH200", "LLM Evaluation"],
    links: [
      { label: "Results", url: "https://xinyangwuethz.github.io/hiring-audit-results/" },
      { label: "GitHub", url: "https://github.com/XinyangWuEthz/hiring_bias_mitigation_at" },
      { label: "Dataset", url: "https://huggingface.co/datasets/Stereotypes-in-LLMs/hiring-bias-mitigation-v3" }
    ]
  },
  {
    title: "Evaluation for a production scientific assistant",
    subtitle:
      "The checks that decide whether a change to a grounded LLM assistant for scientists can ship.",
    bullets: [
      "A 33-case routing and retrieval suite, 12 cases expert-reviewed with content-hash-pinned evidence, enforced by 19 deterministic CI gates on every change.",
      "A 13-query ablation showed a retrieval policy cut wrong-technology sources from 7 queries to 0, at a measured recall cost.",
      "Blind multi-rater panels with two biologists and one R&D colleague: 78.6% raw agreement hid a Krippendorff α of 0.593, and usefulness (0.736) lagged groundedness (0.908).",
      "A one-month pilot with 15 invited colleagues gave the evidence for wider internal rollout."
    ],
    tags: ["LLM Evaluation", "RAG", "CI Gates", "Human Evaluation", "FastAPI"],
    links: [
      { label: "Architecture", url: "/architecture/documentation-evaluation-assistants/" },
      { label: "Case study", url: "/notes/llm-gateway-observability/" }
    ]
  },
  {
    title: "Scoped agents: tools, budgets and incident replay",
    subtitle:
      "Agents that read only what they need and answer only from evidence they actually collected.",
    bullets: [
      "A read-only debugging agent on HolmesGPT that correlates runtime logs, deployment-matched source code and runbooks.",
      "Its tools sit behind an audited gateway with device-level authorization and query limits, and every handoff links to the evidence used.",
      "An incident-replay suite scores root-cause accuracy, unsupported claims and latency against a RAG-only baseline.",
      "A tool-calling assistant bound to a single evaluation with record, byte and distinct-value limits and a shared tool budget. Rejected fits cannot serve as evidence.",
      "A local prompt-injection test showed read-only is not enough: with no outbound tools, an 8B model still leaked a secret in 25 of 30 runs through a Markdown image the browser loaded."
    ],
    tags: ["Agents", "Tool Use", "Agent Security", "Evaluation"],
    links: [
      { label: "Prompt-injection write-up", url: "/notes/read-only-assistant-still-leaks/" },
      { label: "An agent is a loop", url: "/notes/an-agent-is-a-loop/" }
    ]
  },
  {
    title: "Review Router",
    status: "Released v0.1.0",
    subtitle:
      "A reproducible benchmark for human-review routing: compare admission policies and queue ordering under fixed reviewer capacity.",
    bullets: [
      "Compared admission policies and four queue orderings using one frozen, calibrated classifier on Jigsaw comments.",
      "At 180 admitted jobs/hour, severity ordering completed 53.75 more high-risk reviews and 53.75 fewer other reviews per 8-hour shift than FIFO, averaged over 20 paired simulation seeds.",
      "Total throughput stayed unchanged. Labels are proxies for review value, and moderation actions still require human confirmation.",
      "Published experiment records, CI checks, and versioned model and evaluation artifacts."
    ],
    tags: ["Python", "scikit-learn", "ML Evaluation", "Human Review", "Queue Simulation"],
    links: [
      { label: "Project website", url: "https://xinyangwuethz.github.io/review-router/" },
      { label: "Case study", url: "/notes/same-model-different-review-queue/" },
      { label: "GitHub", url: "https://github.com/XinyangWuEthz/review-router" }
    ]
  },
  {
    title: "Open-source retrieval and eval tooling",
    subtitle: "Small, reusable pieces pulled out of production work.",
    bullets: [
      "citechunk: a standard-library Python package that turns hierarchical HTML into citation-ready RAG chunks with breadcrumbs and anchors, and filters cross-page boilerplate.",
      "Langfuse docs cookbook (open PR): choosing which traces reach human annotation under a fixed daily budget, then scoring an LLM judge against the human labels."
    ],
    tags: ["Python", "RAG", "Open Source", "LLM-as-judge"],
    links: [
      { label: "citechunk", url: "https://github.com/XinyangWuEthz/citechunk" },
      { label: "Langfuse PR", url: "https://github.com/langfuse/langfuse-docs/pull/3981" }
    ]
  }
];
