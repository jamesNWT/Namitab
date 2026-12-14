# Namitab

Maintained by Claude and the Programmer — kept up to date as the repo changes. For the human-maintained project history and rationale, see `PROGRAMMER.md`. For the original scaffolding plan for the monorepo restructure, see `development-notes/copy-claude-plan.md`.

## Agents' role

- The programmer must understand the code completely.
- LLMs can implement, but only when specifically asked to.
- The first and most important use for agents in this repo is to accelerate the programmer's own ability to understand and implement the code, and help the programmer discover the way forward when stuck.

## Conventions

- Never throw across a module boundary — return `Result<T>` instead. Applies to config validation, store-like methods, and command handlers alike.
  - Exception: `StorageAdapter` methods reject on I/O failure, mirroring the browser storage APIs they wrap. The consuming store must catch and convert to `Result`, so nothing above the store sees a rejection.
- Interfaces are defined at the point of consumption, not the point of implementation (e.g. `ConfigStoreLike` lives in `commands/types.ts`, not next to a `ConfigStore` class) — avoids a forward dependency on code that doesn't exist yet, and keeps tests able to fake the minimum shape actually used.
- Tests are co-located (`foo.ts` + `foo.test.ts`), run via each workspace's own vitest config.

## Storage key layout

Config is stored as separate entries rather than one blob, to fit `browser.storage.sync`'s per-item size and write-rate limits and so concurrent edits on two devices don't overwrite each other wholesale. Conversion and diffing live in `packages/core/src/config/serialize.ts`.

| Key             | Value                                |
| --------------- | ------------------------------------ |
| `meta`          | `{ version, defaultSearchEngineId }` |
| `searchEngines` | `SearchEngine[]`                     |
| `theme`         | `Theme`                              |
| `background`    | `Background`                         |
| `shortcut:<id>` | `Shortcut`                           |

- `LocalStorageAdapter` prefixes every key with `namitab:`; that prefix is never visible above the adapter.
- Storage doesn't guarantee key order, so shortcuts are sorted by `order`, then `id`, when the config is reassembled.
