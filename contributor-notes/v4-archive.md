# Flowbite v4 archive

The v4 archive is a standalone Hugo/Vercel project, following the existing `flowbite-v3` repository. Its source is the last commit before any UI SDK work, `232ebdb33a9e37b31b293b9988d89b862ee121e5` (the parent of `b7cd2591`). This v4.0.2 snapshot does not include the UI SDK integrations or internal datepicker work for v5.

Run this command from the main Flowbite repository to prepare a new sibling folder:

```sh
npm run prepare:archive:v4
```

The default destination is `../flowbite-v4`. To use another empty destination:

```sh
npm run prepare:archive:v4 -- /path/to/flowbite-v4
```

The command refuses to overwrite an existing folder. It exports tracked files from the pinned snapshot, then applies the hosting files from `archives/v4/` and the shared version menu. It never copies the current working tree's component code. The snapshot's README is preserved unchanged; these preparation notes stay separate.

Images previously served from S3 are copied from the main repository's `static/images/` directory into the archive. Preparation replaces only those image URLs with `/docs/images/` paths in the frozen documentation and Markdown export. The archive builds and serves these files itself, so it remains independent of the S3 bucket. Component styles and behavior still come from the pinned v4 snapshot.

## Build and preview

Use Node.js 22 or newer and Hugo 0.171.0. In the generated archive directory:

```sh
npm ci
npm run build
```

The build produces `_gh_pages/`, with documentation and assets under `_gh_pages/docs/`. All five documentation themes are built. Component markup, JavaScript, and dependencies come from v4; its existing external datepicker is pinned to 2.0.0. The archive is marked private to prevent accidental npm publication.

The snapshot’s lockfile still has 4.0.1 metadata. Preparation aligns it with its v4.0.2 package and declares the Octokit dependency already present in the release lockfile. Hugo compatibility changes are limited to configuration and the renamed data accessor. Absolute documentation links point to the archive, and GitHub example links point to the frozen source commit. Stylesheets and scripts use `/docs/` paths on the current host so Vercel previews work before the custom domain is connected.

To preview the archive alongside v5, run:

```sh
npm start
```

Open `http://localhost:1314/docs/getting-started/introduction/`. The v5 development server continues to use port 1313.

From the main repository, run `node --test tests/docs-versions.mjs` to verify that the archive preserves the original component source and README, changes only the documented URLs in its content, includes its local images, and renders valid navigation and fallback links.

## Host on Vercel

Create a separate repository/project from the generated folder and assign `v4.flowbite.com` when ready. The included `vercel.json` selects Hugo, pins its version, runs `npm ci` and `npm run build`, and publishes `_gh_pages`. The domain root redirects to the introduction. Existing `/docs/` paths and assets remain on `v4.flowbite.com`. Canonical tags point to the matching `https://flowbite.com/docs/` URLs, including redirect pages. Marketing links still point to `flowbite.com`.

This preparation does not create a remote repository, deploy a site, or change DNS. Vercel's file settings are documented in [Project configuration](https://vercel.com/docs/project-configuration/vercel-json).

## Version navigation

`params.docs_version` controls the navbar badge independently of the npm package version. The current docs show v5.0.0, and the archive shows v4.0.2. The shared `docs-versions` partial reads `data/docs_versions.json`, which records the page paths from the pre-UI SDK v4.0.2 snapshot and the existing v3 archive. Version links retain the current page when available and otherwise point to the destination's introduction. Links work without JavaScript and when opened in a new tab.

Do not rebuild the v4 archive from `main` or copy the v5 library bundles into it. Update its pinned source only for an intentional v4 maintenance release. The v5 package version and documentation version are maintained in the main repository; they do not change the frozen v4 snapshot.
