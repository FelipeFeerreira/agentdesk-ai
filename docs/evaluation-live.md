# Live evaluation — real LLM provider

**Not run yet. There are no live-model numbers.** The 110/110 in the README is the
deterministic demo provider, not a real model.

Run it (the key stays in your shell; nothing is written to the repository except this file):

```bash
OPENAI_API_KEY=... OPENAI_BASE_URL=https://api.deepseek.com OPENAI_MODEL=deepseek-flash npm run eval:live
```

The script replaces this file with model, date, score by category, every failure, tokens and
the measured cost of the run. `npm run eval:live -- --limit 5` is a smoke run that writes nothing.
