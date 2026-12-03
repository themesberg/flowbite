# Documentation development notes

### Building the documentation

Use Hugo 0.171.0 or newer. Run `npm run build` to generate the documentation and assets. Before importing into Next.js, run `npm run build:hugo -- --destination build/docs --cleanDestinationDir` and merge that fresh output, including its `scripts/` directory, into `flowbite.com-nextjs/public/docs/`. This avoids copying stale files from an existing `_gh_pages/` directory.

Hugo 0.148.2 can reuse stale shortcode offsets after text before a shortcode changes during a live rebuild. This leaks shortcode syntax and cuts off adjacent prose even when a clean build succeeds. The minimum version in `config.yml` is 0.171.0, which passes this regression. Restart an already running dev server after upgrading Hugo.

Run `python3 tests/docs-rendering.py` for cold builds and watch rebuilds. Run `python3 tests/docs-rendering.py --server` to check actual HTTP responses from an isolated Hugo memory server on port 1416. Both checks add and remove text before shortcodes on all integrated component pages, validate the full UI SDK integration paragraphs and code blocks, and check Markdown exports. The server check stops its temporary server when it finishes.

This checkout has no Hugo source for five existing docs paths: `customize/generate-theme/`, `customize/theme-generator/`, `getting-started/mcp-apps/`, `getting-started/mcp-server/`, and `getting-started/typeui/`. Preserve those existing Next.js pages when importing until their sources are restored.

The Hugo templates include the TypeUI Insights bootstrap and both production and staging verification tags on documentation and redirect pages. Tracking starts enabled; the existing consent, custom event, revenue, and sensitive-route helpers are preserved. Keep `assets/js/typeui-insights.js` and the verification tags in `layouts/_partials/typeui-insights.html` in sync with `flowbite.com-nextjs/services/typeui-insights-snippet.mjs`.

The Black Friday announcement is generated from `layouts/_partials/announcement-banner.html`. Its scripts in `static/scripts/` match the Next.js site's `public/scripts/` versions and are included by Hugo automatically. The banner links to `/black-friday/`, remembers dismissal, and appears only from November 21 through December 3, 2026 (Europe/Bucharest), with automatic expiry and header spacing updates. Keep the campaign dates and behavior synchronized between both repositories. Rebuilding the docs no longer requires patching the generated HTML.

### Site color mode

The navbar offers Light, Dark, and System. `assets/js/color-scheme.js` runs inline in the head before styles paint, defaults to System without writing a fixed preference, and listens for system and storage changes. Keep its behavior in sync with `flowbite.com-nextjs/services/color-scheme.mjs`; both sites use the `color-theme` storage key. `src/docs-color-scheme.js` handles the keyboard-accessible dropdown, while `src/docs.js` updates the preview colors without reloading them. Run `node --test tests/docs-color-scheme.mjs` for preference, keyboard, and preview checks.

### UI SDK accordion integration

Run `npm install` and `npm start`, then open `http://localhost:1313/docs/components/accordion/`. All seven accordion examples include an **Agentic preview** button and a **UI SDK** tab. HTML and JavaScript show the vanilla Flowbite version; UI SDK shows the matching markup and standalone imports. Clicking Agentic preview switches to that version and runs a predefined sequence through the real agent bridge. The always open example keeps several answers open, and the nested example opens its parent before interacting with the inner accordion.

The `example` shortcode accepts `agentic="accordion/default"`, `agentic_label`, and `agentic_value`. The corresponding source in `assets/agentic/accordion/` supplies both the preview markup and the copyable UI SDK tab. Keep that markup's content and styling in sync with its vanilla example in `content/components/accordion.md`. `layouts/_partials/agentic/code.html` adds package imports and tool handlers; the example's JavaScript tab remains Flowbite-only. The docs preview swaps between separate iframe documents so only the chosen runtime controls the component. UI SDK is pinned as a docs development dependency; the regular Flowbite library bundles do not include it.

### UI SDK alerts integration

Open `http://localhost:1313/docs/components/alerts/` to use Agentic preview and UI SDK on all eight alert examples. Static alerts expose their messages; dismissible alerts also expose a `dismiss` action. The preview highlights each alert, dismisses it through the agent bridge when supported, and restores the alerts it dismissed after completion or cancellation.

`assets/agentic/alerts/alert.ts` defines the inline alert adapter using UI SDK's public primitive APIs. Both the preview bundle and the copyable code use this file; Hugo transpiles the adapter to JavaScript for copying. Matching markup lives alongside it and is selected with `agentic="alerts/default"` and `agentic_label`. Keep the markup in sync with `content/components/alerts.md`; the vanilla example bodies and their initialization remain separate. `src/docs-agent-alerts.js` contains only the documentation simulation.

After `npm run build`, run `node tests/docs-alerts.mjs` to check layout, agent actions, keyboard dismissal, cancellation, stable preview height, and accordion compatibility in headless Chrome. Set `CHROME_BIN` if Chrome is installed elsewhere. `--mutate-layout` deliberately restores the inline-layout regression in the isolated test page; the layout assertion must fail.

`src/docs-agent-accordion.js` builds the simulation from each accordion's items, including nested roots with unique accessible labels. The selection box, corner handles, dimensions, and collaborator cursor labeled **Agent** use the selected theme's brand color. Clicking Agentic preview again, switching back to vanilla code, interacting with the accordion, or reloading the preview stops the simulation. The preview follows content height changes in either mode. The dev server renders pages in memory so production builds cannot overwrite its local asset URLs.

The existing docs runtime imports Octokit; it is declared in `package.json` to match the dependency already recorded in the lockfile.

### UI SDK avatar integration

Open `http://localhost:1313/docs/components/avatar/` to use Agentic preview and UI SDK on all ten avatar examples. The preview reads each profile through the agent snapshot and highlights it. Tooltips use `setOpen`; the user dropdown opens its menu and selects Settings through the agent bridge, then restores its original state. Clicking the preview button again or interacting directly stops the sequence.

The examples in `assets/agentic/avatar/` use UI SDK's built-in avatar, tooltip, and menu components. Images have fixed sizes and a fallback for loading or failed requests. Accessible labels identify each profile, distinguish repeated users, and describe status indicators. `src/docs-agent-avatar.js` supplies the docs simulation; the copyable code contains standalone SDK imports and tool handlers. The original HTML and Flowbite initialization stay in their own tabs.

After `npm run build`, run `node tests/docs-avatars.mjs` for avatar layout, snapshots, actions, keyboard controls, cancellation, image fallbacks, and stable iframe heights. Run `node tests/docs-alerts.mjs` to cover the existing alerts and accordion previews after shared runtime changes.

### UI SDK badge integration

Open `http://localhost:1313/docs/components/badge/` to use Agentic preview and UI SDK on all 17 badge examples. Static badges expose labels and counts; badge links and buttons use the SDK's `press` action. Dismissible chips expose `dismiss` and are restored when the preview finishes or is stopped. The small-element selection cursor sits at the bottom right, clear of the dimensions badge.

`assets/agentic/badge/badge.ts` defines the badge adapter with UI SDK's public primitive APIs. Hugo includes the same adapter as standalone JavaScript in the copyable code. Matching markup lives alongside it; `src/docs-agent-badges.js` supplies the docs simulation. Links and buttons use `@ui-sdk/web/button`, while the original HTML and Flowbite initialization remain in their own tabs. Badge groups support focus recovery, and preview heights stay reserved during dismissal and restoration.

Run `node --test tests/badge-adapter.mjs` to check badge state, cancelable dismissal, controlled values, restoration, and interaction sources without launching a browser. Run `npm run build` to generate the documentation and copyable examples.

### UI SDK breadcrumb integration

All six examples on `http://localhost:1313/docs/components/breadcrumb/` include Agentic preview and UI SDK. The adapter in `assets/agentic/breadcrumb/breadcrumb.js` exposes the page hierarchy as a read-only description. Links and navigation buttons use the SDK button component; dropdowns use the SDK menu component. The matching HTML snippets supply both the previews and copyable code.

`src/docs-agent-breadcrumb.js` reads the path, presses links, and opens and selects menu items through the agent bridge. It restores the initial menu state on completion, cancellation, or error. The preview retains the shared theme-colored selection overlay, reserved height, and equal top and bottom padding. Run `node --test tests/breadcrumb-agent.mjs` and `python3 tests/docs-rendering.py` for runtime and Hugo rendering checks.

### UI SDK buttons integration

All 17 examples on `http://localhost:1313/docs/components/buttons/` include Agentic preview and UI SDK. The snippets in `assets/agentic/buttons/` wrap the existing native buttons with UI SDK's built-in `ui-button`. Native classes, icons, and visible labels are preserved; accessible names identify each control. Loading and disabled examples set `disabled` on the host. Preview wrappers use flex gaps so `display: contents` hosts keep the same spacing as native buttons.

`src/docs-agent-buttons.js` reads each button, highlights it, refreshes its availability, and presses enabled controls through the agent bridge. It leaves disabled and pending buttons untouched and restores focus on completion, cancellation, or failure. Social and payment buttons have no external action handlers in the documentation. The template passes the component type to the preview runtime so button examples use this simulation without changing badge-link behavior. Run `node --test tests/buttons-agent.mjs tests/docs-agent-preview.mjs tests/docs-code-tabs.mjs` and `python3 tests/docs-rendering.py` to check the interactions and rendered examples.

### UI SDK button group integration

All 13 examples on `http://localhost:1313/docs/components/button-group/` include Agentic preview and UI SDK. The snippets in `assets/agentic/button-group/` use the SDK button, tooltip, and menu components. Native controls retain their styles; each group and icon control has an accessible name. Since SDK hosts use `display: contents`, adjacent controls carry `-ms-px` or `-mt-px` directly to preserve shared borders. Popup examples reserve equal top and bottom padding in both preview modes.

The shared simulation in `src/docs-agent-buttons.js` handles buttons and groups. It reads availability before pressing, opens tooltips, and selects the first enabled dropdown command. Initial popup and focus state is restored on completion, cancellation, and failure, including delayed actions that settle after cancellation. Vanilla HTML stays unchanged, with Flowbite tooltip or dropdown initialization in the JavaScript tab. Run `node --test tests/buttons-agent.mjs tests/button-group-agent.mjs tests/docs-agent-preview.mjs tests/docs-code-tabs.mjs` and `python3 tests/docs-rendering.py` for runtime and rendering checks.


### UI SDK card integration

All 16 examples on `http://localhost:1313/docs/components/card/` include Agentic preview and UI SDK. The read-only adapter in `assets/agentic/card/card.js` exposes card content; built-in SDK buttons, menus, fields, checkboxes, tabs, and accordions provide the actions. Card hosts retain a layout box so the SDK can discover static cards. `assets/agentic/card/tabs.js` synchronizes the full width card's mobile select with its desktop tabs.

`src/docs-agent-cards.js` runs the simulations and restores field values, password visibility, checkbox state, menus, tabs, FAQ answers, and focus on completion, failure, or cancellation. Form submission and navigation stay inside the shared documentation preview. `src/docs-card-preview-layout.js` measures the largest tab panel and single FAQ answer in both runtimes before painting, preserving visibility and symmetric preview padding.

Run `node --test tests/card-agent.mjs tests/card-layout.mjs tests/docs-agent-preview.mjs tests/docs-code-tabs.mjs` for simulation, restoration, mobile-select, height, and toolbar checks. `python3 tests/docs-rendering.py` checks complete card snippets and integration prose in HTML and Markdown, including Hugo watch rebuilds.
