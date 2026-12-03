import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import vm from 'node:vm';

const tabsSource = await readFile(
    new URL('../assets/agentic/card/tabs.js', import.meta.url),
    'utf8'
);
const layoutSource = await readFile(
    new URL('../src/docs-card-preview-layout.js', import.meta.url),
    'utf8'
);

test('mobile selects follow agent tab changes and restore canceled manual selections', async () => {
    const select = new EventTarget();
    const tabs = new EventTarget();
    let value = 'stats';
    let cancel = false;
    tabs.querySelector = () => select;
    tabs.api = {
        getValue: () => value,
        setValue(next) {
            tabs.dispatchEvent(new Event('valuechange'));
            if (!cancel) value = next;
        },
    };
    const context = vm.createContext({ queueMicrotask });
    vm.runInContext(tabsSource.replace('export function', 'function'), context);
    const disconnect = context.connectCardTabs(tabs);
    assert.equal(select.value, 'stats');
    tabs.api.setValue('faq');
    await Promise.resolve();
    assert.equal(select.value, 'faq');
    select.value = 'services';
    select.dispatchEvent(new Event('change'));
    assert.equal(value, 'services');
    cancel = true;
    select.value = 'stats';
    select.dispatchEvent(new Event('change'));
    await Promise.resolve();
    assert.equal(select.value, 'services');
    cancel = false;
    tabs.api.setValue('stats');
    await Promise.resolve();
    assert.equal(select.value, 'stats');
    disconnect();
    tabs.api.setValue('faq');
    await Promise.resolve();
    assert.equal(select.value, 'stats');
});

function layoutFixture(sdk) {
    let width = 900;
    const node = (height, hidden, style) => {
        const attrs = new Map();
        if (hidden !== null) attrs.set('hidden', hidden);
        if (style !== null) attrs.set('style', style);
        const target = {
            style: {
                setProperty: (name, value) =>
                    attrs.set(
                        'style',
                        `${attrs.get('style') || ''};${name}:${value}`
                    ),
            },
            getAttribute: (name) => attrs.get(name) ?? null,
            setAttribute: (name, value) => attrs.set(name, value),
            removeAttribute: (name) => attrs.delete(name),
            getBoundingClientRect: () => ({
                height: height * (width < 640 ? 2 : 1),
            }),
            contains: () => false,
        };
        return target;
    };
    const answers = [
        node(150, '', 'color: red;'),
        node(260, 'until-found', null),
    ];
    const panels = [node(230, null, null), node(100, '', 'padding: 20px;')];
    panels[1].contains = (answer) => answers.includes(answer);
    panels[1].getBoundingClientRect = () => ({
        height:
            100 +
            answers.reduce(
                (height, answer) =>
                    height +
                    (/display:block/.test(answer.getAttribute('style')) &&
                    !/display:none(?!.*display:block)/.test(
                        answer.getAttribute('style')
                    )
                        ? answer.getBoundingClientRect().height
                        : 0),
                0
            ),
    });
    const originals = [...panels, ...answers].map((node) => [
        node,
        node.getAttribute('hidden'),
        node.getAttribute('style'),
    ]);
    const container = {
        style: {},
        getBoundingClientRect: () => ({ width }),
        querySelectorAll: (selector) =>
            selector === 'ui-accordion-panel'
                ? sdk
                    ? answers
                    : []
                : sdk
                ? []
                : answers.map((_, index) => ({
                      getAttribute: () => `${index}`,
                  })),
    };
    panels.forEach((panel) => {
        panel.parentElement = container;
    });
    const document = {
        documentElement: {
            dataset: { theme: 'modern' },
            className: '',
            getAttribute: () => 'ltr',
        },
        fonts: { status: 'loaded' },
        querySelectorAll: () => panels,
        getElementById: (id) => answers[Number(id)],
    };
    const context = vm.createContext({});
    vm.runInContext(
        layoutSource.replace('export function', 'function'),
        context
    );
    return {
        container,
        reserve: () => context.reserveCardPanelHeight(document),
        setWidth: (next) => {
            width = next;
        },
        assertRestored() {
            for (const [node, hidden, style] of originals) {
                assert.equal(node.getAttribute('hidden'), hidden);
                assert.equal(node.getAttribute('style'), style);
            }
        },
    };
}

test('vanilla and SDK cards reserve the longest panel and one FAQ answer without changing visibility', () => {
    for (const sdk of [false, true]) {
        const layout = layoutFixture(sdk);
        layout.reserve();
        assert.equal(layout.container.style.minHeight, '360px');
        layout.assertRestored();
        layout.reserve();
        layout.assertRestored();
        layout.setWidth(390);
        layout.reserve();
        assert.equal(layout.container.style.minHeight, '620px');
        layout.assertRestored();
    }
});
