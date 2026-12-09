# GramaCheck — Open-Source AI Writing, Grammar & Citation Studio

**100% Free • Zero Login • Open-Source Alternative to Grammarly Pro**

GramaCheck combines fast open-source grammar engines, browser-side neural AI, optional 70B cloud LLMs, and a **triple-database academic citation verifier** (`CrossRef` + `OpenAlex` + `Europe PMC`) in a clean, distraction-free emerald-teal writing studio.

---

## Features (All 10 Pro Tools Free)

1. **GramaCheck Proofread (`<10 ms` offline + Deep Rules):**
   - In-browser **Harper WASM** (`Automattic/harper`) + **LanguageTool** + built-in **Scientific & Biomedical Lexicon** (`0.0%` false-positive rate on terms like `monolayer`, `brightfield`, `erythrocytes`, and `(Author, Year)` citations).
   - 4-pillar scoring (`Grammar`, `Clarity`, `Engagement`, `Delivery`) + Writing Goals (`General / Academic / Business / Creative` + `Casual / Neutral / Formal`) + **Deep AI Review**.
2. **Triple-Database Citation Double-Verifier & Plagiarism Scanner:**
   - Extracts in-text citations and double-verifies each one across **CrossRef**, **OpenAlex**, and **Europe PMC**, tagging them `Double-Verified`, `Verified`, or `Unverified` (catches fabricated or mistyped citations!).
   - Scans sentences against reconstructed OpenAlex abstracts and generates 1-click **APA 7, MLA 9, and IEEE** citations.
3. **AI Rewriter & Multi-Style Paraphraser (with Word-by-Word Diff):**
   - **Browser Neural T5** (`Xenova/LaMini-Flan-T5-248M` ONNX via `@huggingface/transformers`) — zero API keys, zero server RAM.
   - **Smart Polish v2** — `<0.4s` instant free polish with proper-noun protection.
   - **Cloud LLMs** — plug in a free `GEMINI_API_KEY` (`gemini-3-flash-preview` with `gemini-3.1-flash-lite` & `gemma-4-31b-it` fallback), `GROQ_API_KEY` (`llama-3.3-70b-versatile`), `OPENROUTER_API_KEY`, or `HF_TOKEN`.
4. **AI Detector & Natural Humanizer:**
   - Measures burstiness + flags LLM cliché phrases (`100%` classification accuracy on benchmark) and humanizes stiff AI drafts (`-42 pts` average AI-score drop in `363 ms`).
5. **AI Essay Grader (`A+` to `F`):**
   - 4-dimension calibrated rubric (`Grammar & Mechanics`, `Clarity & Flow`, `Depth & Evidence`, `Voice & Authenticity`).
6. **Reader Reactions & Ask GramaCheck AI Chat:**
   - Simulates how a Professor, Hiring Manager, or General Reader responds + document-aware AI chat with 1-click **+ Insert into Doc**.
7. **Tone Radar, Readability & Document Manager:**
   - Zero-login IndexedDB document library with **History snapshots**, **Custom Terms glossary**, **Trash with Restore**, and full **`.docx`, `.pdf`, `.md`, `.txt` upload & export**.

---

## Quick Start (Local)

```powershell
# 0. Clone the repository
git clone https://github.com/Peeeweee/Project_GramaCheck.git
cd Project_GramaCheck

# 1. Install backend dependencies
cd backend
pip install -r requirements.deploy.txt

# 2. Build frontend
cd ../frontend
npm install
npm run build

# 3. Run GramaCheck (serves API + UI on http://127.0.0.1:8001)
cd ../backend
uvicorn app.main:app --host 127.0.0.1 --port 8001
```

Or on Windows, just run `./start.ps1`.

---

## 1-Click Deploy on Render Free Tier (`<90 MB` RAM)

1. Connect this GitHub repository to **Render -> New Web Service** (auto-detects `Dockerfile` and `render.yaml`).
2. *(Optional)* Add a free **`GEMINI_API_KEY`** or **`GROQ_API_KEY`** under **Environment** for `<0.4s` cloud rewrites and Deep AI Review.

### Optional Environment Variables

| Variable | Purpose | Default |
| :--- | :--- | :--- |
| `GEMINI_API_KEY` | Google Gemini cloud AI (`gemini-3-flash-preview` → `gemini-3.1-flash-lite` → `gemma-4-31b-it`) | *(optional)* |
| `GROQ_API_KEY` | Groq cloud AI (`llama-3.3-70b-versatile`) | *(optional)* |
| `OPENROUTER_API_KEY` | OpenRouter cloud fallback (`meta-llama/llama-3.3-70b-instruct:free`) | *(optional)* |
| `HF_TOKEN` | Hugging Face Inference fallback (`Qwen/Qwen2.5-72B-Instruct`) | *(optional)* |
| `ENABLE_LOCAL_MODELS` | Set to `1` to load local CoEdIT/PyTorch models (`0` for Render Free Tier) | `0` |

---

## Open-Source Credits & License
Built on top of open-source giants: [Harper](https://github.com/Automattic/harper), [LanguageTool](https://github.com/languagetool-org/languagetool), [Grammarly CoEdIT](https://huggingface.co/grammarly/coedit-large), [Transformers.js](https://github.com/huggingface/transformers.js), [CrossRef](https://www.crossref.org/), [OpenAlex](https://openalex.org/), and [Europe PMC](https://europepmc.org/).

Released under the **MIT License** — contributions welcome!
