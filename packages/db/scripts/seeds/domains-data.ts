export interface DomainSeed {
  slug: string;
  name: string;
  shortDescription: string;
  description: string;
  icon: string;
  accentColor: string;
  displayOrder: number;
  subdomains: Array<{
    slug: string;
    name: string;
    description: string;
    topics: string[];
  }>;
}

export const ALL_DOMAINS: DomainSeed[] = [
  {
    slug: "ai-fundamentals",
    name: "AI Fundamentals",
    shortDescription: "Search algorithms, heuristics, logic, adversarial game trees, and constraint satisfaction.",
    description: "Master classical artificial intelligence foundations: intelligent agents, informed and uninformed search (BFS, DFS, UCS, A*), heuristics, propositional and predicate logic, minimax with alpha-beta pruning, constraint satisfaction problems, and automated planning.",
    icon: "compass",
    accentColor: "lime",
    displayOrder: 1,
    subdomains: [
      {
        slug: "search-and-heuristics",
        name: "Search & Heuristics",
        description: "State-space traversal and admissible heuristic search.",
        topics: ["Intelligent Agents", "Agent Environments", "Breadth-First Search", "Depth-First Search", "Uniform Cost Search", "A* Search", "Heuristics"],
      },
      {
        slug: "logic-and-csp",
        name: "Logic, Games & CSPs",
        description: "Formal reasoning, adversarial search, and constraint solving.",
        topics: ["Knowledge Representation", "Propositional and Predicate Logic", "Rule-Based Systems", "Expert Systems", "Minimax", "Alpha-Beta Pruning", "Constraint Satisfaction Problems", "Planning and Decision-Making"],
      },
    ],
  },
  {
    slug: "mathematics-for-ai",
    name: "Mathematics for AI",
    shortDescription: "Linear algebra, probability, Bayes' theorem, multivariate calculus, and numerical optimization.",
    description: "Build numerical mastery over vectors, matrices, eigenvalues and eigenvectors, probability distributions, conditional probability, Bayesian inference, partial derivatives, gradients, chain rule, gradient descent, and numerical optimization methods.",
    icon: "sigma",
    accentColor: "cyan",
    displayOrder: 2,
    subdomains: [
      {
        slug: "linear-algebra-and-calculus",
        name: "Linear Algebra & Calculus",
        description: "Matrix decompositions, gradients, and numerical methods.",
        topics: ["Linear Algebra", "Vectors and Matrices", "Matrix Operations", "Eigenvalues and Eigenvectors", "Calculus", "Derivatives and Partial Derivatives", "Gradients", "Chain Rule", "Gradient Descent", "Optimization", "Numerical Methods"],
      },
      {
        slug: "probability-and-statistics",
        name: "Probability & Bayesian Inference",
        description: "Distributions, statistical reasoning, and Bayesian updating.",
        topics: ["Probability", "Statistics", "Distributions", "Conditional Probability", "Bayes' Theorem", "Bayesian Methods"],
      },
    ],
  },
  {
    slug: "data-science-and-engineering",
    name: "Data Science and Data Engineering",
    shortDescription: "Data cleaning, feature engineering, SQL analytics, ETL/ELT pipelines, and leakage prevention.",
    description: "Solve practical data challenges across Python data manipulation (NumPy/Pandas), missing value and outlier imputation, EDA, feature engineering and selection, SQL queries, ETL/ELT validation, synthetic data, and data leakage prevention.",
    icon: "database",
    accentColor: "amber",
    displayOrder: 3,
    subdomains: [
      {
        slug: "data-prep-and-features",
        name: "Data Cleaning & Feature Engineering",
        description: "Preprocessing, imputation, feature transformation, and leakage defense.",
        topics: ["Python for Data Science", "NumPy", "Pandas", "Data Cleaning", "Missing Values", "Outlier Handling", "Exploratory Data Analysis", "Data Preprocessing", "Feature Engineering", "Feature Selection", "Data Visualization", "Data Leakage Prevention"],
      },
      {
        slug: "sql-and-pipelines",
        name: "SQL & Data Pipelines",
        description: "Relational transformations, ETL/ELT quality checks, and validation.",
        topics: ["SQL", "Data Transformation", "ETL and ELT Pipelines", "Dataset Validation", "Data Quality", "Synthetic Data Generation"],
      },
    ],
  },
  {
    slug: "machine-learning",
    name: "Machine Learning",
    shortDescription: "Supervised & unsupervised modeling, cross-validation, ensembling, and generalization.",
    description: "Train, validate, and optimize classical ML models across classification, regression, clustering, tree ensembles, SVMs, k-NN, Naive Bayes, PCA, cross-validation, bias-variance tradeoffs, and interpretability.",
    icon: "sliders",
    accentColor: "lime",
    displayOrder: 4,
    subdomains: [
      {
        slug: "supervised-and-unsupervised",
        name: "Supervised & Unsupervised Algorithms",
        description: "Classification, regression, clustering, and dimensionality reduction.",
        topics: ["Supervised Learning", "Unsupervised Learning", "Semi-Supervised Learning", "Self-Supervised Learning", "Regression", "Classification", "Clustering", "Linear and Logistic Regression", "Decision Trees", "Random Forests", "Support Vector Machines", "K-Nearest Neighbors", "Naive Bayes", "Gradient Boosting", "XGBoost", "K-Means", "PCA"],
      },
      {
        slug: "validation-and-generalization",
        name: "Validation & Model Diagnostics",
        description: "Cross-validation, tuning, bias-variance, and interpretability.",
        topics: ["Model Validation", "Cross-Validation", "Hyperparameter Tuning", "Bias and Variance", "Overfitting and Underfitting", "Model Interpretability"],
      },
    ],
  },
  {
    slug: "deep-learning",
    name: "Deep Learning",
    shortDescription: "Neural architectures, backpropagation, CNNs, RNNs, attention, transformers, and optimization.",
    description: "Implement neural building blocks from scratch and in modern frameworks: perceptrons, activations, forward/backward passes, loss functions, optimizers, CNNs, RNNs/LSTMs/GRUs, transformers, autoencoders, VAEs, GANs, and diffusion.",
    icon: "layers",
    accentColor: "cyan",
    displayOrder: 5,
    subdomains: [
      {
        slug: "foundations-and-training",
        name: "Neural Foundations & Optimization",
        description: "Backpropagation, losses, optimizers, and model optimization.",
        topics: ["Artificial Neural Networks", "Perceptrons", "Activation Functions", "Forward Propagation", "Backpropagation", "Loss Functions", "Optimizers", "PyTorch", "TensorFlow", "JAX", "Model Optimization"],
      },
      {
        slug: "sequence-vision-generative",
        name: "Modern Deep Architectures",
        description: "CNNs, sequence models, attention, transformers, and generative nets.",
        topics: ["CNNs", "RNNs", "LSTMs", "GRUs", "Transformers", "Attention Mechanisms", "Autoencoders", "GANs", "VAEs", "Diffusion Models"],
      },
    ],
  },
  {
    slug: "natural-language-processing",
    name: "Natural Language Processing",
    shortDescription: "Tokenization, TF-IDF, embeddings, NER, classification, summarization, and NLP metrics.",
    description: "Build and evaluate NLP pipelines across preprocessing, tokenization, stemming/lemmatization, BoW, TF-IDF, Word2Vec/GloVe embeddings, named entity recognition, sentiment classification, similarity, translation, summarization, and transformer NLP.",
    icon: "text",
    accentColor: "amber",
    displayOrder: 6,
    subdomains: [
      {
        slug: "classical-and-statistical-nlp",
        name: "Text Processing & Classical Representations",
        description: "Tokenization, TF-IDF, embeddings, and similarity.",
        topics: ["Text Preprocessing", "Tokenization", "Stemming and Lemmatization", "Bag of Words", "TF-IDF", "Word Embeddings", "Word2Vec", "GloVe", "Text Similarity"],
      },
      {
        slug: "applied-nlp-tasks",
        name: "Extraction, Classification & Evaluation",
        description: "NER, sentiment, QA, summarization, BERT, and evaluation metrics.",
        topics: ["Named Entity Recognition", "Sentiment Analysis", "Text Classification", "Machine Translation", "Summarization", "Question Answering", "BERT", "Transformer-Based NLP", "NLP Evaluation Metrics"],
      },
    ],
  },
  {
    slug: "computer-vision",
    name: "Computer Vision",
    shortDescription: "Image classification, object detection, segmentation, tracking, OCR, and ViT evaluation.",
    description: "Engineer visual perception pipelines covering image filtering, classification, object detection, semantic segmentation, tracking, face detection, pose estimation, OCR, OpenCV, YOLO, Vision Transformers, and IoU/mAP evaluation.",
    icon: "eye",
    accentColor: "lime",
    displayOrder: 7,
    subdomains: [
      {
        slug: "vision-tasks",
        name: "Detection, Segmentation & Tracking",
        description: "Core vision tasks and spatial metrics.",
        topics: ["Image Processing", "Image Classification", "Object Detection", "Image Segmentation", "Object Tracking", "Face Detection", "Pose Estimation", "Optical Character Recognition"],
      },
      {
        slug: "vision-architectures",
        name: "Architectures & Evaluation",
        description: "OpenCV, YOLO, ViT, video understanding, and CV benchmarking.",
        topics: ["OpenCV", "YOLO", "Vision Transformers", "Video Understanding", "Image Enhancement", "Feature Extraction", "Computer Vision Evaluation"],
      },
    ],
  },
  {
    slug: "generative-ai-and-llm-engineering",
    name: "Generative AI and LLM Engineering",
    shortDescription: "Decoding strategies, sampling, context limits, quantization, inference optimization, and serving.",
    description: "Master LLM internals and application engineering: transformer decoding, temperature/top-k/top-p sampling, KV caching, context windows, quantization, distillation, open-source vs API models, and structured LLM engineering.",
    icon: "cpu",
    accentColor: "cyan",
    displayOrder: 8,
    subdomains: [
      {
        slug: "decoding-and-architecture",
        name: "LLM Architecture & Decoding",
        description: "Tokenization, attention, embeddings, and sampling controls.",
        topics: ["Large Language Models", "Transformer Architecture", "Tokenization", "Attention", "Embeddings", "Inference", "Decoding Strategies", "Temperature", "Top-k and Top-p Sampling", "Context Windows"],
      },
      {
        slug: "efficiency-and-engineering",
        name: "Quantization, Hosting & App Engineering",
        description: "Compression, serving throughput, and production LLM apps.",
        topics: ["Open-Source LLMs", "Commercial Model APIs", "Model Quantization", "Model Distillation", "Inference Optimization", "Model Hosting", "Multimodal LLMs", "LLM Application Engineering"],
      },
    ],
  },
  {
    slug: "prompt-engineering",
    name: "Prompt Engineering",
    shortDescription: "Instruction hierarchy, structured outputs, few-shot prompting, chaining, and robustness.",
    description: "The flagship prompt specialization: engineer reliable system and developer prompts, zero/few-shot templates, JSON extraction, tool calling schemas, prompt chaining, token optimization, and adversarial injection resilience.",
    icon: "terminal",
    accentColor: "lime",
    displayOrder: 9,
    subdomains: [
      {
        slug: "prompt-design-and-structure",
        name: "Instruction Design & Structured Output",
        description: "Instruction hierarchy, roles, few-shot examples, and JSON control.",
        topics: ["System Prompts", "Developer and User Instructions", "Instruction Hierarchy", "Zero-Shot Prompting", "One-Shot and Few-Shot Prompting", "Role Prompting", "Structured Output Prompting", "JSON Generation", "Chain-of-Thought Decomposition", "Prompt Decomposition", "Prompt Chaining", "Function and Tool Calling"],
      },
      {
        slug: "prompt-robustness-and-testing",
        name: "Optimization, Security & Benchmarking",
        description: "Token efficiency, validation, adversarial edge cases, and prompt evals.",
        topics: ["Prompt Optimization", "Prompt Robustness", "Adversarial Prompting", "Prompt Injection", "Multimodal Prompting", "Token Optimization", "Output Validation", "Prompt Testing and Benchmarking"],
      },
    ],
  },
  {
    slug: "context-engineering",
    name: "Context Engineering",
    shortDescription: "Token budgets, context selection, compression, prioritization, and memory management.",
    description: "Architect what enters a model's context window: dynamic selection, lossless/task-aware compression, prioritization, short/long-term conversation memory, caching, and retrieval-backed context construction.",
    icon: "box",
    accentColor: "amber",
    displayOrder: 10,
    subdomains: [
      {
        slug: "context-optimization",
        name: "Budgeting, Selection & Compression",
        description: "Fitting high-signal evidence inside fixed token windows.",
        topics: ["Context Window Management", "Context Construction", "Context Selection", "Context Compression", "Context Prioritization", "Long-Context Management", "Token Budgets", "Context Relevance", "Context Evaluation"],
      },
      {
        slug: "memory-and-injection",
        name: "Memory & Dynamic Injection",
        description: "State management, caching, and retrieval-fed context.",
        topics: ["Conversation State", "Short-Term Memory", "Long-Term Memory", "Retrieval-Based Context", "Dynamic Context Injection", "Context Caching"],
      },
    ],
  },
  {
    slug: "retrieval-augmented-generation",
    name: "Retrieval-Augmented Generation (RAG)",
    shortDescription: "Chunking, hybrid search, reranking, citation verification, and grounded generation.",
    description: "Design high-precision RAG systems: document parsing, chunking strategies, embeddings, semantic & keyword hybrid search, reranking, query rewriting, metadata filters, Graph/Agentic RAG, and deterministic retrieval + citation evaluation.",
    icon: "search",
    accentColor: "cyan",
    displayOrder: 11,
    subdomains: [
      {
        slug: "indexing-and-retrieval",
        name: "Ingestion, Chunking & Hybrid Retrieval",
        description: "Preparing corpora and combining dense/sparse retrieval with reranking.",
        topics: ["Document Ingestion", "Document Parsing", "Chunking", "Embedding Generation", "Vector Databases", "Semantic Search", "Keyword Search", "Hybrid Retrieval", "Reranking", "Query Rewriting", "Query Expansion", "Metadata Filtering"],
      },
      {
        slug: "advanced-and-grounded-rag",
        name: "Advanced RAG & Groundedness",
        description: "Agentic/Graph RAG, retrieval metrics, and verifiable citations.",
        topics: ["Advanced RAG", "Agentic RAG", "Graph RAG", "Retrieval Evaluation", "Citation Verification", "Grounded Answer Evaluation"],
      },
    ],
  },
  {
    slug: "fine-tuning-and-model-training",
    name: "Fine-Tuning and Model Training",
    shortDescription: "SFT, LoRA/QLoRA, DPO, RLHF, dataset curation, and held-out benchmark evaluation.",
    description: "Prepare high-quality instruction datasets, configure PEFT/LoRA/QLoRA adapters, design DPO/RLHF alignment data, manage checkpoints and training schedules, and benchmark adapted models cleanly.",
    icon: "wrench",
    accentColor: "amber",
    displayOrder: 12,
    subdomains: [
      {
        slug: "training-and-adaptation",
        name: "Pretraining, SFT, PEFT & Alignment",
        description: "Adaptation strategies from LoRA to DPO and RLHF.",
        topics: ["Pretraining", "Continued Pretraining", "Supervised Fine-Tuning", "Instruction Tuning", "LoRA", "QLoRA", "PEFT", "RLHF", "DPO", "Reinforcement Fine-Tuning"],
      },
      {
        slug: "data-and-pipelines",
        name: "Datasets, Checkpoints & Evaluation",
        description: "Curation, validation, synthetic data, and training optimization.",
        topics: ["Dataset Preparation", "Dataset Validation", "Synthetic Data Generation", "Training Pipelines", "Distributed Training", "Checkpoint Management", "Model Evaluation", "Training Optimization"],
      },
    ],
  },
  {
    slug: "agentic-ai-and-agent-engineering",
    name: "Agentic AI and Agent Engineering",
    shortDescription: "Tool calling, planning, multi-agent orchestration, MCP, permissions, and error recovery.",
    description: "Build reliable autonomous workflows in controlled tool simulators: planning, function/tool calling, state & memory, sequential/parallel/hierarchical multi-agent orchestration, MCP/A2A protocols, permissions, and recovery.",
    icon: "bot",
    accentColor: "cyan",
    displayOrder: 13,
    subdomains: [
      {
        slug: "tool-use-and-state",
        name: "Planning, Tool Use & State",
        description: "Single-agent execution, tool schemas, memory, and recovery.",
        topics: ["Agent Architectures", "Planning", "Tool Calling", "Function Calling", "Agent State", "Agent Memory", "Error Recovery", "Permissions", "Agent Safety", "Agent Observability"],
      },
      {
        slug: "multi-agent-and-protocols",
        name: "Orchestration, Multi-Agent & Protocols",
        description: "Workflow graphs, handoffs, human-in-the-loop, MCP, and specialized agents.",
        topics: ["Workflow Orchestration", "Sequential Agents", "Parallel Agents", "Hierarchical Agents", "Multi-Agent Systems", "Agent Handoffs", "Human-in-the-Loop Workflows", "Model Context Protocol (MCP)", "Agent-to-Agent Communication", "Browser and Computer-Use Agents", "Coding Agents", "Voice Agents"],
      },
    ],
  },
  {
    slug: "multimodal-ai",
    name: "Multimodal AI",
    shortDescription: "Visual QA, cross-modal retrieval, multimodal embeddings, and image/audio/video fusion.",
    description: "Solve cross-modal challenges uniting text, images, audio, and video: visual question answering, image-text alignment, multimodal embeddings, cross-modal retrieval, and multimodal benchmarking.",
    icon: "grid",
    accentColor: "lime",
    displayOrder: 14,
    subdomains: [
      {
        slug: "vision-language-understanding",
        name: "Vision-Language & Cross-Modal Alignment",
        description: "VQA, alignment scoring, and cross-modal search.",
        topics: ["Text-Image Understanding", "Image-Text Alignment", "Visual Question Answering", "Video Understanding", "Multimodal Embeddings", "Audio-Text Understanding", "Cross-Modal Retrieval", "Multimodal Transformers", "Multimodal Classification", "Multimodal Model Evaluation"],
      },
    ],
  },
  {
    slug: "speech-and-audio-ai",
    name: "Speech and Audio AI",
    shortDescription: "ASR, TTS, speaker diarization, VAD, audio classification, and WER/CER evaluation.",
    description: "Process and evaluate speech and audio signals: automatic speech recognition post-processing, text-to-speech, speaker identification and diarization, voice activity detection, real-time streaming, and WER/CER benchmarking.",
    icon: "mic",
    accentColor: "amber",
    displayOrder: 15,
    subdomains: [
      {
        slug: "speech-processing-and-eval",
        name: "Recognition, Diarization & VAD",
        description: "Signal segmentation, transcription refinement, and objective error rates.",
        topics: ["Automatic Speech Recognition", "Text-to-Speech", "Speaker Identification", "Speaker Diarization", "Audio Classification", "Transcription", "Voice Activity Detection", "Audio Embeddings", "Voice Agents", "Real-Time Audio Processing", "Speech Evaluation", "Audio Preprocessing"],
      },
    ],
  },
  {
    slug: "image-and-video-generation",
    name: "Image and Video Generation",
    shortDescription: "Diffusion workflows, compositional prompt adherence, editing, inpainting, and quality checks.",
    description: "Architect generative visual pipelines: latent diffusion conditioning, text-to-image/image-to-image, inpainting/outpainting, video generation, composition constraints, prompt adherence, and structural verification.",
    icon: "image",
    accentColor: "cyan",
    displayOrder: 16,
    subdomains: [
      {
        slug: "generative-media-workflows",
        name: "Diffusion, Editing & Adherence",
        description: "Controlled generation specifications, editing pipelines, and verification.",
        topics: ["Diffusion Models", "Stable Diffusion", "Latent Diffusion", "Text-to-Image Generation", "Image-to-Image Generation", "Inpainting", "Outpainting", "Video Generation", "Image Enhancement", "Image Editing", "Video Editing", "Generation Quality Evaluation", "Prompt Adherence", "Visual Consistency"],
      },
    ],
  },
  {
    slug: "ai-evaluation-safety-and-security",
    name: "AI Evaluation, Safety and Security",
    shortDescription: "Benchmarks, hallucination & injection detection, red teaming, guardrails, and fairness.",
    description: "Harden and audit AI systems: benchmark design, LLM-as-a-judge reliability, hallucination & claim verification, prompt injection & jailbreak detection, red teaming, guardrails, privacy, and bias/fairness metrics.",
    icon: "shield",
    accentColor: "lime",
    displayOrder: 17,
    subdomains: [
      {
        slug: "evaluation-and-factuality",
        name: "Evaluation & Factuality",
        description: "Benchmark calibration, RAG/agent evals, and hallucination checks.",
        topics: ["Model Evaluation", "Benchmark Design", "LLM-as-a-Judge", "Hallucination Detection", "Factuality", "Reliability", "RAG Evaluation", "Agent Evaluation", "Interpretability"],
      },
      {
        slug: "security-and-guardrails",
        name: "AI Security, Guardrails & Fairness",
        description: "Injection defense, adversarial red-teaming, PII/privacy, and bias metrics.",
        topics: ["Prompt Injection", "Jailbreak Detection", "Adversarial Testing", "Output Validation", "Red Teaming", "Guardrails", "Privacy", "Bias and Fairness", "Security Testing"],
      },
    ],
  },
  {
    slug: "mlops-and-llmops",
    name: "MLOps and LLMOps",
    shortDescription: "Model serving APIs, Docker/Kubernetes packaging, drift monitoring, CI/CD, and latency.",
    description: "Ship and operate models reliably in production: FastAPI inference services, hardened Dockerfiles, Kubernetes resource tuning, experiment tracking, model registries, CI/CD, data/concept drift detection, and latency SLAs.",
    icon: "server",
    accentColor: "amber",
    displayOrder: 18,
    subdomains: [
      {
        slug: "serving-and-packaging",
        name: "Serving, Containers & Deployment",
        description: "Production inference APIs, containers, and latency optimization.",
        topics: ["Model Deployment", "Model Serving", "Model APIs", "FastAPI", "Docker", "Kubernetes", "GPU Inference", "Inference Optimization", "Distributed Inference", "Production Reliability"],
      },
      {
        slug: "observability-and-drift",
        name: "Registries, CI/CD & Drift Monitoring",
        description: "Versioning, tracking, and statistical drift detection.",
        topics: ["Experiment Tracking", "Model Registries", "CI/CD", "Model Monitoring", "Data Drift", "Concept Drift", "Observability", "Model Versioning"],
      },
    ],
  },
  {
    slug: "reinforcement-learning-and-robotics",
    name: "Reinforcement Learning and Robotics AI",
    shortDescription: "Q-Learning, policy gradients, PPO, reward shaping, simulation, and robotic path planning.",
    description: "Train sequential decision agents in deterministic simulated environments: Q-learning, DQN, policy gradients, Actor-Critic, PPO, reward shaping, state/action design, collision-free path planning, and control systems.",
    icon: "compass",
    accentColor: "cyan",
    displayOrder: 19,
    subdomains: [
      {
        slug: "rl-algorithms",
        name: "RL Policies & Value Methods",
        description: "Tabular & deep RL, reward design, and multi-seed evaluation.",
        topics: ["Reinforcement Learning", "Q-Learning", "Deep Q-Networks", "Policy Gradients", "Actor-Critic", "PPO", "Reward Design", "State and Action Spaces", "Environment Simulation", "Autonomous Decision-Making"],
      },
      {
        slug: "robotics-and-control",
        name: "Robotic Planning & Control",
        description: "Path/motion planning, perception, control, and sim-to-real.",
        topics: ["Path Planning", "Motion Planning", "Robotic Perception", "Control Systems", "Embodied AI", "Sim-to-Real Concepts", "Robotics Simulation"],
      },
    ],
  },
  {
    slug: "applied-ai-and-advanced-research",
    name: "Applied AI and Advanced Research",
    shortDescription: "Recommenders, time-series forecasting, GNNs, anomaly detection, federated & efficient AI.",
    description: "Tackle specialized applied and research engineering problems: NDCG recommendation ranking, time-series forecasting, graph neural networks, anomaly detection, federated/continual learning, model compression, and paper reproduction.",
    icon: "sparkles",
    accentColor: "lime",
    displayOrder: 20,
    subdomains: [
      {
        slug: "applied-systems",
        name: "Recommendations, Forecasting & Anomaly Detection",
        description: "Production ranking, temporal modeling, graphs, and outlier detection.",
        topics: ["Recommendation Systems", "Time-Series Forecasting", "Graph Neural Networks", "Anomaly Detection", "AI for Science", "Applied AI System Design"],
      },
      {
        slug: "research-and-efficiency",
        name: "Efficiency, Federated Learning & Research",
        description: "Compression, continual/federated learning, and paper reproduction.",
        topics: ["Federated Learning", "Continual Learning", "Model Interpretability", "Efficient AI", "Model Compression", "Research Reproduction", "Foundation Models", "Emerging Architectures"],
      },
    ],
  },
];

export const ACHIEVEMENTS_SEED = [
  {
    code: "FIRST_SOLVE",
    title: "First Verified Solution",
    description: "Pass your first challenge with a score of 70/100 or higher.",
    icon: "check",
    xpReward: 50,
  },
  {
    code: "PERFECT_100",
    title: "Flawless Execution",
    description: "Score 100/100 on any ranked challenge.",
    icon: "star",
    xpReward: 100,
  },
  {
    code: "MULTI_DOMAIN_3",
    title: "Cross-Discipline Engineer",
    description: "Solve at least one challenge in 3 different AI engineering domains.",
    icon: "grid",
    xpReward: 150,
  },
  {
    code: "DETERMINISTIC_PRO",
    title: "Zero-Fluff Builder",
    description: "Solve 5 deterministically evaluated challenges.",
    icon: "cpu",
    xpReward: 150,
  },
  {
    code: "STREAK_3",
    title: "3-Day Momentum",
    description: "Submit verified solutions on 3 consecutive UTC days.",
    icon: "flame",
    xpReward: 75,
  },
  {
    code: "STREAK_7",
    title: "7-Day Consistency",
    description: "Maintain a 7-day active problem-solving streak.",
    icon: "flame",
    xpReward: 200,
  },
  {
    code: "TEN_SOLVED",
    title: "Deca-Solver",
    description: "Solve 10 challenges across the platform.",
    icon: "trophy",
    xpReward: 250,
  },
  {
    code: "CONTEST_CHALLENGER",
    title: "Arena Contender",
    description: "Register and compete in a timed competition.",
    icon: "award",
    xpReward: 100,
  },
];

export function slugifyTopic(topic: string): string {
  return topic
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "");
}
