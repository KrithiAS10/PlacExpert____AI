# PlacExpert AI: Custom ML/NLP Training Plan for Mock Interview & Roadmap Engine
## Moving from Gemini API Dependency to an In-House, Adaptive Machine Learning Architecture

> **Document Version:** 1.0  
> **Status:** Architecture Proposal & Implementation Plan (No Code Implemented)  
> **Target:** Replace / Complement Gemini API with trained, locally deployable ML & Fine-Tuned NLP models, seamlessly integrated with the existing XGBoost Readiness Prediction Engine.

---

## Table of Contents
1. [Core Vision: Mock Interview as a Direct Continuation of Readiness Prediction](#1-core-vision-mock-interview-as-a-direct-continuation-of-readiness-prediction)
2. [Current Architecture vs. Target In-House Architecture](#2-current-architecture-vs-target-in-house-architecture)
3. [The Modular Model Architecture (What to Train & Why)](#3-the-modular-model-architecture-what-to-train--why)
   - [Model A: Semantic Answer Grader & Rubric Scorer (Encoder / Cross-Encoder)](#model-a-semantic-answer-grader--rubric-scorer-cross-encoder--deberta)
   - [Model B: Resume-Grounded Question Generator (Fine-Tuned Small SLM via LoRA)](#model-b-resume-grounded-question-generator-fine-tuned-slm-via-lora)
   - [Model C: Adaptive State Controller (Markov / Policy Model)](#model-c-adaptive-interview-state-controller-policy-decision-engine)
4. [How Mock Interview Continues from Readiness Prediction (End-to-End Pipeline)](#4-how-mock-interview-continues-from-readiness-prediction-end-to-end-pipeline)
5. [Training Dataset Strategy & Data Engineering](#5-training-dataset-strategy--data-engineering)
6. [Training & Evaluation Pipeline (Step-by-Step)](#6-training--evaluation-pipeline-step-by-step)
   - [Phase 1: Dataset Generation & Annotation](#phase-1-dataset-generation--synthetic-augmentation)
   - [Phase 2: Training the Answer Grading Model](#phase-2-training-the-answer-grading-model-cross-encoder)
   - [Phase 3: Fine-Tuning the Generative Question Model (LoRA)](#phase-3-fine-tuning-the-generative-question-model-lora)
   - [Phase 4: Linking XGBoost Readiness State to Interview Difficulty](#phase-4-linking-xgboost-readiness-state-to-interview-difficulty)
   - [Phase 5: Local Serving & Deployment (Ollama / ONNX / vLLM)](#phase-5-local-serving--deployment-ollama--onnx--vllm)
7. [Hardware, Resource Requirements & Cloud Alternatives](#7-hardware-resource-requirements--cloud-alternatives)
8. [Summary & Next Steps](#8-summary--next-steps)

---

## 1. Core Vision: Mock Interview as a Direct Continuation of Readiness Prediction

Currently, the user workflow has a disconnect:
1. **Profiling Stage:** Student answers profiling questions $\rightarrow$ **XGBoost Classifier** predicts Readiness Level (`Beginner`, `Intermediate`, `Advanced`), while **Bayesian Inference** calculates domain likelihoods (`Full Stack`, `AI/ML`, `Cloud`, etc.), and extracts weak areas (`DSA`, `DBMS`, `OS`, `CN`).
2. **Mock Interview Stage (Current Gap):** The student enters the mock interview, pastes a resume or picks a sample, and the interview calls the external **Gemini API**. It often starts from scratch, ignoring the diagnostic signals already gathered by the readiness engine!

### The New Integrated Vision:
The Mock Interview must act as the **live practical validation** of the student's predicted readiness score:

```
┌─────────────────────────────────────────────────────────────────────────────┐
│                       STUDENT DIAGNOSTIC PROFILING                          │
└─────────────────────────────────────────────────────────────────────────────┘
                                       │
                                       ▼
                  [XGBoost Classifier + Bayesian Inference]
                                       │
        ┌──────────────────────────────┼──────────────────────────────┐
        │                              │                              │
        ▼                              ▼                              ▼
Readiness Tier:               Target Domain:               Identified Weak Areas:
• Beginner (0.0 - 4.0)        • Full Stack Web             • Operating Systems
• Intermediate (4.1 - 7.4)    • Probability: 85%           • DBMS Normalization
• Advanced (7.5 - 10.0)                                    • Trees / Dynamic Prog
        │                              │                              │
        └──────────────────────────────┼──────────────────────────────┘
                                       │
                                       ▼
┌─────────────────────────────────────────────────────────────────────────────┐
│                 ADAPTIVE MOCK INTERVIEW INITIALIZATION                      │
│                                                                             │
│  1. Starting Difficulty = Student's Predicted Readiness Tier                │
│  2. Initial Question Mix = 60% Core Domain + 40% Identified Weak Areas      │
│  3. Adaptive Difficulty Bandwidth = Centered around baseline score          │
│  4. Post-Interview Outcome = Recalibrates & updates the Readiness Score!    │
└─────────────────────────────────────────────────────────────────────────────┘
```

---

## 2. Current Architecture vs. Target In-House Architecture

| Dimension | Current System (Gemini API) | Target System (In-House Trained Models) |
| :--- | :--- | :--- |
| **Question Generation** | External Gemini API call with prompt templates | Local fine-tuned SLM (e.g. Qwen2.5-Coder-3B/7B or Llama-3.2-3B) with resume grounding |
| **Answer Evaluation** | External Gemini API call with temperature=0.2 | Dedicated DeBERTa-v3 / Cross-Encoder scoring model (0-10 regression + classification) |
| **Continuity** | Loose connection to readiness assessment | Direct programmatic pipeline inheriting XGBoost readiness tier & weak areas |
| **Cost & Quotas** | Subject to API rate limits, tokens, and billing | Free to run, predictable, works 100% offline |
| **Latency** | 2.5s – 5.0s per question / answer | < 50ms for evaluation, < 1.2s for question generation |
| **Determinism** | LLM responses can fluctuate over time | Versioned weights, reproducible grading rubrics, standardized test sets |

---

## 3. The Modular Model Architecture (What to Train & Why)

Instead of trying to train one massive monolithic model from scratch (which requires millions of dollars and billions of parameters), industry standards use a **two-tier modular architecture**:

```
                                  [Candidate Profile]
                        (Resume Text + XGBoost Readiness State)
                                          │
                                          ▼
     ┌─────────────────────────────────────────────────────────────────────────┐
     │  MODEL B: Resume & Domain Question Generator (Generative SLM)           │
     │  Architecture: Fine-Tuned Qwen2.5-Coder-3B or Llama-3.2-3B via QLoRA    │
     │  Role: Generates domain-accurate, contextual interview questions.       │
     └────────────────────────────────────┬────────────────────────────────────┘
                                          │ Question
                                          ▼
                                 [Candidate Answers]
                                          │
                                          ▼
     ┌─────────────────────────────────────────────────────────────────────────┐
     │  MODEL A: Semantic Answer Grader & Rubric Scorer (Discriminative Model) │
     │  Architecture: DeBERTa-v3-base Cross-Encoder / BGE-Large Embedding Model │
     │  Role: Grades Technical Correctness, Key Concepts, and Score (0 - 10). │
     └────────────────────────────────────┬────────────────────────────────────┘
                                          │ Score + Gaps
                                          ▼
     ┌─────────────────────────────────────────────────────────────────────────┐
     │  MODEL C: Adaptive State Controller (Markov Policy Engine)              │
     │  Architecture: Decision Tree / Rule-Based Policy Network                │
     │  Role: Decides next move (Deepen topic, drop level, challenge edge-case)│
     └─────────────────────────────────────────────────────────────────────────┘
```

---

### Model A: Semantic Answer Grader & Rubric Scorer (Cross-Encoder / DeBERTa)
* **Architecture:** `microsoft/deberta-v3-base` or `BAAI/bge-reranker-large` (Cross-Encoder architecture).
* **Why this model?**
  - Cross-encoders take both the `(Question + Ideal Answer + Key Concepts)` and the `Candidate Answer` simultaneously into self-attention.
  - Can be trained on regression ($R^2 > 0.92$) to predict a precise score from `0.0` to `10.0`.
  - Can perform multi-label classification to verify whether required concepts (e.g. *"contiguous memory"*, *"pointers"*, *"O(1) access"*) were addressed.
  - Runs in **~30-50 milliseconds** on CPU/GPU — 100x faster than an LLM prompt.

### Model B: Resume-Grounded Question Generator (Fine-Tuned SLM via LoRA)
* **Architecture:** `Qwen/Qwen2.5-Coder-3B-Instruct` or `meta-llama/Llama-3.2-3B-Instruct`.
* **Why this model?**
  - Specialized in coding, software engineering, and technical system design.
  - Small parameter size (3 Billion parameters) allows running on consumer hardware (8GB RAM or 4GB VRAM) or quantized with GGUF / Ollama.
  - Fine-tuned via **QLoRA (4-bit quantization)** on a specialized dataset of paired `(Resume Snippet, Target Role, Readiness Level, Previous Q&A) -> Next Interview Question`.

### Model C: Adaptive Interview State Controller (Policy / Decision Engine)
* **Architecture:** Bayesian Update / Markov Decision Process / Decision Tree.
* **Why this model?**
  - Keeps track of candidate state throughout the interview.
  - Adjusts live readiness scores in real-time.
  - Feeds the final session performance back into the database to update the student's overall profile readiness.

---

## 4. How Mock Interview Continues from Readiness Prediction (End-to-End Pipeline)

### Step 1: Ingestion of Profiling Diagnostic State
When the student launches the mock interview, the system queries Prisma for their diagnostic profiling records:
```python
student_context = {
    "readiness_tier": user.readinessLevel,        # e.g., "Intermediate"
    "baseline_score": user.readinessScore,        # e.g., 6.5 / 10
    "target_domain": user.domainInterest,         # e.g., "Full Stack Web"
    "primary_language": user.preferredLang,       # e.g., "TypeScript"
    "weak_areas": user.identifiedWeakAreas,       # e.g., ["OS", "DBMS Normalization"]
    "target_company": user.targetCompany,         # e.g., "Product-based"
}
```

### Step 2: Dynamic Question Strategy Matrix
The interview dynamically schedules questions based on this state:

| Question Number | Focus Area | Source Grounding | Difficulty Derivation |
| :---: | :--- | :--- | :--- |
| **Q1 (Warm-up)** | Resume Project Deep Dive | Primary project listed in resume | Equal to `readiness_tier` |
| **Q2 (Core Tech)** | Primary Language / Framework | Candidate tech stack (e.g., React/Node) | `readiness_tier` |
| **Q3 (Diagnostic Probe)** | **Identified Weak Area #1** | Selected from Profiling (e.g., OS Deadlocks) | Calibrated 1 level below to test remediation |
| **Q4 (Diagnostic Probe)** | **Identified Weak Area #2** | Selected from Profiling (e.g., SQL Joins/Acid) | Calibrated 1 level below to test remediation |
| **Q5 (Stress / Scale)** | Architectural Trade-off or DSA | Resume + Target Company profile | Stepped up if Q1-Q4 scores $\ge 7.0$ |

### Step 3: Closed-Loop Readiness Score Recalibration
At the end of the interview:
$$\text{Updated Readiness Score} = \alpha \cdot (\text{Profiling Score}) + (1 - \alpha) \cdot (\text{Mock Interview Score})$$
*(Where $\alpha = 0.4$, giving higher weight to live performance).*

---

## 5. Training Dataset Strategy & Data Engineering

To train these models without paying for proprietary data, you can build a high-quality dataset combining open-source technical corpora and structured synthetic generation:

### Dataset 1: Interview Technical QA & Grading Dataset (For Model A)
* **Size:** 15,000 – 25,000 samples.
* **Schema:**
  ```json
  {
    "domain": "DBMS",
    "topic": "Normalization",
    "difficulty": "Intermediate",
    "question": "Explain the difference between 2NF and 3NF.",
    "ideal_answer": "2NF removes partial dependency on composite keys...",
    "key_concepts": ["partial dependency", "transitive dependency", "candidate key"],
    "candidate_answer": "2NF is about atomic values and 3NF removes tables that depend on other tables.",
    "human_or_teacher_score": 5.5,
    "rubric_breakdown": {
      "technical_correctness": 5.0,
      "relevance": 7.0,
      "completeness": 4.5,
      "clarity": 6.0
    },
    "identified_gaps": ["Confused 1NF atomic rule with 2NF", "Failed to define transitive dependency"]
  }
  ```
* **Sources:**
  - Technical interview QA archives (GeeksForGeeks, LeetCode discussion, StackOverflow tags).
  - High/medium/low quality response variants generated across 5 difficulty levels.

### Dataset 2: Resume-to-Question Conditioning Dataset (For Model B)
* **Size:** 5,000 – 10,000 instruction-tuning pairs.
* **Schema:**
  ```json
  {
    "instruction": "Generate an adaptive technical interview question.",
    "input": {
      "candidate_skills": ["Node.js", "PostgreSQL", "Docker", "Redis"],
      "project": "CloudCart - Microservices e-commerce with Redis caching",
      "student_readiness": "Intermediate",
      "target_topic": "Redis caching & transaction isolation",
      "question_number": 2,
      "previous_score": 8.0
    },
    "output": {
      "question": "In your CloudCart project, how did you handle cache invalidation in Redis when a PostgreSQL product transaction was rolled back?",
      "difficulty": "Intermediate",
      "expected_mechanisms": ["Two-phase commit", "Cache eviction on rollback", "Write-through caching"]
    }
  }
  ```

---

## 6. Training & Evaluation Pipeline (Step-by-Step)

```
[Phase 1: Dataset Build] ───► [Phase 2: Train Scorer] ───► [Phase 3: Fine-Tune SLM] ───► [Phase 4: Integration]
 (Augment QA pairs)         (DeBERTa Cross-Encoder)       (QLoRA on 3B Coder)          (Connect to Next.js)
```

### Phase 1: Dataset Generation & Synthetic Augmentation
1. Write a Python script (`ml/data_generator/build_interview_dataset.py`) to merge:
   - Existing CSV dataset (`src/lib/ai_interview_qa_dataset.csv`).
   - Technical questions database (`src/app/roadmap/questionsData.ts` - 600+ questions across 20 topics).
   - Augmented good, average, and bad answers generated offline.
2. Split dataset into 80% Train, 10% Validation, 10% Test.

### Phase 2: Training the Answer Grading Model (Cross-Encoder)
* **Base Model:** `microsoft/deberta-v3-base`
* **Training Objective:** Combined MSE Loss (for continuous score 0.0 – 10.0) + BCE Loss (for key concept detection).
* **Sample Training Script outline (`ml/train_grader.py`):**
  ```python
  from sentence_transformers import CrossEncoder
  from transformers import TrainingArguments, Trainer
  
  # Input text format:
  # "[CLS] Question: {q} [SEP] Ideal: {ideal} [SEP] Candidate Answer: {ans} [SEP]"
  # Output: float score (0.0 to 10.0)
  ```
* **Evaluation Metrics:** Mean Squared Error (MSE < 0.4), Pearson Correlation ($r > 0.90$), Accuracy on Zero-Scores (100%).

### Phase 3: Fine-Tuning the Generative Question Model (LoRA)
* **Base Model:** `Qwen/Qwen2.5-Coder-3B-Instruct`
* **Technique:** QLoRA (Quantized Low-Rank Adaptation) using `bitsandbytes` (4-bit normal float) and Hugging Face `peft`.
* **Prompt Format:** Alpaca or ChatML format:
  ```
  <|im_start|>system
  You are an expert technical interviewer grounded in candidate resumes and student readiness tiers.<|im_end|>
  <|im_start|>user
  Profile: {profile_json} | Readiness: Intermediate | Topic: {weak_area}<|im_end|>
  <|im_start|>assistant
  {generated_question_json}<|im_end|>
  ```
* **Hardware:** Can be fine-tuned on a single free Google Colab T4 (16GB VRAM) or RTX 3060/4060 in ~2-3 hours.

### Phase 4: Linking XGBoost Readiness State to Interview Difficulty
1. Pass the predicted readiness output from `ml/predict.py` directly into the mock interview API initialization.
2. Use the classification label:
   - `Beginner`: Activates Question Template Group 1 (Definitions, syntax, core mechanics, single components).
   - `Intermediate`: Activates Question Template Group 2 (Applied scenarios, trade-offs, debugging, database queries).
   - `Advanced`: Activates Question Template Group 3 (Distributed systems, failure modes, concurrency, internals).

### Phase 5: Local Serving & Deployment (Ollama / ONNX / vLLM)
Once trained:
1. **Model A (Grader):** Export to **ONNX runtime** for instant CPU inference in Node.js / Next.js without requiring a Python server!
2. **Model B (Question Generator):** Export to **GGUF format** (4-bit or 5-bit) and run locally using:
   - **Ollama:** `ollama run placexpert-interviewer` (accessible via simple HTTP endpoint `localhost:11434`).
   - Or **vLLM / llama.cpp server** for lightning-fast token streaming.
3. **Fallback Policy:** If local model inference is unavailable or hardware is constrained, the app gracefully falls back to the existing Gemini API provider.

---

## 7. Hardware, Resource Requirements & Cloud Alternatives

| Model | Training Hardware Needed | Inference Hardware Needed | Serving Approach |
| :--- | :--- | :--- | :--- |
| **Model A: DeBERTa Answer Grader** | 1x NVIDIA T4 (Free Google Colab) (~45 mins) | Standard CPU (Laptop / Server, 1-2 cores) | ONNX Runtime or PyTorch CPU (`< 40ms`) |
| **Model B: Qwen2.5-Coder-3B LoRA** | 1x NVIDIA T4 / A10G (~2 hours) | 4GB RAM / 3GB VRAM (CPU or GPU) | Ollama / GGUF 4-bit (`< 1.5s`) |
| **Model C: Policy State Controller** | CPU only (Instant) | CPU only (< 1ms) | In-process TypeScript / Python |

---

## 8. Summary & Next Steps

### Key Takeaways of This Plan:
1. **Direct Continuity:** The mock interview ceases to be an isolated feature; it directly tests the student's predicted **Readiness Tier** and targets the exact **Weak Areas** surfaced during profiling.
2. **True Independence from Gemini:** By training a dedicated **Cross-Encoder Grader** (Model A) and a **Fine-Tuned 3B Question Model** (Model B), your application becomes self-contained, offline-capable, and zero-cost to run.
3. **High Performance & Reproducibility:** Dedicated small models outperform general-purpose LLMs in grading consistency, speed, and determinism.

### Proposed File Structure When Ready to Implement:
```
PlacExpert_AI/
├── ml/
│   ├── datasets/
│   │   ├── student_dataset.csv             (Existing XGBoost data)
│   │   └── interview_qa_finetune.jsonl     (New QA & grading training set)
│   ├── models/
│   │   ├── readiness_model.pkl             (Existing trained XGBoost)
│   │   ├── answer_grader_deberta.onnx      (Trained Model A)
│   │   └── placexpert_coder_q4.gguf        (Trained Model B)
│   ├── train_readiness.py                  (Existing XGBoost training)
│   ├── train_answer_grader.py              (New training script for Model A)
│   ├── finetune_question_slm.py            (New LoRA fine-tuning script for Model B)
│   └── get_confusion_matrix.py             (Existing evaluation tool)
└── docs/
    └── MOCK_INTERVIEW_ML_TRAINING_PLAN.md   (This comprehensive plan)
```

---
*Plan created for PlacExpert-AI architecture transition. Ready for phased review.*

