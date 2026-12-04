import { initFlowbite } from 'flowbite';
import { Editor } from '@tiptap/core';
import StarterKit from '@tiptap/starter-kit';
import Link from '@tiptap/extension-link';
// Generated from content/plugins/wysiwyg.md; retains the original plugin configuration.
export async function initializeFlowbitePlugin({
    connect,
    preview = false,
} = {}) {
    initFlowbite();
    let instance;
    const pending = [];
    const capture = (value) => {
        instance = value;
        connect?.(value);
        return value;
    };

    if (document.getElementById('wysiwyg-links-example')) {
        // tip tap editor setup
        const editor = capture(
            new Editor({
                element: document.querySelector('#wysiwyg-links-example'),
                extensions: [
                    StarterKit,
                    Link.configure({
                        openOnClick: false,
                        autolink: true,
                        defaultProtocol: 'https',
                    }),
                ],
                content:
                    '<p>Flowbite is an <strong>open-source library of UI components</strong> based on the utility-first Tailwind CSS framework featuring dark mode support, a Figma design system, and more.</p><p>It includes all of the commonly used components that a website requires, such as buttons, dropdowns, navigation bars, modals, datepickers, advanced charts and the list goes on.</p><p>Here is an example of a button component:</p><code>&#x3C;button type=&#x22;button&#x22; class=&#x22;text-white bg-blue-700 hover:bg-blue-800 focus:ring-4 focus:ring-blue-300 font-medium rounded-base text-sm px-5 py-2.5 me-2 mb-2 dark:bg-blue-600 dark:hover:bg-blue-700 focus:outline-none dark:focus:ring-blue-800&#x22;&#x3E;Default&#x3C;/button&#x3E;</code><p>Learn more about all components from the <a href="https://flowbite.com/docs/getting-started/introduction/">Flowbite Docs</a>.</p>',
                editorProps: {
                    attributes: {
                        class: 'format lg:format-lg dark:format-invert focus:outline-none format-blue max-w-none',
                    },
                },
            })
        );

        // set up custom event listeners for the buttons
        document
            .getElementById('toggleLinkButton')
            .addEventListener('click', () => {
                const url = window.prompt(
                    'Enter image URL:',
                    'https://flowbite.com'
                );
                editor
                    .chain()
                    .focus()
                    .toggleLink({
                        href: url,
                    })
                    .run();
            });
        document
            .getElementById('removeLinkButton')
            .addEventListener('click', () => {
                editor.chain().focus().unsetLink().run();
            });
    }
    await Promise.all(pending);
    if (!instance) throw new Error('The wysiwyg example could not initialize.');
    return instance;
}
