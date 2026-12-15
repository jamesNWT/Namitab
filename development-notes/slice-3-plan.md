# Slice 3: Make the Page Usable

## The goal

At the end of this slice you should be able to set NamiTab as your browser's start page and use it every day. It will still look plain, but every command will work, and when something goes wrong the page will tell you.

The page isn't usable yet because:

- `navigate` only logs to the console, so searches and `-s` go nowhere.
- Errors only appear in the console.
- Shortcuts are an unstyled `<li>` list with no links.
- Manual testing writes to your real `localStorage`, so test shortcuts pile up between sessions.

Styling waits for slice 4. Building the components properly first means slice 4 is just CSS.

## The steps

Each step is one commit and leaves the page working. They're in this order because the first step makes every later step easier to test by hand.

---

### Step 1: A memory-only storage adapter

**Why:** you want to try things in the dev server without filling your real `localStorage` with junk.

**What to build:**

- `MemoryAdapter` in `packages/core/src/storage/memoryAdapter.ts`, exported next to `LocalStorageAdapter`.
- It keeps entries in a `Map`, and its constructor takes optional starting entries.
- `set()` and `remove()` should notify `onChange` listeners, just as `LocalStorageAdapter` does for same-tab writes. Otherwise a `ConfigStore` would behave differently on the two adapters.
- In `+page.svelte`, make `chooseStorageAdapter()` return a `MemoryAdapter` when the URL has `?storage=memory` and `import.meta.env.DEV` is true. Self-hosters should never end up there by accident.
- Optional: in memory mode, start with a few example shortcuts, so the list has something to show from the first load. `toStorageEntries({ ...defaultConfig, shortcuts: [...] })` gives you the starting entries.

**Note:** keep `FakeAdapter` in the `ConfigStore` tests. Those tests use its `storageEntries` and `simulateExternalChange` to set up races, which a real adapter shouldn't expose. The stub adapter in `commandLine.svelte.test.ts` can become a `MemoryAdapter`.

**Tests** (`memoryAdapter.test.ts`): starting entries come back from `getAll()`; `set` and `remove` change what `getAll()` returns; listeners get called on writes; the unsubscribe function works. Compare it with `localStorageAdapter.test.ts`.

**Done when:** at `localhost:5173/?storage=memory`, `-a` adds a shortcut that's gone after a reload, and the plain URL still persists as before.

**Remember:** memory mode can't test cross-tab sync, because each tab has its own memory. Use the plain URL for that.

---

### Step 2: Readable error messages from core

**Why:** this step settles what the error text says. The next step puts it on the screen.

At the moment, Zod's error goes straight into `Result.error`. In `migrate.ts`, `result.error.message` is the whole issue array as JSON, so adding a duplicate name gives you about 10 lines of JSON.

**What to build:**

- In `validateConfig` (`migrate.ts`), build the error string from `result.error.issues`. Something like `path: message` for each issue, joined with `; `. That gives `shortcuts: shortcut names must be unique`.
- Keep the path. The same function produces load errors, and there the path tells you which part of storage is broken.

**Tests:** update the `migrate.test.ts` and `mutations.test.ts` assertions that check error text. Add one that checks a duplicate name gives a short, readable message.

**Done when:** a duplicate `-a` gives an error you could show a user.

---

### Step 3: Make the command line work

**Why:** this is the main point of the slice.

**What to change in `commandLine.svelte`:**

- **Submit with a form.** Wrap the input in `<form onsubmit={...}>` and call `event.preventDefault()`. This replaces `onkeyup`, which can fire when you press Enter in the address bar and release it after the page has loaded.
- **Ignore empty input.** If `text.trim()` is empty, do nothing. Otherwise an empty Enter takes you to an empty Google search.
- **Navigate for real.** `navigate: (url) => window.location.assign(url)`.
- **Show errors.** Add `let error = $state<string | undefined>()`. Set it when `dispatchCommand` returns `ok: false`, show it under the input, and clear it when the user starts typing again. Keep the input text on failure so they can fix the typo.
- **Autofocus.** Use `autofocus` on the input. Svelte will show an a11y warning, but for a start page focus belongs in the command line. You can silence the warning on that line with `<!-- svelte-ignore a11y_autofocus -->`.
- **Optional:** ignore submits while a command is still running, so pressing Enter twice can't add a shortcut twice.

**Tests** (`commandLine.svelte.test.ts`): the existing tests need a few changes.

- The `submit` helper should fire `submit` on the form instead of `keyUp`.
- The "until Enter is pressed" test checked `keyup`. Replace it with an empty-input test: submitting whitespace does nothing.
- The failure test should look for the error text on the page instead of spying on `console.log`.
- Add one test that a search calls `window.location.assign`. jsdom's `location` is awkward to spy on, so it's easier to give the component a `navigate` prop that defaults to `window.location.assign`. The test can then pass in a `vi.fn()`.

**Done when:** in memory mode, plain text searches Google, `-d cats` searches DuckDuckGo, `-s gh` goes to the shortcut, and `-r nope` shows an error on the page with the text still in the input.

---

### Step 4: Clean up URLs when adding a shortcut

**Why:** once navigation works, `-a gh github.com dev` is a problem. `location.assign('github.com')` treats it as a path on your own site and goes to `yoursite/github.com`.

**What to build:** in `mutations.ts`, have `addShortcut` normalize the URL before building the shortcut:

1. Trim it.
2. If it doesn't contain `://`, add `https://` in front.
3. Check it with `new URL()` inside a `try`. Reject it if it doesn't parse, or if the protocol isn't `http:` or `https:`.

Put this in core, not the component, so the settings UI in a later slice gets the same rule for free.

**Why check for `://` instead of just using `new URL()`:** `new URL('localhost:3000')` succeeds and treats `localhost:` as the protocol. Checking for `://` handles that. It also blocks `javascript:...`, which becomes `https://javascript:...` and then fails to parse.

**Don't make the schema's `url` field stricter.** Any shortcut already in storage that broke the new rule would make the whole config fail to load, and nothing could be saved until it was fixed. Check new input; leave what's already stored alone.

**Tests** (`mutations.test.ts`): `github.com` → `https://github.com`; `http://localhost:3000` stays the same; `localhost:3000` → `https://localhost:3000`; `javascript:alert(1)` is rejected; `https://` with nothing after it is rejected.

**Done when:** `-a gh github.com dev` followed by `-s gh` takes you to GitHub.

---

### Step 5: Show shortcuts as links, grouped by category

**What to change in `shortcutList.svelte`:**

- Group shortcuts by category, with categories in the order they first appear. `config.shortcuts` is already sorted by `order`, so put each category into a `Map` the first time you see it. Do it in a `$derived` so it recalculates when the config changes.
- Show each category as a heading, with its shortcuts as plain `<a href={sc.url}>{sc.name}</a>` links. Use `sc.id` as the `{#each}` key.
- When there are no shortcuts, show a hint such as "No shortcuts yet. Add one with `-a name url category`."
- Pick sensible elements (a `<section>` per category, or a `<ul>` of links) and add class names, so slice 4 can style them without changing the markup.

While you're in `+page.svelte`, remove the leftover "Visit svelte.dev/docs/kit" paragraph from the scaffold.

**Tests** (`shortcutList.svelte.test.ts`, new): links have the right `href`; two shortcuts in one category end up under one heading; the empty state appears with no shortcuts.

**Done when:** adding a shortcut with `-a` makes it appear under its category straight away, and clicking it navigates.

---

## Final check

Root: `npm run lint`, `npm test`, `npm run check` and `npm run build -w @namitab/web` all pass.

Then by hand in `npm run dev -w @namitab/web`:

- [ ] `?storage=memory`: add shortcuts, reload, and they're gone
- [ ] Plain URL: add a shortcut, reload, and it's still there
- [ ] Plain URL in two tabs: a shortcut added in one appears in the other
- [ ] Every command works: plain search, `-d`, `-y`, `-w`, `-a`, `-r`, `-s`
- [ ] Each failure shows on the page: unknown command, duplicate name, removing a missing shortcut, bad URL
- [ ] Enter with empty input does nothing
- [ ] Set it as your browser's start page and check the command line gets focus when it opens

## Not in this slice

- **Visual design:** slice 4 covers the frame, top bar, clock, side image, scanlines, font and `config.theme` colours.
- **Reset to defaults and JSON import/export:** slice 5, with the settings UI.
- **Quotes:** these need a decision about the schema first.
- **Extension experiment:** comes after slice 4. Check whether a Chrome new tab page can give the command line focus.
