## Flowbite Documentation

These are the source files for the Flowbite Tailwind CSS components library.

### Getting started

1. Make sure you have Node, NPM, and Hugo 0.171.0 or newer installed
2. Run `yarn install`
3. Run `yarn start` to start developing

## Building the docs website

Run `yarn build` to build the documentation, including its CSS, JavaScript, images, HTML pages, and Markdown exports. The generated website is in the `_gh_pages/` folder.

## Building for NPM registry

Update the package version, lockfile, documentation version, and changelog together. Run `npm run build:npm` to generate the CommonJS and ES module files, TypeScript declarations, and browser bundles.

Run `npm pack --dry-run` to review the package contents before publishing. The documentation and its UI SDK preview bundles are not part of the npm package. After reviewing and testing the release, use `npm publish` to publish it.
