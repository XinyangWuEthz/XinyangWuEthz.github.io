export type FocusArea = {
  title: string;
  body: string;
};

export type FocusThread = {
  name: string;
  question: string;
  areas: FocusArea[];
};

// Two threads that share one core: model quality and system efficiency.
export const threads: FocusThread[] = [
  {
    name: "Reliable AI systems",
    question: "How do I know an AI system gets the task right, and keeps getting it right after the next change?",
    areas: [
      {
        title: "Evaluation & reliability",
        body: "Golden sets with regression gates in CI, ablations, blind expert panels with inter-rater agreement, matched operating points, checks that the eval itself is not fooling me."
      },
      {
        title: "Agentic systems",
        body: "Read-only tools, tool and query budgets, answers bound to recorded evidence, incident replay against a baseline."
      },
      {
        title: "Retrieval & RAG",
        body: "Source-authority routing, evidence pools, citation-ready chunking, source coverage checks."
      },
      {
        title: "Agent security",
        body: "Scoped tools behind an audited gateway, device-level authorization, limits on what an agent may read and return, prompt-injection tests that count actual leaks."
      }
    ]
  },
  {
    name: "Efficient ML systems",
    question: "How do I get the same model quality out of fewer GPU hours, and prove the served model is the trained one?",
    areas: [
      {
        title: "LLM inference & serving",
        body: "vLLM engine sizing from measured GPU memory, tensor parallelism, prefix caching experiments, throughput and cost per setup."
      },
      {
        title: "Efficient post-training",
        body: "SFT, DPO, GRPO and self-distillation with LoRA, colocated vLLM rollouts, PyTorch DDP on Slurm with checkpoint recovery."
      },
      {
        title: "Quality and efficiency together",
        body: "Exact-logprob evaluation, numerical correctness after merges and precision changes, decision agreement between serving paths, GPU-hour and energy accounting."
      }
    ]
  }
];

export const foundations =
  "Python and FastAPI services, async streaming, CI/CD, Docker and Kubernetes, OpenTelemetry and Datadog. The base I build the AI systems on.";

export const languages = ["Python", "TypeScript", "SQL", "Go", "C", "Bash"];
