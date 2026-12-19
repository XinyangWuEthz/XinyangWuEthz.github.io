export type Experience = {
  company: string;
  role: string;
  location: string;
  dates: string;
  summary: string;
  signals: string[];
  highlights: string[];
};

export const experience: Experience[] = [
  {
    company: "Miltenyi Biotec",
    role: "Software Engineer",
    location: "Zurich, Switzerland",
    dates: "Full-time since Aug 2025 · Joined as an intern in Sept 2024",
    summary:
      "Production LLM assistants for scientists, the evaluation that gates their releases, and the Python services underneath.",
    signals: ["Grounded LLM service", "Evaluation gates", "Scoped agents", "Human evaluation", "Observability", "Python backend"],
    highlights: [
      "Built the core scientific RAG assistant (FastAPI, React) with source-authority routing and took it from a one-month pilot with 15 invited colleagues to wider internal use.",
      "Built its evaluation: 19 deterministic CI gates on routing and retrieval, a versioned expert-reviewed golden set, and blind multi-rater panels with domain experts.",
      "Built a read-only debugging agent on HolmesGPT with scoped tools behind an audited gateway, plus an incident-replay suite scored against a RAG-only baseline.",
      "Designed the streaming session layer: retry only before any output is sent, byte-bounded SSE, per-session locks, history committed only after a successful turn.",
      "Instrumented the shared LLM client with OpenTelemetry (time to first token, retries, usage, cost). RED dashboards cut prediction-regression triage from 2 min to 30 s.",
      "Converted 46 unhandled HTTP 500 paths into typed errors across 120 call sites. Built the FastAPI ingestion platform for biosensor time-series that serves 30 internal users."
    ]
  },
  {
    company: "LLM post-training research",
    role: "Independent research, with two co-authors",
    location: "CSCS Alps · GH200",
    dates: "Oct 2026 - Present",
    summary:
      "Post-training and serving a 9B model for counterfactually stable hiring decisions. NVIDIA GTC 2027 poster submitted.",
    signals: ["Post-training", "vLLM serving", "GPU efficiency", "Evaluation design", "Numerical correctness"],
    highlights: [
      "Led post-training of Qwen3.5-9B with SFT, DPO, GRPO and self-distillation. SFT cut identity-driven decision flips from 24.9% to 2.2% on 300 held-out CVs at a matched hire rate.",
      "Set the evaluation rules: matched hire rate, bootstrap confidence intervals, checkpoints named before training. They exposed an apparent 1.6 pp DPO gain as a stricter model.",
      "Sized vLLM engines from measured GPU memory: a 122B judge with tensor parallelism across 4 GPUs, the 9B model as four single-GPU engines, concurrency raised from 64 to 256 sequences.",
      "Measured prefix caching on vs. off at 1.12× throughput and traced a 15.9% cache-hit ceiling to block-aligned resume on a hybrid-attention model.",
      "Ran colocated vLLM engines inside GRPO training with fp32 weight merges before each sync and a decision-agreement check every 50 steps (99.6-100%).",
      "At fixed global batch size, scaling from one to four GH200s sped up the training loop by 3.71× over 40 steps, using about 8% more active GPU-hours."
    ]
  },
  {
    company: "Bosch",
    role: "Machine Learning Engineer Intern",
    location: "Stuttgart, Germany",
    dates: "Mar 2024 - Aug 2024",
    summary: "3D computer vision and data infrastructure on a multi-GPU Linux cluster.",
    signals: ["GPU memory", "Distributed data pipeline", "Reproducibility", "Patent"],
    highlights: [
      "Developed Gaussian Splatting video reconstruction in PyTorch and improved GPU-memory use by 30%.",
      "Built dataset versioning and pipeline tooling that cut training data preparation by 50%.",
      "First inventor, U.S. patent application 19/402,148 (EU and CN counterparts)."
    ]
  },
  {
    company: "ETH Zurich",
    role: "Research Assistant, Generative AI",
    location: "Computer Vision Lab, Zurich",
    dates: "Mar 2023 - Sept 2023",
    summary: "Controllable image generation with adapters on a frozen diffusion model.",
    signals: ["Fine-tuning", "Evaluation pipeline"],
    highlights: [
      "Trained a ControlNet branch on frozen Stable Diffusion 1.5 for prompt-controllable colorization on one 24 GB RTX 3090.",
      "Raised color-accuracy AUC from 57.90 to 61.87 over prior work with reproducible training and evaluation runs."
    ]
  }
];

export type Publication = {
  label: string;
  title: string;
  detail: string;
  citation: string;
  image: string;
  alt: string;
  url: string;
  linkText: string;
};

export const publications: Publication[] = [
  {
    label: "Paper · Second author",
    title: "4D MRI reconstruction",
    detail: "I wrote the software and evaluation code for SIMPLE-4D, which reconstructs breathing motion from standard 2D MRI slices.",
    citation: "Portable surrogate-free 4D MRI from standard fast multi-slice 2D MRI via implicit neural representations (arXiv:2607.17906). Under review at Medical Image Analysis.",
    image: "/research/simple-4d.webp",
    alt: "Coronal and sagittal sections reconstructed at the same respiratory phase by SIMPLE-4D.",
    url: "https://ttlmh.github.io/simple-4d/",
    linkText: "View the reconstructions"
  },
  {
    label: "Patent filing · First inventor",
    title: "Gaussian Flow",
    detail: "At Bosch, I used 3D Gaussians to estimate motion in video and fill in missing frames.",
    citation: "Gaussian Flow for Video Perception and Temporal Dataset Upsampling. U.S. application 19/402,148, with EU and CN counterparts.",
    image: "/research/gaussian-flow.webp",
    alt: "Figure 3 of Bosch’s patent application, showing vehicles and motion on a street.",
    url: "https://image-ppubs.uspto.gov/dirsearch-public/print/downloadPdf/20260154824#page=4",
    linkText: "View the patent drawings"
  },
  {
    label: "Paper · First author",
    title: "Cardiac CT segmentation",
    detail: "I used a level set method to trace the inner and outer boundaries of the left ventricle in CT scans.",
    citation: "Cardiac CT segmentation based on distance regularized level set, BDCPS 2021. Related cardiac MRI work, co-inventor on CN110363755A.",
    image: "/research/cardiac-ct.webp",
    alt: "Two cardiac CT slices with the inner wall outlined in red and the outer wall in green.",
    url: "https://arxiv.org/pdf/2107.11119",
    linkText: "Read the paper"
  }
];
