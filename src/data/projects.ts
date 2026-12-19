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
    title: "How a lab assistant chooses the right evidence",
    status: "Internal deployment",
    subtitle:
      "When a scientist asks how to change an instrument setting, a relevant paper can still be the wrong source.",
    bullets: [
      "I built the Python service that routes questions and separates instructions from scientific context.",
      "I split a 33-case evaluation into 19 deterministic CI checks and 14 diagnostic cases to investigate separately.",
      "In a 13-query offline comparison, the retrieval policy reduced the number of queries returning sources for the wrong technology from 7 to 0, at the cost of lower recall.",
      "I ran blind reviews with domain experts. They agreed more on whether answers were supported by the evidence than on whether they were useful."
    ],
    tags: ["LLM Evaluation", "RAG", "CI Gates", "Human Evaluation", "FastAPI"],
    links: [
      { label: "Architecture", url: "/architecture/documentation-evaluation-assistants/" },
      { label: "Case study", url: "/notes/llm-gateway-observability/" }
    ]
  },
  {
    title: "What can a read-only agent safely do?",
    subtitle:
      "A scientist asking about a saved result should get an explanation of that result, not a new analysis.",
    bullets: [
      "I scoped the assistant to one saved analysis and a fixed tool budget. It reads saved findings and cannot cite rejected fits as evidence.",
      "For debugging, I built a separate agent that checks logs, code and runbooks through an audited gateway. I compare it with a retrieval-only baseline by replaying incidents.",
      "In a local security test, an assistant with no outbound tools still exposed a test secret in 25 of 30 runs. The browser loaded an image from the response."
    ],
    tags: ["Agents", "Tool Use", "Agent Security", "Evaluation"],
    links: [
      { label: "Prompt-injection write-up", url: "/notes/read-only-assistant-still-leaks/" },
      { label: "An agent is a loop", url: "/notes/an-agent-is-a-loop/" }
    ]
  },
  {
    title: "Qwen post-training and inference on GH200",
    status: "NVIDIA GTC 2027 poster, submitted",
    subtitle:
      "In a study with two collaborators, I designed experiments and evaluation criteria for Qwen3.5-9B on CSCS Alps.",
    bullets: [
      "At the same overall hire rate, changing identity cues led to inconsistent decisions in 24.9% of sets before fine-tuning and 2.2% after SFT on 300 held-out CVs.",
      "Across three seeds per method, we found no detectable additional consistency gain from DPO, GRPO or self-distillation over SFT.",
      "On one GH200, vLLM generated responses to 3,105 prompts in 64.7 s versus 470 s for Hugging Face at batch size 32. These timings exclude model loading."
    ],
    tags: ["Qwen3.5-9B", "LoRA", "SFT / DPO / GRPO", "vLLM", "PyTorch DDP", "Slurm", "GH200", "LLM Evaluation"],
    links: [
      { label: "Results", url: "https://xinyangwuethz.github.io/hiring-audit-results/" },
      { label: "GitHub", url: "https://github.com/Stereotypes-in-LLMs/hiring_bias_mitigation_at" },
      { label: "Dataset", url: "https://huggingface.co/datasets/Stereotypes-in-LLMs/hiring-bias-mitigation-v3" }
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
