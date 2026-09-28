@AGENTS.md

# Claude adapter

Read the canonical [root AGENTS](AGENTS.md), applicable scoped AGENTS and
[topic registry](docs/index.md). Do not maintain a parallel architecture rulebook here.

- Read [`docs/report/current-state.md`](docs/report/current-state.md) before substantial implementation to confirm current phase and active blockers.
- Follow canonical documentation referenced there; canonical SOTs override current-state snapshots.
- After material implementation, validate thoroughly and update [`docs/report/current-state.md`](docs/report/current-state.md) before producing the final implementation report.
- Never claim implementation or validation is complete unless actually verified against live systems; explicitly distinguish `IMPLEMENTED` from `BLOCKED` verification.
- Mention explicitly in the final report whether `current-state.md` was updated.
- Use repository skills in `.agents/skills/` when relevant; they reference the same SOTs.
- Report only checks actually executed and distinguish simulation from implemented services.
