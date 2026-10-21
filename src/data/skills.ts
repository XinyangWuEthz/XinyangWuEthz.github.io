export type SkillGroup = {
  title: string;
  body: string;
};

export const skills: SkillGroup[] = [
  {
    title: "AI Infrastructure",
    body: "LLM services, RAG-style grounding, question routing, retrieval policy, source coverage, evaluation harnesses, golden sets, human-review workflows, model validation gates."
  },
  {
    title: "LLM Training & Evaluation",
    body: "PyTorch DDP, Slurm, LoRA / PEFT, SFT, DPO, GRPO, vLLM sampling, checkpoint recovery, exact-logprob evaluation, GPU-hour and energy accounting."
  },
  {
    title: "Backend Systems",
    body: "FastAPI, REST APIs, async and NDJSON streaming, session management, indexing, query optimization, SQL, data ingestion."
  },
  {
    title: "Cloud Native / DevOps",
    body: "Docker, GitHub Actions, GitLab CI, Kubernetes, Helm, HPA, ConfigMaps, Secrets, service health checks."
  },
  {
    title: "Observability",
    body: "OpenTelemetry, OTEL Collector, Datadog, RED dashboards, p95/p99 latency, structured logs, runbooks."
  }
];

export const languages = ["Python", "Go", "TypeScript", "SQL", "Java", "C", "Bash", "MATLAB"];
