@AGENTS.md

# Claude adapter

Read [AGENTS.md](AGENTS.md), resolve the active [task](tasks/README.md), and follow the
canonical reading order there, including applicable scoped AGENTS and task references.
Read [agent execution policy](docs/architecture/agent-execution-policy.md): auto-create a missing
spec from sufficient explicit intent; self-repair routine failures and record necessary support
without approval pauses. Classify before blocking; HARD_STOP only for defined human decisions.
Preserve hard protections/ownership. AGENTS owns global authority and links the execution SOT;
this adapter maintains no second architecture, lifecycle or reporting rulebook.

Use relevant repository skills in `.agents/skills/`; they reference the same SOTs and cannot
expand task authority. Report actual checks and distinguish simulated from live-provider evidence.

Before adding/moving source, read [code organization](docs/architecture/code-organization.md),
nearest scoped AGENTS and module README. Features own their code; dependencies point inward.
Use target placement for new code and gradual migration for existing code, not new folder patterns
without architectural reason. Follow AGENTS current-state/validation obligations after material work.
