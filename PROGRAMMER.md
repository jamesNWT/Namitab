# Namitab PROGRAMMER.md

A journal of development in this repo, and long-term memory accessible to agents, but LLMs do not modify this file.

## What we're building and why

Namitab is new-tab/startpage project available for self-hosting or as a browser extension. It aims to provide users with a beautiful, distractionless, functional page to start browsing sessions with that contains only the shortcuts they desire. It is available for self-hosting for the fastest possible performance and total ownership of your data. It is available as a chrome extension for ease of use.

## Structure / Architecture

The namitab project is a monorepo managing a svelte webpage, a browser extension module, and a shared core of functionality. I should describe the architecture of the config schema and storage here once I fully understand it.

**Monorepo shape** (npm workspaces):

```
packages/core/     shared, framework-agnostic-where-possible logic
  storage/           StorageAdapter interface + web/extension implementations
  commands/           command registry + built-in commands
  config/              zod schema, defaults, migrations
apps/web/           SvelteKit, adapter-static — self-host target
apps/extension/      browser extension, Chrome/Firefox/Edge — evaluate WXT (wxt.dev) for cross-browser MV3 builds with Svelte support
```

### How to do development and stuff

**Commands**

npm workspaces (`packages/*`, `apps/*`) — run from the repo root, not inside a package.

- `npm install` — single hoisted install for all workspaces
- `npm run dev -w @namitab/web` — SvelteKit dev server
- `npm test` / `npm run lint` / `npm run check` — fan out to every workspace's own script (`--workspaces --if-present`). `check` is `tsc --noEmit` for `packages/core`, svelte-check for `apps/web`
- `npm run format` — `prettier --write .` across the whole repo
- Target one workspace directly: `npm run <script> -w @namitab/core` or `-w @namitab/web`

## What we have done so far and why:

### Legacy startpage

Years ago I built this startpage in vanilla js, using firebase for persistance. It was a bit rough around the edges but it basically worked perfectly for years of daily use by me. it is still visible on the legacy branch on git.

### Rewrite step 1: Re-architecting and restructuring the codebase.

I've always wanted to make this startpage easily available to my friends. To this end it had to be more configurable, customizable, robust, and easily available. To achieve this I wanted to make it available as a browser extension. For those more technically inclined I also wanted to make it work as a self-hosted page. Finally I wanted to use Svelte in a project and this seemed like a reasonable fit. Thus the decision to rewrite the project was taken. We also did not want to pay to host a backend for this project should we actually gain more users than a trial liscence of a hosting platform would allow. To this end we decided to use `browser.storage.sync` (via `webextension-polyfill` for cross-browser support) for the extension and the self-hosted app uses `localStorage`. This allows users to save and persist a limited amount of configuration data with no need for any account on their part or hosted backend on our part. The first step of the rewrite would be to structure a monorepo in a way to manage a svelte page, a browser extension, and the shared functionality between them. This resulted in a structure like:

**Monorepo shape** (npm workspaces):

```
packages/core/     shared, framework-agnostic-where-possible logic
  storage/           StorageAdapter interface + web/extension implementations
  commands/           command registry + built-in commands
  config/              zod schema, defaults, migrations
apps/web/           SvelteKit, adapter-static — self-host target
apps/extension/      browser extension, Chrome/Firefox/Edge — evaluate WXT (wxt.dev) for cross-browser MV3 builds with Svelte support
```

Of special note with the restructure is the use of 'npm workspaces', which is a way to harmonize working with three different packages (core, web, extension), in a monorepo. It should be fairly frictionless, but you may need to remember that we are working with npm workspaces instead of one npm package, at times.

Claude's full plan for this step (slice), and rationale for the new structure, is expounded in `./development-notes/copy-claude-plan.md`

**Rewrite step 1's implementation details:**

As part of the first step of the rewrite, we've gone ahead and implemented three modules, packed into namitab/core: `commands`, `config`, and `storage`

- **command:** The logic for parsing and executing commands from the start page. Has three interfaces in `types.ts`:

  _(1) ConfigStoreLike_ defines the shape of the ConfigStore, necessary for the commands to interact with shortcuts, search engines, and anything else they'll need to operate on, which are accessed by the ConfigStore, which itself will have an expanded implementation later.

  _(2) CommandContext_ defines the shape of the contextual data the command will need to access.

  _(3) Command_ defines the data shape associated with the command itself.

  `parse.ts` contains functions for parsing text into commands, and is fairly straightforward. `registry.ts` implements a command pattern that encapsulates the dispatchable action of a command, and a registry to encapsulate all of the commands as a whole.

- **config:** Uses `zod` as a core dependency to define and validate a schema with which we will store the users' configuration data. This will allow us to perform CRUD operations on configuration data with confidence in `browser.sync.storage` and `localStorage`.
  - `schema.ts` This defines the shape and types for shortcuts, search engines, and theming. In other words: it's the schema!
  - `defaults.ts`: contains an object defining the default values for a configuration schema. This is a good place to look to see what a concrete example of a schema would look like.
  - `colorSchemes.ts`: Defines defaults for a couple of color schemes, which are referenced in `defaults.ts`. Again, a good place to look to see a concrete example of a "deeper" part of the schema.
  - `migrate.ts`: has a function that calls zod's validation code to ensure some input is a valid config and prepares it for handoff. Also sets up a migration function; if the schema changes in the future, the code needs to know how to handle that change and not break, and this will be handled here.

- **storage:** Provides an interface (`StorageAdapter`) and at this point one of at least two concrete implementations (`LocalStorageAdapter`). LocalStorageAdapter handles actual read and write operations to `localStorage`. In the future, we'll also have something like `BrowserSyncStorageAdapter` that handles actual read and write to `browser.sync.storage`. These classes will be injected via the interface into a future ConfigStore class, which will take the hand-off from the adapter, perform some operations on it in order to validate it, and then have it stored in-memory as state.

We also implemented a Result<T> type at the top level of the nanitab/core module to enable controlled error handling.

### Aside: setting up a good cross-platform development environment control system

I stumbled into unexpected test case fails on windows that didn't happen on linux, which I'm pretty sure came from mismatched node envionments, so I spent a surprising amount of time thinking about and expirementing with methods to control the development environment across platforms. I settled on using package.json's devEngines object to enforce a version and, at least on linux, mise to manage my node install. I will probably use mise as well on windows, but the reason I chose to use package.json and devEngines is so that the method by which a developer gets the right development engines is not set in stone. For a project that is just a node-based front end, this is probably enough.

### Preparations for ConfigStore concrete implementation and first svelte components.

**serialize.ts**: Because we're going to use `browser.storage.sync` to store the config when the app is used as a browser extension, and that API has some limitations, we need to write some custom serialization functions. From the header of `serialize.ts`:

> browser.storage.sync has a per-item size limit and a write rate limit, so we can't store the entire
> Config blob all at once.
>
> Furthermore, when using browser.storage.sync, syncing the whole blob at once means that concurrent
> edits on two devices would only keep the last one.
>
> To handle this, we serialize the Config object into a Record with one key per section and one key
> per shortcut and store the key value pairs individually.

The file itself handles flattening the Config structure into a Record of K/V pairs with the shortcuts object pulled up out of an array into keys on the record (to satisfy the per-item size limit). It also does the other direction - transforming the flattened Config Record into the Config object, though it doesn't validate the constructed Config itself (that is left to whereever migrateConfig will be called against the constructed Config). Finally, it has a function that computes the difference between a "previous" and "next" configuration, and returns that difference in such a way that a granular update can be made to the persisted config.

We also use this logic/structure for localStorage (the self-hosted persistence solution), since it will work there too, even though that system doesn't have these constraints.

**mutations.ts**: functions specifically for adding and removing shortcuts from the config, as in the Config object stored in memory, not the CRUD operations to the persistent layer.

These are the framework-agnostic computations that are going to be used by ConfigStore, which will be the Svelte component that is responsible for actually changing the config for the svelte app.

**Aside: Understanding the vibe: The handleStorageEvent arrow function in localStorageAdapter:**

If NamiTab is open in two tabs at once, the open tab's set() and remove() functions will update the UI through emit() themselves, but the other tab won't be updated. We can leverage the browser's window event "storage" to update the non-open tab as well:

```ASCII
Tab A: set() ──► setItem ──► emit() ──► Tab A's store updates    (same tab: we emit manually)
                      │
                      └─ browser fires 'storage' in Tab B
                                     │
  Tab B: handleStorageEvent ──► parse ──► emit() ──► Tab B's store updates
```

which is why we add the handleStorageEvent registered with the browser (not this.listeners).

**Async command handlers**: Command handlers are changed from synchronous returning our Result type to asynchronous, so that rejected promises from the storage layer can be caught at ConfigStore in the web module and turned into an informative error message to the user.

To be clear, we use Result.ok = false within the stack to handle expected "unhappy path" scenarios, but any real unexpected failure from the StorageAdapter (eg: a failed write because the write quota was exceeded) gets caught at the app/web ConfigStore layer, so that the UI can be provided with a true failure message. Without async command handlers, the async modifications to browser storage are forced to return a ok: true Result in the synchronous handlers before the modification actually finishes, resulting in possible uncaught unexpected failures like write quota excesses.

We let Command handlers return `Result<void> | Promise<Result<void>>` to allow truly synchronous commands to have synchronous implementations (when we await synchr0nous commands the result just passes through).

### ConfigStore:

ConfigStore was a fairly intensive class to write because by design its where all of the things that could go wrong with with keeping storage in sync with program state get turned from rejected promises or thrown errors into a Result, so there's a fair amount of edgecase handling and testing in it.

One tricky part of this class was handling asynchronous reads and writes to storage, when keeping state consistent means that reads and writes must happen in the order they're called. The underlying APIs to browser storage are asynchronous, so we have to "serialize" those operations. To do this we created a Promise object called "queue" on the configstore to chain our operations on with .then(), in order to make them exectute sequentially in the order in which they were called.

### Early web components work:

Wrote a basic commandline and shortcutslist svelte component to prove the concept of svelte components interacting with and reacting to the configstore. In the future we may need to use context instead of props to manage the state in the configstore.

### Claude plan for next chunk of work

I vibeplanned the next chunk of work since after getting the first web components stood up the next step seemed ambiguous. I laid out my idea for next steps myself but had claude verify they made sense.

### MemoryAdapter

In order to test the UI without persistent writes to localStorage, I wrote a MemoryAdapter that can plug in to the configstore that uses an in-memory map to hold the "persistant" config that clears on reloads.

## Current goal:

Readable error messages from core
