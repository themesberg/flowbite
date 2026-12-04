import { definePrimitive, dispatch } from '@ui-sdk/core';
import { createParts } from '@ui-sdk/web';

// Tiptap continues to own the editor, its schema, selection, and history.
export const flowbiteEditor = definePrimitive({
    name: 'flowbite-editor',
    options: { onAction: 'callback' },
    state: () => ({ value: { ready: false } }),
    api: (context) => {
        let editor,
            root,
            disconnect = () => {};
        const allowed = [
            'toggleBold',
            'toggleItalic',
            'toggleUnderline',
            'toggleStrike',
            'toggleCode',
            'toggleCodeBlock',
            'toggleBulletList',
            'toggleOrderedList',
            'toggleBlockquote',
            'toggleHighlight',
            'toggleSubscript',
            'toggleSuperscript',
            'setParagraph',
            'setHeading',
            'setTextAlign',
            'setLink',
            'unsetLink',
            'setImage',
            'setYoutubeVideo',
            'insertTable',
            'addColumnBefore',
            'addColumnAfter',
            'deleteColumn',
            'addRowBefore',
            'addRowAfter',
            'deleteRow',
            'deleteTable',
            'mergeCells',
            'splitCell',
            'toggleHeaderColumn',
            'toggleHeaderRow',
            'toggleHeaderCell',
            'setCellAttribute',
            'setFontFamily',
            'unsetFontFamily',
            'setColor',
            'unsetColor',
            'setFontSize',
            'unsetFontSize',
            'undo',
            'redo',
        ];
        const controls = () =>
            [...root.querySelectorAll('button[data-plugin-control]')].map(
                (button) => ({
                    id: button.dataset.pluginControl,
                    label:
                        button.getAttribute('aria-label') ||
                        button.textContent.replace(/\s+/g, ' ').trim(),
                    disabled:
                        button.disabled || !!button.closest('[hidden],.hidden'),
                })
            );
        const sync = () => {
            if (!editor || editor.isDestroyed) return;
            context.store.set({
                value: {
                    ready: true,
                    text: editor.getText(),
                    html: editor.getHTML(),
                    document: editor.getJSON(),
                    editable: editor.isEditable,
                    selection: {
                        from: editor.state.selection.from,
                        to: editor.state.selection.to,
                    },
                    commands: allowed.filter(
                        (name) => typeof editor.commands[name] === 'function'
                    ),
                    active: [
                        'bold',
                        'italic',
                        'underline',
                        'strike',
                        'code',
                        'heading',
                        'bulletList',
                        'orderedList',
                        'blockquote',
                        'link',
                        'table',
                    ].filter((name) => editor.isActive(name)),
                    controls: controls(),
                },
            });
        };
        const change = (action, args, apply) => {
            if (!editor || editor.isDestroyed)
                throw new Error('Connect a mounted Tiptap editor first.');
            if (!editor.isEditable && action !== 'selectText')
                throw new Error('The editor is read-only.');
            if (
                dispatch(
                    context,
                    'onAction',
                    { action, args },
                    { reason: action }
                )
            )
                return;
            if (apply() === false)
                throw new Error(
                    'This command is unavailable for the current selection.'
                );
            sync();
        };
        return {
            sync,
            connect: (instance) => {
                disconnect();
                editor = instance;
                editor.on('transaction', sync);
                editor.on('update', sync);
                disconnect = () => {
                    editor.off('transaction', sync);
                    editor.off('update', sync);
                };
                sync();
            },
            selectText: (from, to = from) => {
                if (
                    !editor ||
                    !Number.isInteger(from) ||
                    !Number.isInteger(to) ||
                    from < 0 ||
                    to < from ||
                    to > editor.state.doc.content.size
                )
                    throw new Error('Choose a valid document range.');
                change('selectText', [from, to], () =>
                    editor.commands.setTextSelection({ from, to })
                );
            },
            insertText: (text) => {
                if (typeof text !== 'string' || !text.length)
                    throw new Error('Provide nonempty plain text.');
                change('insertText', [text], () =>
                    editor.commands.insertContent({ type: 'text', text })
                );
            },
            format: (command, ...args) => {
                if (
                    !allowed.includes(command) ||
                    typeof editor?.commands[command] !== 'function'
                )
                    throw new Error(
                        'Choose a command from the editor snapshot.'
                    );
                change('format', [command, ...args], () =>
                    editor.commands[command](...args)
                );
            },
            activate: (id) => {
                const button = root.querySelector(
                    `[data-plugin-control="${CSS.escape(String(id))}"]`
                );
                if (
                    !button ||
                    button.localName !== 'button' ||
                    button.disabled ||
                    button.closest('[hidden],.hidden')
                )
                    throw new Error('Choose an enabled toolbar button.');
                button.click();
                sync();
            },
            bind: (element) => {
                root = element;
                if (editor) {
                    editor.on('transaction', sync);
                    editor.on('update', sync);
                    sync();
                }
                const click = (event) => {
                    const button = event.target.closest(
                        'button[data-plugin-control]'
                    );
                    if (!button || !root.contains(button)) return;
                    if (
                        dispatch(
                            context,
                            'onAction',
                            {
                                action: 'activate',
                                args: [button.dataset.pluginControl],
                            },
                            { reason: 'toolbar-press', event }
                        )
                    ) {
                        event.preventDefault();
                        event.stopImmediatePropagation();
                    }
                };
                root.addEventListener('click', click, true);
                const observer = new MutationObserver(sync);
                observer.observe(root, {
                    subtree: true,
                    attributes: true,
                    attributeFilter: [
                        'class',
                        'disabled',
                        'hidden',
                        'aria-label',
                    ],
                });
                return () => {
                    disconnect();
                    observer.disconnect();
                    root.removeEventListener('click', click, true);
                };
            },
        };
    },
    slots: (slot) => ({
        root: slot({ bind: (element, part) => part.api.bind(element) }),
    }),
    agent: { actions: ['selectText', 'insertText', 'format', 'activate'] },
});
createParts(flowbiteEditor, {
    root: {
        tag: 'flowbite-editor',
        display: 'contents',
        target: (element) => element.firstElementChild,
        api: [
            'connect',
            'sync',
            'selectText',
            'insertText',
            'format',
            'activate',
        ],
    },
});
