# Vite DevTools

`defineWorkspaceConfig` enables [Vite DevTools](https://devtools.vite.dev/guide/) for the dev server. These packages are dependencies of `@jaykingson/vite-plus-base` at `^0.9.1`, resolved from that package: `@vitejs/devtools`, `@vitejs/devtools-rolldown`, `@vitejs/devtools-vite`, `@vitejs/devtools-vitest`, `@vitejs/devtools-vite-task`, and `@vitejs/devtools-oxc`. A version bump is enough. This block only writes this document.

Rolldown, Vite, Vitest, Vite Task, and Oxc mount from those packages. Terminals is built in. The [Vite Task](https://devtools.vite.dev/vite-task/) panel reads the `vp run` task graph (`vp run --dry-run`): cache status, inputs, outputs, changes, and dependencies. With the dev server running, Run executes the selected task in a DevTools terminal.

`@vitejs/devtools-vitest` is installed with the preset, so the dock does not ask you to install it. The Vitest panel is postponed: it needs `vitest` resolvable at the workspace root, and Vite+ bundles its own Vitest. The Vitest icon appears only when the workspace root can resolve `vitest`. A workspace that tests with `vp test` and does not depend on `vitest` does not show the icon. When `vitest` is present, that panel can still offer to install `@vitest/ui`. Rolldown's viewer does not change `vp build` output. Set `VITE_DEVTOOLS_ROLLDOWN=true` for a build when you want that panel to record a Rolldown session. With the variable unset, the plugin returns before it touches Rolldown options. The panel otherwise tells you to set `build.rolldownOptions.devtools`.

## Open it

```bash
vp run devtools
```

That task runs `vp dev .` and is not cached. The dev server prints a `Vite DevTools:` line with the full URL, such as `http://localhost:5173/__devtools/`. Open that URL. The `Local:` line is the server root, and it 404s when the workspace root has no `index.html`.

The task does not pass `--open`. Vite's `--open` launches a browser by spawning `wslview` (WSL, from the `wslu` package) or `xdg-open` (CI, containers, SSH). A missing binary logs `spawn wslview ENOENT` or `spawn xdg-open ENOENT`. The server keeps running, and the `Local:` line is still only `/`. Install `wslu` on WSL, or set `BROWSER` to a browser command, and run `vp dev . --open /__devtools/` when you want a tab. `BROWSER=none` skips the opener.

The dev server prints a 6-digit code and a magic link. Put that link's `#devframe_otp=` hash on `/__devtools/` (the printed link points at `/`, which 404s when the root has no `index.html`). After that, the Vite Task dock lists workspace tasks.

The plugin applies only to `serve`, so `vp build` is unchanged. `embeddedVisibility: "passive"` keeps an embedded dock hidden until Shift+Alt+D (⇧⌥D on macOS) if a page is served.

In a package workspace, plain `vp dev` still targets an app package. The `devtools` task passes `.` so Vite starts at the workspace root. That server does not need an `index.html`; the root URL can 404 while `/__devtools/` serves the UI.

## Override

`defineWorkspaceConfig` deep-merges objects and replaces arrays. A `plugins` value replaces the default DevTools plugin, so `plugins: []` turns it off. `run.tasks` deep-merges: pass `run.tasks.devtools` to change that task's `command` or `cache`. Omitting the task, or setting it to `undefined`, leaves the default in place. Extra tasks stay beside `bingo` and `devtools`.
