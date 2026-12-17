// Bindings and variables for this app. Secrets are set in the Webflow Cloud
// environment settings, never in this repository.
interface Env {
  DB: D1Database;
  APP_PASSWORD?: string;
  OPENAI_API_KEY?: string;
  OPENAI_BASE_URL?: string;
  ANTHROPIC_API_KEY?: string;
  GEMINI_API_KEY?: string;
  GOOGLE_API_KEY?: string;
  PERPLEXITY_API_KEY?: string;
  LLAMA_API_KEY?: string;
  GROQ_API_KEY?: string;
  TOGETHER_API_KEY?: string;
  ONOMARIS_PROMPT_FINDER_MODEL?: string;
  ONOMARIS_OPENAI_VISIBILITY_MODEL?: string;
  ONOMARIS_CLAUDE_VISIBILITY_MODEL?: string;
  ONOMARIS_GEMINI_VISIBILITY_MODEL?: string;
  ONOMARIS_PERPLEXITY_VISIBILITY_MODEL?: string;
  ONOMARIS_LLAMA_BASE_URL?: string;
  ONOMARIS_LLAMA_MODEL?: string;
  ONOMARIS_LOGO_URL?: string;
}
