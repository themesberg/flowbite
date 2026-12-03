import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import vm from 'node:vm';
import ts from 'typescript';
import { withSource } from '@ui-sdk/web/observe';

const adapterSource = await readFile(
    new URL('../assets/agentic/banner/banner.ts', import.meta.url),
    'utf8'
);
const compiled = ts
    .transpileModule(adapterSource, {
        compilerOptions: {
            target: ts.ScriptTarget.ES2022,
            module: ts.ModuleKind.ES2022,
        },
    })
    .outputText.replace(
        /from '(@ui-sdk\/(?:core|web))'/g,
        (_, name) => `from '${import.meta.resolve(name)}'`
    );
const { flowbiteBanner } = await import(
    `data:text/javascript;base64,${Buffer.from(compiled).toString('base64')}`
);
const simulationSource = await readFile(
    new URL('../src/docs-agent-banners.js', import.meta.url),
    'utf8'
);

test('banner dismissal records its source, hides the region, and can be restored', () => {
    const changes = [];
    const banner = flowbiteBanner({
        id: 'notice',
        onOpenChange: (open, { reason, source }) =>
            changes.push({ open, reason, source }),
    });
    try {
        withSource('agent', () => banner.api.dismiss());
        assert.equal(banner.api.isOpen(), false);
        assert.equal(flowbiteBanner.slots.root.present(banner.get()), false);
        banner.api.dismiss();
        assert.equal(changes.length, 1);
        banner.api.restore();
        assert.deepEqual(changes, [
            { open: false, reason: 'close-press', source: 'agent' },
            { open: true, reason: 'reset', source: 'programmatic' },
        ]);
    } finally {
        banner.destroy();
    }
});

test('both agent and native close actions honor cancellation', () => {
    const changes = [];
    const banner = flowbiteBanner({
        id: 'protected-notice',
        onOpenChange: (_, detail) => {
            changes.push(detail);
            detail.cancel();
        },
    });
    try {
        withSource('agent', () => banner.api.dismiss());
        assert.equal(banner.api.isOpen(), true);
        const event = new Event('click', { cancelable: true });
        flowbiteBanner.slots.dismiss.press({ api: banner.api }, event);
        assert.equal(banner.api.isOpen(), true);
        assert.equal(changes[1].event, event);
    } finally {
        banner.destroy();
    }
});

test('controlled banners wait for application state, including restoration', () => {
    const changes = [];
    const options = {
        id: 'controlled-notice',
        open: true,
        onOpenChange: (open) => changes.push(open),
    };
    const banner = flowbiteBanner(options);
    try {
        banner.api.dismiss();
        assert.equal(banner.api.isOpen(), true);
        banner.setOptions({ ...options, open: false });
        assert.equal(banner.api.isOpen(), false);
        banner.api.restore();
        assert.equal(banner.api.isOpen(), false);
        assert.deepEqual(changes, [false, true]);
        banner.setOptions(options);
        assert.equal(banner.api.isOpen(), true);
    } finally {
        banner.destroy();
    }
});

function fixture({
    newsletter = false,
    closed = false,
    abortAt,
    mobile = false,
} = {}) {
    const controller = new AbortController();
    const changes = [];
    const calls = [];
    const selections = [];
    let value = 'reader@example.com';
    let destroyed = false;
    const primitive = flowbiteBanner({
        id: 'demo',
        defaultOpen: !closed,
        onOpenChange: (open) => {
            changes.push(open);
            if (!open && abortAt === 'dismiss') controller.abort();
        },
    });
    const node = (label) => ({
        getAttribute: () => label,
        getClientRects: () => [{}],
    });
    const field = node('Email address');
    const action = node(newsletter ? 'Subscribe to newsletter' : 'Banner CTA');
    const close = node(mobile ? 'Mobile close' : 'Desktop close');
    const hiddenClose = { ...node('Hidden close'), getClientRects: () => [] };
    const input = {
        querySelector: () => field,
        api: {
            getValue: () => value,
            setValue: (next) => {
                value = next;
            },
        },
    };
    const banner = {
        ...node('Banner'),
        api: primitive.api,
        querySelector: (selector) =>
            selector === 'ui-input' ? (newsletter ? input : null) : action,
        querySelectorAll: () => [hiddenClose, close],
    };
    const agent = {
        snapshot: async () => [
            { label: 'Banner', ref: 'banner', actions: ['dismiss'] },
            {
                label: field.getAttribute(),
                ref: 'input',
                actions: ['setValue'],
            },
            { label: action.getAttribute(), ref: 'button', actions: ['press'] },
        ],
        act: async ({ steps }) => {
            const step = steps[0];
            calls.push({ action: step.action, value });
            if (step.action === 'dismiss') {
                withSource('agent', () => primitive.api.dismiss());
            } else if (step.action === 'setValue') {
                if (abortAt === 'input') controller.abort();
                input.api.setValue(step.args[0]);
            } else if (abortAt === 'press') {
                controller.abort();
            }
            return { ok: true };
        },
    };
    const context = vm.createContext({
        createAgent: () => agent,
        createHighlighter: () => ({
            select: (target) => selections.push(target.getAttribute()),
            clear: () => undefined,
            destroy: () => {
                destroyed = true;
            },
        }),
        setTimeout: (callback) => setTimeout(callback, 0),
        clearTimeout,
    });
    vm.runInContext(
        simulationSource
            .replace(/^import .*;\n/gm, '')
            .replace('export function', 'function'),
        context
    );
    const simulate = context.createBannerSimulation({
        querySelectorAll: () => [banner],
    });
    return {
        primitive,
        calls,
        changes,
        selections,
        get value() {
            return value;
        },
        get destroyed() {
            return destroyed;
        },
        run: () => simulate(controller.signal),
    };
}

test('banner previews select a visible close control and restore the banner', async () => {
    for (const mobile of [false, true]) {
        const view = fixture({ mobile });
        try {
            await view.run();
            assert.deepEqual(
                view.calls.map((call) => call.action),
                ['press', 'dismiss']
            );
            assert.deepEqual(view.changes, [false, true]);
            assert.ok(
                view.selections.includes(
                    mobile ? 'Mobile close' : 'Desktop close'
                )
            );
            assert.equal(view.selections.includes('Hidden close'), false);
            assert.equal(view.primitive.api.isOpen(), true);
            assert.equal(view.destroyed, true);
        } finally {
            view.primitive.destroy();
        }
    }
});

test('the newsletter preview fills before pressing Subscribe and restores existing input', async () => {
    const view = fixture({ newsletter: true });
    try {
        await view.run();
        assert.deepEqual(
            view.calls.map((call) => call.action),
            ['setValue', 'press', 'dismiss']
        );
        assert.equal(view.calls[1].value, 'alex@example.com');
        assert.equal(view.value, 'reader@example.com');
        assert.equal(view.primitive.api.isOpen(), true);
    } finally {
        view.primitive.destroy();
    }
});

test('stopping inside an action restores state even when its change commits after abort', async () => {
    for (const abortAt of ['input', 'press', 'dismiss']) {
        const view = fixture({ newsletter: true, abortAt });
        try {
            await view.run();
            assert.equal(view.value, 'reader@example.com');
            assert.equal(view.primitive.api.isOpen(), true);
            assert.equal(view.destroyed, true);
        } finally {
            view.primitive.destroy();
        }
    }
});

test('a banner closed by the user stays closed when the preview runs', async () => {
    const view = fixture({ closed: true });
    try {
        await view.run();
        assert.equal(view.primitive.api.isOpen(), false);
        assert.equal(view.calls.length, 0);
    } finally {
        view.primitive.destroy();
    }
});
