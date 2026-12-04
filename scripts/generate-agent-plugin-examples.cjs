// Keep the native plugin configuration and the copyable UI SDK examples in sync.
// Run after changing a WYSIWYG, Charts, or Datatables example in the docs.
const fs = require('fs');
const path = require('path');
const parser = require('@babel/parser');
const traverse = require('@babel/traverse').default;
const generate = require('@babel/generator').default;
const t = require('@babel/types');
const prettier = require('prettier');
const { JSDOM } = require('jsdom');
const format = (source, parser) =>
    prettier.format(source, {
        parser,
        pluginSearchDirs: false,
        tabWidth: 4,
        singleQuote: true,
    });
const root = path.resolve(__dirname, '..');
const tags = { wysiwyg: 'editor', charts: 'chart', datatables: 'datatable' };
for (const [kind, tag] of Object.entries(tags)) {
    const file = path.join(root, 'content/plugins', `${kind}.md`);
    let source = fs.readFileSync(file, 'utf8');
    const examples = [];
    source = source.replace(
        /\{\{< example\s+([\s\S]*?)>\}\}([\s\S]*?)\{\{< \/example >\}\}/g,
        (match, attrs, html, offset) => {
            const js = attrs.match(/\bjavascript=`([\s\S]*?)`/)?.[1];
            const headings = [
                ...source.slice(0, offset).matchAll(/^#{2,3} (.+)$/gm),
            ];
            const label = headings.at(-1)?.[1];
            const name = label
                .toLowerCase()
                .replace(/[^a-z0-9]+/g, '-')
                .replace(/^-|-$/g, '');
            if (!name || !js)
                throw new Error(`Missing plugin setup: ${kind}/${name}`);
            const layout = attrs.match(/\bclass="([^"]+)"/)?.[1] || '';
            const ast = parser.parse(js, { sourceType: 'module' });
            const imports = [];
            ast.program.body = ast.program.body.flatMap((node) => {
                if (t.isImportDeclaration(node)) {
                    node.source.value = node.source.value
                        .replace(/^https:\/\/esm\.sh\//, '')
                        .replace(/@2\.6\.6$/, '');
                    imports.push(node);
                    return [];
                }
                // Lazy preview setup runs after load; retain the original handler body.
                if (
                    t.isExpressionStatement(node) &&
                    t.isCallExpression(node.expression) &&
                    t.isMemberExpression(node.expression.callee) &&
                    node.expression.callee.object.name === 'window' &&
                    node.expression.callee.property.name ===
                        'addEventListener' &&
                    node.expression.arguments[0]?.value === 'load'
                ) {
                    return node.expression.arguments[1].body.body;
                }
                return [node];
            });
            traverse(ast, {
                NewExpression(p) {
                    const ctor = generate(p.node.callee).code;
                    if (
                        ![
                            'Editor',
                            'ApexCharts',
                            'simpleDatatables.DataTable',
                        ].includes(ctor)
                    )
                        return;
                    if (ctor === 'ApexCharts') {
                        p.node.arguments[1] = t.callExpression(
                            t.identifier('chartOptions'),
                            [p.node.arguments[1]]
                        );
                    }
                    p.replaceWith(
                        t.callExpression(t.identifier('capture'), [p.node])
                    );
                    p.skip();
                },
                CallExpression(p) {
                    if (
                        kind === 'charts' &&
                        t.isMemberExpression(p.node.callee) &&
                        p.node.callee.property.name === 'render'
                    ) {
                        p.replaceWith(
                            t.callExpression(
                                t.memberExpression(
                                    t.identifier('pending'),
                                    t.identifier('push')
                                ),
                                [p.node]
                            )
                        );
                        p.skip();
                    }
                },
                ReferencedIdentifier(p) {
                    // The original export sample relied on a browser-created ID global.
                    if (kind === 'wysiwyg' && p.node.name === 'sourceCode')
                        p.node.name = 'sourceCodeWrapper';
                },
            });
            let prefix = `import { initFlowbite${
                kind === 'datatables' ? ', Dropdown' : ''
            } } from 'flowbite';\n`;
            if (kind === 'charts')
                prefix += `import ApexCharts from 'apexcharts';\n`;
            if (kind === 'datatables')
                prefix += `import * as simpleDatatables from 'simple-datatables';\n`;
            prefix += imports.map((node) => generate(node).code).join('\n');
            const setup = `${prefix}
// Generated from content/plugins/${kind}.md; retains the original plugin configuration.
export async function initializeFlowbitePlugin({ connect, preview = false } = {}) {
    initFlowbite();
    let instance;
    const pending = [];
    const capture = value => { instance = value; connect?.(value); return value; };
    ${
        kind === 'charts'
            ? `const chartOptions = options => preview ? { ...options, chart: { ...options.chart, animations: { enabled: false } } } : options;`
            : ''
    }
    ${generate(ast).code}
    await Promise.all(pending);
    if (!instance) throw new Error('The ${kind} example could not initialize.');
    return instance;
}
`;
            const document = new JSDOM(`<body>${html}</body>`).window.document;
            // Stable IDs expose native controls without replacing their markup or listeners.
            document
                .querySelectorAll('button, a[href], input, select')
                .forEach((el, i) =>
                    el.setAttribute('data-plugin-control', `control-${i + 1}`)
                );
            const markup = document.createElement(`flowbite-${tag}`);
            markup.className = 'contents';
            markup.setAttribute('aria-label', label);
            markup.setAttribute('data-plugin-example', `${kind}/${name}`);
            const container = document.createElement('div');
            container.dataset.pluginLayout = '';
            if (layout) container.className = layout;
            container.append(...document.body.childNodes);
            markup.append(container);
            const folder = path.join(root, 'assets/agentic', kind);
            fs.mkdirSync(folder, { recursive: true });
            fs.writeFileSync(
                path.join(folder, `${name}.js`),
                format(setup, 'babel')
            );
            fs.writeFileSync(
                path.join(folder, `${name}.html`),
                format(markup.outerHTML, 'html')
            );
            examples.push(name);
            return match.includes('agentic=')
                ? match
                : match.replace(
                      '{{< example',
                      `{{< example agentic="${kind}/${name}" agentic_label="${label}"`
                  );
        }
    );
    fs.writeFileSync(file, source);
    const imports = examples
        .map(
            (name, i) =>
                `import { initializeFlowbitePlugin as setup${i} } from '../assets/agentic/${kind}/${name}';`
        )
        .join('\n');
    const entry = `${imports}
import { startPluginExample } from './docs-plugin-loader';
startPluginExample({${examples
        .map((name, i) => `'${kind}/${name}': setup${i}`)
        .join(',\n')}});
`;
    fs.writeFileSync(
        path.join(root, 'src', `docs-${kind}.js`),
        format(entry, 'babel')
    );
    console.log(`${kind}: ${examples.length} examples`);
}
