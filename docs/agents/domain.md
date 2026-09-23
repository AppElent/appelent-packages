# Domain Docs

How the engineering skills should consume this repo's domain documentation when exploring the codebase.

## Before exploring, read these

- **`CONTEXT-MAP.md`** at the repo root. It points at the `CONTEXT.md` file for each relevant context.
- **`docs/adr/`** for system-wide decisions.
- Context-specific `docs/adr/` directories alongside each context's `CONTEXT.md`.

If any of these files don't exist, proceed silently. The `/domain-modeling` skill creates them lazily when terms or decisions are resolved.

## File structure

This is a multi-context repository:

```
/
├── CONTEXT-MAP.md
├── docs/adr/                  # system-wide decisions
└── packages/
    └── <context>/
        ├── CONTEXT.md
        └── docs/adr/          # context-specific decisions
```

## Use the glossary's vocabulary

When output names a domain concept, use the term as defined in the relevant `CONTEXT.md`. If the concept is not documented, note the gap for `/domain-modeling`.

## Flag ADR conflicts

If output contradicts an existing ADR, surface it explicitly rather than silently overriding it.
