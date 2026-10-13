# Claude adapter

Read [AGENTS.md](AGENTS.md) as the canonical global authority and context router. Resolve an approved task, explicitly load only its applicable skill/SOT route, then expand complete contracts and source as dependencies require. Links alone do not load instructions.

No separate Claude policy or permission: preserve owner boundaries, hard protections, original dirty work, read-only restrictions and honest verification. Follow [task lifecycle and execution](tasks/README.md) and report whether [current-state](docs/report/current-state.md) was updated. Do not load all repository Markdown or skills by default.
