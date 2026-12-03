import { copyFileSync, writeFileSync } from 'node:fs';

// Vercel serves _gh_pages as the domain root; Hugo owns its /docs/ subtree.
copyFileSync('_gh_pages/docs/robots.txt', '_gh_pages/robots.txt');
copyFileSync('_gh_pages/docs/sitemap.xml', '_gh_pages/sitemap.xml');
writeFileSync(
    '_gh_pages/index.html',
    `<!doctype html>
<html lang="en"><head><meta charset="utf-8">
<meta http-equiv="refresh" content="0;url=/docs/getting-started/introduction/">
<link rel="canonical" href="https://v4.flowbite.com/docs/getting-started/introduction/">
<title>Flowbite v4 documentation</title></head>
<body><a href="/docs/getting-started/introduction/">Flowbite v4 documentation</a></body></html>
`
);
