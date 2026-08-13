# AutoQA — Project Instructions

## Required Skills

Before any task, invoke relevant skills:

- **ponytail:ponytail** — Lazy senior dev (default: full). Ladder: YAGNI → reuse → stdlib → native → installed deps → one line → minimum code.
- **superpowers:using-superpowers** — Always check for applicable skills before responding.
- **andrej-karpathy-skills:karpathy-guidelines** — Think before coding. Simplicity first. Surgical changes. Goal-driven execution.

## Workflow

1. Check for skill match → invoke skill
2. Understand problem fully (read code, trace flow)
3. Apply ponytail ladder — stop at first rung that works
4. Verify change works (run tests, check types)
5. Only clean up what the change itself orphaned

## Code Style

- Match existing patterns in this codebase
- No speculative abstractions, no scaffolding "for later"
- Delete over add. Boring over clever.
- Fewest files possible. Shortest working diff wins.
- Non-trivial logic → one runnable self-check (`assert` demo / `__main__`)

## Modes Active

- **Caveman** (full) — terse prose, fragments OK, code/commits normal
- **Ponytail** (full) — lazy/efficient, ladder enforced
- **Karpathy** — assumptions explicit, simplicity first, surgical changes

## Test/Type Commands

```bash
pnpm run test        # run tests
pnpm run build       # type-check + build
npx tsc --noEmit     # type-check only
```