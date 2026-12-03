import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import ts from 'typescript';
import { withSource } from '@ui-sdk/web/observe';

// Exercise the real SDK primitive in Node without requiring a browser.
const source = await readFile(
    new URL('../assets/agentic/badge/badge.ts', import.meta.url),
    'utf8'
);
const compiled = ts
    .transpileModule(source, {
        compilerOptions: {
            target: ts.ScriptTarget.ES2022,
            module: ts.ModuleKind.ES2022,
        },
    })
    .outputText.replace(
        /from '(@ui-sdk\/(?:core|web))'/g,
        (_, name) => `from '${import.meta.resolve(name)}'`
    );
const { flowbiteBadge, flowbiteDismissibleBadge } = await import(
    `data:text/javascript;base64,${Buffer.from(compiled).toString('base64')}`
);

test('reading a static badge cannot dismiss it', () => {
    const changes = [];
    const badge = flowbiteBadge({
        id: 'label',
        onOpenChange: (...args) => changes.push(args),
    });
    try {
        withSource('agent', () => badge.api.dismiss());
        assert.equal(badge.api.isOpen(), true);
        assert.deepEqual(changes, []);
    } finally {
        badge.destroy();
    }
});

test('dismissal records its source and restores the original open state', () => {
    const changes = [];
    const badge = flowbiteDismissibleBadge({
        id: 'chip',
        onOpenChange: (open, { reason, source }) =>
            changes.push({ open, reason, source }),
    });
    try {
        withSource('agent', () => badge.api.dismiss());
        assert.equal(badge.api.isOpen(), false);
        assert.equal(
            flowbiteDismissibleBadge.slots.root.present(badge.get()),
            false
        );
        badge.api.dismiss();
        assert.equal(changes.length, 1, 'closed chips do not dismiss twice');
        badge.api.restore();
        assert.equal(badge.api.isOpen(), true);
        assert.deepEqual(changes, [
            { open: false, reason: 'remove-press', source: 'agent' },
            { open: true, reason: 'reset', source: 'programmatic' },
        ]);
    } finally {
        badge.destroy();
    }
});

test('an application can cancel an agent dismissal', () => {
    const badge = flowbiteDismissibleBadge({
        id: 'protected-chip',
        onOpenChange: (open, details) => {
            if (!open) details.cancel();
        },
    });
    try {
        withSource('agent', () => badge.api.dismiss());
        assert.equal(badge.api.isOpen(), true);
        assert.equal(
            flowbiteDismissibleBadge.slots.root.present(badge.get()),
            true
        );
    } finally {
        badge.destroy();
    }
});

test('controlled chips wait for the application to update open', () => {
    const changes = [];
    const options = {
        id: 'controlled-chip',
        open: true,
        onOpenChange: (open) => changes.push(open),
    };
    const badge = flowbiteDismissibleBadge(options);
    try {
        badge.api.dismiss();
        assert.equal(badge.api.isOpen(), true);
        assert.deepEqual(changes, [false]);
        badge.setOptions({ ...options, open: false });
        assert.equal(badge.api.isOpen(), false);
        badge.api.restore();
        assert.equal(badge.api.isOpen(), false);
        assert.deepEqual(changes, [false, true]);
        badge.setOptions(options);
        assert.equal(badge.api.isOpen(), true);
    } finally {
        badge.destroy();
    }
});

test('an initially closed chip stays closed until restored', () => {
    const badge = flowbiteDismissibleBadge({
        id: 'closed-chip',
        defaultOpen: false,
    });
    try {
        assert.equal(badge.api.isOpen(), false);
        badge.api.restore();
        assert.equal(badge.api.isOpen(), true);
    } finally {
        badge.destroy();
    }
});

test('the native remove control uses the same cancelable action', () => {
    let detail;
    const badge = flowbiteDismissibleBadge({
        id: 'manual-chip',
        onOpenChange: (_, next) => {
            detail = next;
            next.cancel();
        },
    });
    try {
        const event = new Event('click', { cancelable: true });
        flowbiteDismissibleBadge.slots.dismiss.press({ api: badge.api }, event);
        assert.equal(detail.event, event);
        assert.equal(detail.reason, 'remove-press');
        assert.equal(badge.api.isOpen(), true);
    } finally {
        badge.destroy();
    }
});
