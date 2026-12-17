# Onomaris.ai MVP — Webflow Cloud test build

A port of the Streamlit MVP (`Awol313/MVP-V1`, live at onomvp.streamlit.app) to Webflow Cloud, kept separate so nothing deployed today changes. Same six-stage workflow, prompts, models, output schemas and safeguards; different runtime.

| Streamlit MVP | This test build |
| --- | --- |
| Python + OpenAI Agents SDK | TypeScript (Astro on Webflow Cloud) calling the OpenAI Responses API directly |
| Each stage blocks the page while it runs | Each stage runs in the background on OpenAI; the page polls and can be closed and reopened |
| SQLite file (not durable on Streamlit Cloud) | Webflow Cloud SQLite with daily backups (`DB` binding, `migrations/`) |
| Private Streamlit app | Password gate (`APP_PASSWORD`); locked if the secret is missing |
| ReportLab PDF | Branded report page; print or "Save as PDF" from the browser |
| Pydantic schemas | Zod schemas (`src/lib/schemas.ts`), field for field |

Pages, as tabs: **Workspace** (app.py), **API Visibility** (pages/3_API_Visibility.py), **Asset Library** (pages/7_Execution_Asset_Library.py), **Report**.

## Environment variables (set in Webflow Cloud → app → environment, as secrets)

| Name | Needed for |
| --- | --- |
| `APP_PASSWORD` | Signing in. Required. |
| `OPENAI_API_KEY` | All six stages and the OpenAI column of the benchmark |
| `ANTHROPIC_API_KEY` | Claude column of the benchmark |
| `GEMINI_API_KEY` (or `GOOGLE_API_KEY`) | Gemini column |
| `PERPLEXITY_API_KEY` | Perplexity column |
| `LLAMA_API_KEY` / `GROQ_API_KEY` / `TOGETHER_API_KEY` | Meta Llama column (no web search) |

Optional, same meaning as in the MVP: `ONOMARIS_PROMPT_FINDER_MODEL`, `ONOMARIS_OPENAI_VISIBILITY_MODEL`, `ONOMARIS_CLAUDE_VISIBILITY_MODEL`, `ONOMARIS_GEMINI_VISIBILITY_MODEL`, `ONOMARIS_PERPLEXITY_VISIBILITY_MODEL`, `ONOMARIS_LLAMA_BASE_URL`, `ONOMARIS_LLAMA_MODEL`, `ONOMARIS_LOGO_URL`. `OPENAI_BASE_URL` exists only for testing against a stand-in server; leave it unset.

## Code map

- `src/lib/stages.ts` — stage definitions (model, web search, prompt, schema), inputs, start/poll and validation. `src/lib/metrics.ts` is the visibility-metric recalculation from `normalize_visibility_metrics`.
- `src/lib/providers.ts` — the five benchmark collectors from `provider_evidence.py`. The browser runs them one call per request, six at a time.
- `src/lib/prompts/` — the MVP's prompt files, unchanged.
- `src/pages/api/` — JSON endpoints; `src/scripts/app.ts` — the interface.

## Tests

`npm test` runs unit tests for the metric recalculation and the output schemas (`tests/`).

## Run locally

```sh
npm install
npm run build
cd dist/server && cp -r ../../migrations . && npx wrangler d1 migrations apply DB --local -c wrangler.json
printf 'APP_PASSWORD=...\nOPENAI_API_KEY=...\n' > .dev.vars
npx wrangler dev -c wrangler.json
```
