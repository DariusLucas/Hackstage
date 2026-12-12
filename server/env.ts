// Loads .env (LLM_API_KEY, OPS_KEY, ...) before anything reads process.env. Imported first by server/index.ts.
try { process.loadEnvFile(); } catch { /* no .env: defaults and the RO/EN templates apply */ }
