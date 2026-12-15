# tool-sma-extreme-heat-policy

Sports Medicine Australia extreme heat policy risk tool. `backend/` is a FastAPI service that runs pythermalcomfort's sports heat stress model over Open-Meteo forecasts; `frontend/` is a React 19 + Vite + Mantine SPA. Each half has its own `AGENTS.md` with its toolchain, quality gate and domain contracts: read it before changing files there.

- A task changes one half; the gate in that half's `AGENTS.md` passes before handoff.
- Dependency versions stay as pinned. Upgrades, cross-half changes and kids/adults segmentation happen only on explicit request.
- Env vars are documented in that half's README with placeholder values. Real secrets stay out of git.

## Merge Policy
- Into `development`: CI (`frontend-ci`, `backend-ci`) passes and an AI review
  (CodeRabbit and/or a Claude review of the diff) has its findings addressed or
  dismissed with reasoning in the PR thread. Changes to `frontend/`, `.github/` and
  the agent instruction files (`AGENTS.md`, `CLAUDE.md`) also need Federico
  Tartarini's approval, as `.github/CODEOWNERS` enforces. Yehui Huang may merge
  everything else after his own review.
- Into `main`: the other maintainer approves the release PR, never its author.
- If an automated review flags something ambiguous (e.g. a "review carefully"/slop
  warning), respond to it in the PR thread before merging — do not leave it
  unaddressed.
