---
layout: docs
title: UI SDK Components - Flowbite
description: Learn how to integrate UI SDK with Tailwind CSS and Flowbite to build interactive components that people and AI agents can use
group: getting-started
toc: true

previous: Changelog
previousLink: getting-started/changelog/
next: MCP UI
nextLink: getting-started/mcp-ui/
---

[UI SDK](https://ui-sdk.dev/) is a library of UI behaviors and unstyled components with support for keyboard navigation, focus management, and agent interactions. AI agents can read the state of a component and use its available actions, such as opening an accordion, filling a field, or pressing a button.

Use UI SDK together with Flowbite to build interfaces that keep Flowbite's design and Tailwind CSS classes while making their interactions available to agents. This guide uses the Web Components package so you can work with HTML and JavaScript in your existing project.

## Introduction

Make sure that you have [Node.js](https://nodejs.org/) and a JavaScript bundler such as Vite installed. Follow the [Flowbite quickstart guide]({{< ref "getting-started/quickstart" >}}) to set up Tailwind CSS and Flowbite before continuing.

The examples below use UI SDK version `0.1.0-beta.17`.

## Install UI SDK

Install the Web Components package and its core dependency using NPM:

{{< code lang="bash" >}}
npm install @ui-sdk/web@0.1.0-beta.17 @ui-sdk/core@0.1.0-beta.17
{{< /code >}}

The `@ui-sdk/web` package registers custom elements such as `ui-button` and `ui-accordion`. The `@ui-sdk/core` package provides their behaviors and the APIs used to build custom components.

## Configure Tailwind CSS

Add the `ui-sdk` layer before the Tailwind import in your main CSS file. This allows Flowbite's utility classes to control the appearance of the components.

{{< code lang="css" file="src/style.css" icon="file" >}}
@layer ui-sdk;

@import "tailwindcss";
@import "flowbite/src/themes/default";

@plugin "flowbite/plugin";
@source "../node_modules/flowbite";

@custom-variant dark (&:where(.dark, .dark *));
{{< /code >}}

You can use the same theme variables, colors, and utility classes as the other Flowbite components. Check out the [theming guide]({{< ref "customize/theming" >}}) to learn how to customize them.

## Create the agent bridge

Create an `agent.js` file to initialize the bridge and expose the methods that your agent can call:

{{< code lang="javascript" file="src/agent.js" icon="file" >}}
import { createAgent, agentTools } from "@ui-sdk/web/agent";

const agent = createAgent();

export const tools = {
    snapshot: () => agent.snapshot(),
    query: (options) => agent.query(options),
    act: (request) => agent.act(request),
};

export { agentTools };
{{< /code >}}

The `snapshot` method reads the components on the page, including their labels, state, and actions. Use `query` to find a component or its choices, and `act` to perform an action. The `agentTools` export provides the tool descriptions and JSON schemas for your agent runtime.

## Add a Flowbite component

Wrap a native button with `ui-button` and apply the Flowbite classes to the button. The visible text gives the component an accessible name that an agent can use.

Add the following markup inside your page's body:

{{< code lang="html" file="index.html" icon="file" >}}
<ui-button id="save-changes">
    <button
        type="button"
        class="text-white bg-brand hover:bg-brand-strong box-border border border-transparent focus:ring-4 focus:ring-brand-medium shadow-xs font-medium leading-5 rounded-base text-sm px-4 py-2.5 focus:outline-none"
    >
        Save changes
    </button>
</ui-button>

<p id="save-feedback" role="status" class="mt-3 text-sm text-body"></p>

<script type="module" src="/src/main.js"></script>
{{< /code >}}

Import the agent bridge before the component entry in your JavaScript file. Importing `@ui-sdk/web/button` registers the button element. Listen for its `action` event to run your application logic:

{{< code lang="javascript" file="src/main.js" icon="file" >}}
import "./style.css";
import "./agent.js";
import "@ui-sdk/web/button";

const button = document.getElementById("save-changes");
const feedback = document.getElementById("save-feedback");

button.addEventListener("action", () => {
    feedback.textContent = "Changes saved.";
});
{{< /code >}}

The same handler runs when a person presses the button or an agent calls its `press` action. Replace the feedback message with your application's save logic.

## Connect your agent

Register the definitions from `agentTools` with your agent runtime. Route each tool call to the matching method in `tools` and return its result. These handlers run in the browser where the components are mounted.

For example, after the page has loaded, an agent can find the button and press it using the following calls:

{{< code lang="javascript" file="Agent tool calls" icon="file" >}}
await tools.query({ text: "Save changes", kind: "button" });

await tools.act({
    steps: [{ ref: "Save changes", action: "press" }],
});
{{< /code >}}

Give each component a clear, unique accessible name. Use the actions returned by the snapshot to determine which interactions it supports. The [UI SDK agent documentation](https://ui-sdk.dev/docs/agents) explains how to connect tool calls to your model and handle application events.

## Flowbite components

The following component pages include UI SDK integrations:

<div class="relative my-10 overflow-x-auto shadow-xs rounded-base border border-default">
    <table class="w-full text-sm text-left rtl:text-right text-body">
        <thead class="bg-neutral-secondary-soft text-heading">
            <tr class="text-xs font-medium uppercase">
                <th scope="col" class="px-6 py-3">Component</th>
                <th scope="col" class="px-6 py-3">Agent interactions</th>
            </tr>
        </thead>
        <tbody>
            <tr class="border-b bg-neutral-primary border-default">
                <th scope="row" class="px-6 py-4 font-medium whitespace-nowrap">
                    <a href="{{< ref "components/accordion" >}}" class="text-fg-brand hover:underline">Accordion</a>
                </th>
                <td class="px-6 py-4">Read questions and open or close answers</td>
            </tr>
            <tr class="border-b bg-neutral-primary border-default">
                <th scope="row" class="px-6 py-4 font-medium whitespace-nowrap">
                    <a href="{{< ref "components/alerts" >}}" class="text-fg-brand hover:underline">Alerts</a>
                </th>
                <td class="px-6 py-4">Read messages and dismiss supported alerts</td>
            </tr>
            <tr class="border-b bg-neutral-primary border-default">
                <th scope="row" class="px-6 py-4 font-medium whitespace-nowrap">
                    <a href="{{< ref "components/avatar" >}}" class="text-fg-brand hover:underline">Avatar</a>
                </th>
                <td class="px-6 py-4">Read profiles and use tooltips or menus</td>
            </tr>
            <tr class="border-b bg-neutral-primary border-default">
                <th scope="row" class="px-6 py-4 font-medium whitespace-nowrap">
                    <a href="{{< ref "components/badge" >}}" class="text-fg-brand hover:underline">Badge</a>
                </th>
                <td class="px-6 py-4">Read labels and counts, press links, and dismiss chips</td>
            </tr>
            <tr class="border-b bg-neutral-primary border-default">
                <th scope="row" class="px-6 py-4 font-medium whitespace-nowrap">
                    <a href="{{< ref "components/banner" >}}" class="text-fg-brand hover:underline">Banner</a>
                </th>
                <td class="px-6 py-4">Read announcements, use CTA buttons, fill the newsletter form, and dismiss banners</td>
            </tr>
            <tr class="border-b bg-neutral-primary border-default">
                <th scope="row" class="px-6 py-4 font-medium whitespace-nowrap">
                    <a href="{{< ref "components/bottom-navigation" >}}" class="text-fg-brand hover:underline">Bottom Navigation</a>
                </th>
                <td class="px-6 py-4">Select navigation items, change pages and filters, and use meeting or video controls</td>
            </tr>
            <tr class="border-b bg-neutral-primary border-default">
                <th scope="row" class="px-6 py-4 font-medium whitespace-nowrap">
                    <a href="{{< ref "components/breadcrumb" >}}" class="text-fg-brand hover:underline">Breadcrumb</a>
                </th>
                <td class="px-6 py-4">Read the page hierarchy, select links, and use breadcrumb menus and navigation buttons</td>
            </tr>
            <tr class="border-b bg-neutral-primary border-default">
                <th scope="row" class="px-6 py-4 font-medium whitespace-nowrap">
                    <a href="{{< ref "components/buttons" >}}" class="text-fg-brand hover:underline">Buttons</a>
                </th>
                <td class="px-6 py-4">Read labels and availability, and press enabled buttons</td>
            </tr>
            <tr class="border-b bg-neutral-primary border-default">
                <th scope="row" class="px-6 py-4 font-medium whitespace-nowrap">
                    <a href="{{< ref "components/button-group" >}}" class="text-fg-brand hover:underline">Button Group</a>
                </th>
                <td class="px-6 py-4">Press grouped controls and links, show tooltips, and choose dropdown commands</td>
            </tr>
            <tr class="border-b bg-neutral-primary border-default">
                <th scope="row" class="px-6 py-4 font-medium whitespace-nowrap">
                    <a href="{{< ref "components/card" >}}" class="text-fg-brand hover:underline">Card</a>
                </th>
                <td class="px-6 py-4">Read card content, use buttons and menus, fill forms, and switch tabs and FAQ answers</td>
            </tr>
            <tr class="border-b bg-neutral-primary border-default">
                <th scope="row" class="px-6 py-4 font-medium whitespace-nowrap">
                    <a href="{{< ref "components/carousel" >}}" class="text-fg-brand hover:underline">Carousel</a>
                </th>
                <td class="px-6 py-4">Read the current slide, move between slides, and control automatic playback</td>
            </tr>
            <tr class="border-b bg-neutral-primary border-default">
                <th scope="row" class="px-6 py-4 font-medium whitespace-nowrap">
                    <a href="{{< ref "components/chat-bubble" >}}" class="text-fg-brand hover:underline">Chat Bubble</a>
                </th>
                <td class="px-6 py-4">Read messages and attachments, use message menus, toggle voice note controls, and select shared links</td>
            </tr>
            <tr class="border-b bg-neutral-primary border-default">
                <th scope="row" class="px-6 py-4 font-medium whitespace-nowrap">
                    <a href="{{< ref "components/clipboard" >}}" class="text-fg-brand hover:underline">Clipboard</a>
                </th>
                <td class="px-6 py-4">Read copyable sources, press copy buttons, and use the sharing dialog</td>
            </tr>
            <tr class="border-b bg-neutral-primary border-default">
                <th scope="row" class="px-6 py-4 font-medium whitespace-nowrap">
                    <a href="{{< ref "components/datepicker" >}}" class="text-fg-brand hover:underline">Datepicker</a>
                </th>
                <td class="px-6 py-4">Browse months, select dates and ranges, clear selections, and set a time</td>
            </tr>
            <tr class="border-b bg-neutral-primary border-default">
                <th scope="row" class="px-6 py-4 font-medium whitespace-nowrap">
                    <a href="{{< ref "components/device-mockups" >}}" class="text-fg-brand hover:underline">Device Mockups</a>
                </th>
                <td class="px-6 py-4">Read device names and screen descriptions</td>
            </tr>
            <tr class="border-b bg-neutral-primary border-default">
                <th scope="row" class="px-6 py-4 font-medium whitespace-nowrap">
                    <a href="{{< ref "components/drawer" >}}" class="text-fg-brand hover:underline">Drawer</a>
                </th>
                <td class="px-6 py-4">Open and close drawers, use navigation, fill forms, and expand the swipeable edge</td>
            </tr>
            <tr class="border-b bg-neutral-primary border-default">
                <th scope="row" class="px-6 py-4 font-medium whitespace-nowrap">
                    <a href="{{< ref "components/dropdowns" >}}" class="text-fg-brand hover:underline">Dropdown</a>
                </th>
                <td class="px-6 py-4">Open menus, select items, change options, search users, and select date ranges</td>
            </tr>
            <tr class="border-b bg-neutral-primary border-default">
                <th scope="row" class="px-6 py-4 font-medium whitespace-nowrap">
                    <a href="{{< ref "components/footer" >}}" class="text-fg-brand hover:underline">Footer</a>
                </th>
                <td class="px-6 py-4">Read copyright notices and navigation groups, and select website or social links</td>
            </tr>
            <tr class="border-b bg-neutral-primary border-default">
                <th scope="row" class="px-6 py-4 font-medium whitespace-nowrap">
                    <a href="{{< ref "components/forms" >}}" class="text-fg-brand hover:underline">Forms</a>
                </th>
                <td class="px-6 py-4">Read fields, enter text, select options, change checkboxes and switches, and submit forms</td>
            </tr>
            <tr class="border-b bg-neutral-primary border-default">
                <th scope="row" class="px-6 py-4 font-medium whitespace-nowrap">
                    <a href="{{< ref "forms/input-field" >}}" class="text-fg-brand hover:underline">Input Field</a>
                </th>
                <td class="px-6 py-4">Read labels and validation messages, fill input fields, and use search and category menus</td>
            </tr>
            <tr class="border-b bg-neutral-primary border-default">
                <th scope="row" class="px-6 py-4 font-medium whitespace-nowrap">
                    <a href="{{< ref "forms/file-input" >}}" class="text-fg-brand hover:underline">File Input</a>
                </th>
                <td class="px-6 py-4">Read selected file metadata and clear file selections</td>
            </tr>
            <tr class="border-b bg-neutral-primary border-default">
                <th scope="row" class="px-6 py-4 font-medium whitespace-nowrap">
                    <a href="{{< ref "forms/search-input" >}}" class="text-fg-brand hover:underline">Search Input</a>
                </th>
                <td class="px-6 py-4">Enter queries and use category and location menus</td>
            </tr>
            <tr class="border-b bg-neutral-primary border-default">
                <th scope="row" class="px-6 py-4 font-medium whitespace-nowrap">
                    <a href="{{< ref "forms/number-input" >}}" class="text-fg-brand hover:underline">Number Input</a>
                </th>
                <td class="px-6 py-4">Edit values, use counters, and select currencies</td>
            </tr>
            <tr class="border-b bg-neutral-primary border-default">
                <th scope="row" class="px-6 py-4 font-medium whitespace-nowrap">
                    <a href="{{< ref "forms/phone-input" >}}" class="text-fg-brand hover:underline">Phone Input</a>
                </th>
                <td class="px-6 py-4">Enter phone numbers and select country codes</td>
            </tr>
            <tr class="border-b bg-neutral-primary border-default">
                <th scope="row" class="px-6 py-4 font-medium whitespace-nowrap">
                    <a href="{{< ref "forms/select" >}}" class="text-fg-brand hover:underline">Select</a>
                </th>
                <td class="px-6 py-4">Choose single or multiple options</td>
            </tr>
            <tr class="border-b bg-neutral-primary border-default">
                <th scope="row" class="px-6 py-4 font-medium whitespace-nowrap">
                    <a href="{{< ref "forms/textarea" >}}" class="text-fg-brand hover:underline">Textarea</a>
                </th>
                <td class="px-6 py-4">Write messages, comments, and longer text</td>
            </tr>
            <tr class="border-b bg-neutral-primary border-default">
                <th scope="row" class="px-6 py-4 font-medium whitespace-nowrap">
                    <a href="{{< ref "forms/timepicker" >}}" class="text-fg-brand hover:underline">Timepicker</a>
                </th>
                <td class="px-6 py-4">Choose times, appointment slots, and scheduling options</td>
            </tr>
            <tr class="border-b bg-neutral-primary border-default">
                <th scope="row" class="px-6 py-4 font-medium whitespace-nowrap">
                    <a href="{{< ref "forms/checkbox" >}}" class="text-fg-brand hover:underline">Checkbox</a>
                </th>
                <td class="px-6 py-4">Select and clear checkbox choices</td>
            </tr>
            <tr class="border-b bg-neutral-primary border-default">
                <th scope="row" class="px-6 py-4 font-medium whitespace-nowrap">
                    <a href="{{< ref "forms/radio" >}}" class="text-fg-brand hover:underline">Radio</a>
                </th>
                <td class="px-6 py-4">Choose an option from a radio group</td>
            </tr>
            <tr class="border-b bg-neutral-primary border-default">
                <th scope="row" class="px-6 py-4 font-medium whitespace-nowrap">
                    <a href="{{< ref "forms/toggle" >}}" class="text-fg-brand hover:underline">Toggle</a>
                </th>
                <td class="px-6 py-4">Read settings and switch them on or off</td>
            </tr>
            <tr class="border-b bg-neutral-primary border-default">
                <th scope="row" class="px-6 py-4 font-medium whitespace-nowrap">
                    <a href="{{< ref "forms/range" >}}" class="text-fg-brand hover:underline">Range</a>
                </th>
                <td class="px-6 py-4">Read limits and adjust slider values</td>
            </tr>
            <tr class="border-b bg-neutral-primary border-default">
                <th scope="row" class="px-6 py-4 font-medium whitespace-nowrap">
                    <a href="{{< ref "forms/floating-label" >}}" class="text-fg-brand hover:underline">Floating Label</a>
                </th>
                <td class="px-6 py-4">Fill fields while keeping floating labels and validation styles</td>
            </tr>
            <tr class="border-b bg-neutral-primary border-default">
                <th scope="row" class="px-6 py-4 font-medium whitespace-nowrap">
                    <a href="{{< ref "components/gallery" >}}" class="text-fg-brand hover:underline">Gallery</a>
                </th>
                <td class="px-6 py-4">Read image descriptions, navigate sliders, and filter images by category</td>
            </tr>
            <tr class="border-b bg-neutral-primary border-default">
                <th scope="row" class="px-6 py-4 font-medium whitespace-nowrap">
                    <a href="{{< ref "components/indicators" >}}" class="text-fg-brand hover:underline">Indicators</a>
                </th>
                <td class="px-6 py-4">Read counts, status, loading messages, and step progress, and press the Messages button</td>
            </tr>
            <tr class="border-b bg-neutral-primary border-default">
                <th scope="row" class="px-6 py-4 font-medium whitespace-nowrap">
                    <a href="{{< ref "components/jumbotron" >}}" class="text-fg-brand hover:underline">Jumbotron</a>
                </th>
                <td class="px-6 py-4">Read hero content, select calls to action, and fill sign-in and search forms</td>
            </tr>
            <tr class="border-b bg-neutral-primary border-default">
                <th scope="row" class="px-6 py-4 font-medium whitespace-nowrap">
                    <a href="{{< ref "components/kbd" >}}" class="text-fg-brand hover:underline">KBD (Keyboard)</a>
                </th>
                <td class="px-6 py-4">Read key names and shortcut instructions in text and tables</td>
            </tr>
            <tr class="border-b bg-neutral-primary border-default">
                <th scope="row" class="px-6 py-4 font-medium whitespace-nowrap">
                    <a href="{{< ref "components/list-group" >}}" class="text-fg-brand hover:underline">List group</a>
                </th>
                <td class="px-6 py-4">Read rows, feature availability, and statistics, select links and buttons, and show user tooltips</td>
            </tr>
            <tr class="border-b bg-neutral-primary border-default">
                <th scope="row" class="px-6 py-4 font-medium whitespace-nowrap">
                    <a href="{{< ref "components/mega-menu" >}}" class="text-fg-brand hover:underline">Mega menu</a>
                </th>
                <td class="px-6 py-4">Open mobile navigation and mega menus, read destinations, and select links or calls to action</td>
            </tr>
            <tr class="border-b bg-neutral-primary border-default">
                <th scope="row" class="px-6 py-4 font-medium whitespace-nowrap">
                    <a href="{{< ref "components/modal" >}}" class="text-fg-brand hover:underline">Modal</a>
                </th>
                <td class="px-6 py-4">Open dialogs, read content, fill forms, select choices, and use modal actions</td>
            </tr>
            <tr class="border-b bg-neutral-primary border-default">
                <th scope="row" class="px-6 py-4 font-medium whitespace-nowrap">
                    <a href="{{< ref "components/navbar" >}}" class="text-fg-brand hover:underline">Navbar</a>
                </th>
                <td class="px-6 py-4">Read navigation links, open mobile and nested menus, select destinations, and enter search queries</td>
            </tr>
            <tr class="border-b bg-neutral-primary border-default">
                <th scope="row" class="px-6 py-4 font-medium whitespace-nowrap">
                    <a href="{{< ref "components/pagination" >}}" class="text-fg-brand hover:underline">Pagination</a>
                </th>
                <td class="px-6 py-4">Read the current page, navigate pages, change the page size, and enter a page number</td>
            </tr>
            <tr class="border-b bg-neutral-primary border-default">
                <th scope="row" class="px-6 py-4 font-medium whitespace-nowrap">
                    <a href="{{< ref "components/popover" >}}" class="text-fg-brand hover:underline">Popover</a>
                </th>
                <td class="px-6 py-4">Open contextual content, read profiles and requirements, and use links, buttons, and nested menus</td>
            </tr>
            <tr class="border-b bg-neutral-primary border-default">
                <th scope="row" class="px-6 py-4 font-medium whitespace-nowrap">
                    <a href="{{< ref "components/progress" >}}" class="text-fg-brand hover:underline">Progress</a>
                </th>
                <td class="px-6 py-4">Read a task's current value, percentage, and completion state</td>
            </tr>
            <tr class="border-b bg-neutral-primary border-default">
                <th scope="row" class="px-6 py-4 font-medium whitespace-nowrap">
                    <a href="{{< ref "components/rating" >}}" class="text-fg-brand hover:underline">Rating</a>
                </th>
                <td class="px-6 py-4">Read scores, reviews, and category breakdowns, follow review links, and use feedback buttons</td>
            </tr>
            <tr class="border-b bg-neutral-primary border-default">
                <th scope="row" class="px-6 py-4 font-medium whitespace-nowrap">
                    <a href="{{< ref "components/sidebar" >}}" class="text-fg-brand hover:underline">Sidebar</a>
                </th>
                <td class="px-6 py-4">Open navigation, expand nested menus, select links, use the user menu, and dismiss notices</td>
            </tr>
            <tr class="border-b bg-neutral-primary border-default">
                <th scope="row" class="px-6 py-4 font-medium whitespace-nowrap">
                    <a href="{{< ref "components/skeleton" >}}" class="text-fg-brand hover:underline">Skeleton</a>
                </th>
                <td class="px-6 py-4">Identify loading regions and read their current loading messages</td>
            </tr>
            <tr class="border-b bg-neutral-primary border-default">
                <th scope="row" class="px-6 py-4 font-medium whitespace-nowrap">
                    <a href="{{< ref "components/speed-dial" >}}" class="text-fg-brand hover:underline">Speed Dial</a>
                </th>
                <td class="px-6 py-4">Open action menus, read available commands, and activate buttons and links</td>
            </tr>
            <tr class="border-b bg-neutral-primary border-default">
                <th scope="row" class="px-6 py-4 font-medium whitespace-nowrap">
                    <a href="{{< ref "components/spinner" >}}" class="text-fg-brand hover:underline">Spinner</a>
                </th>
                <td class="px-6 py-4">Identify loading indicators and read their current status messages</td>
            </tr>
            <tr class="border-b bg-neutral-primary border-default">
                <th scope="row" class="px-6 py-4 font-medium whitespace-nowrap">
                    <a href="{{< ref "components/stepper" >}}" class="text-fg-brand hover:underline">Stepper</a>
                </th>
                <td class="px-6 py-4">Read step progress and descriptions, enter form values, and use the next step button</td>
            </tr>
            <tr class="border-b bg-neutral-primary border-default">
                <th scope="row" class="px-6 py-4 font-medium whitespace-nowrap">
                    <a href="{{< ref "components/tables" >}}" class="text-fg-brand hover:underline">Tables</a>
                </th>
                <td class="px-6 py-4">Read table data, search and sort rows, select records, change quantities, and use menus and editing forms</td>
            </tr>
            <tr class="border-b bg-neutral-primary border-default">
                <th scope="row" class="px-6 py-4 font-medium whitespace-nowrap">
                    <a href="{{< ref "components/tabs" >}}" class="text-fg-brand hover:underline">Tabs</a>
                </th>
                <td class="px-6 py-4">Read tab names, select enabled tabs, follow navigation links, and access the selected panel</td>
            </tr>
            <tr class="border-b bg-neutral-primary border-default">
                <th scope="row" class="px-6 py-4 font-medium whitespace-nowrap">
                    <a href="{{< ref "components/timeline" >}}" class="text-fg-brand hover:underline">Timeline</a>
                </th>
                <td class="px-6 py-4">Read dated events, descriptions, and tags, follow links, and use event actions</td>
            </tr>
            <tr class="border-b bg-neutral-primary border-default">
                <th scope="row" class="px-6 py-4 font-medium whitespace-nowrap">
                    <a href="{{< ref "components/toast" >}}" class="text-fg-brand hover:underline">Toast</a>
                </th>
                <td class="px-6 py-4">Read notifications and upload progress, use action buttons, and dismiss supported toasts</td>
            </tr>
            <tr class="border-b bg-neutral-primary border-default">
                <th scope="row" class="px-6 py-4 font-medium whitespace-nowrap">
                    <a href="{{< ref "components/tooltips" >}}" class="text-fg-brand hover:underline">Tooltip</a>
                </th>
                <td class="px-6 py-4">Identify tooltip triggers, show or hide hints, and read their text and placement</td>
            </tr>
            <tr class="border-b bg-neutral-primary border-default">
                <th scope="row" class="px-6 py-4 font-medium whitespace-nowrap">
                    <a href="{{< ref "components/typography" >}}" class="text-fg-brand hover:underline">Typography</a>
                </th>
                <td class="px-6 py-4">Read article headings, paragraphs, and lists, and follow links</td>
            </tr>
            <tr class="border-b bg-neutral-primary border-default">
                <th scope="row" class="px-6 py-4 font-medium whitespace-nowrap">
                    <a href="{{< ref "components/qr-code" >}}" class="text-fg-brand hover:underline">QR Code</a>
                </th>
                <td class="px-6 py-4">Read encoded values and statuses, copy values, follow links, and request refreshed codes</td>
            </tr>
            <tr class="bg-neutral-primary">
                <th scope="row" class="px-6 py-4 font-medium whitespace-nowrap">
                    <a href="{{< ref "components/video" >}}" class="text-fg-brand hover:underline">Video</a>
                </th>
                <td class="px-6 py-4">Read playback information, play and pause videos, seek, and change audio settings and playback speed</td>
            </tr>
            <tr class="border-b bg-neutral-primary border-default">
                <th scope="row" class="px-6 py-4 font-medium whitespace-nowrap">
                    <a href="{{< ref "plugins/wysiwyg" >}}" class="text-fg-brand hover:underline">WYSIWYG</a>
                </th>
                <td class="px-6 py-4">Read and edit text, apply formatting, and use editor toolbar controls</td>
            </tr>
            <tr class="border-b bg-neutral-primary border-default">
                <th scope="row" class="px-6 py-4 font-medium whitespace-nowrap">
                    <a href="{{< ref "plugins/charts" >}}" class="text-fg-brand hover:underline">Charts</a>
                </th>
                <td class="px-6 py-4">Read chart data, toggle series, and select bars or pie and donut segments</td>
            </tr>
            <tr class="border-b bg-neutral-primary border-default">
                <th scope="row" class="px-6 py-4 font-medium whitespace-nowrap">
                    <a href="{{< ref "plugins/datatables" >}}" class="text-fg-brand hover:underline">Datatables</a>
                </th>
                <td class="px-6 py-4">Read rows, search, filter, sort, change pages, and select supported rows</td>
            </tr>
            <tr class="border-b bg-neutral-primary border-default">
                <th scope="row" class="px-6 py-4 font-medium whitespace-nowrap">
                    <a href="{{< ref "typography/headings" >}}" class="text-fg-brand hover:underline">Headings</a>
                </th>
                <td class="px-6 py-4">Read semantic content and descriptions, and activate available links or buttons</td>
            </tr>
            <tr class="border-b bg-neutral-primary border-default">
                <th scope="row" class="px-6 py-4 font-medium whitespace-nowrap">
                    <a href="{{< ref "typography/paragraphs" >}}" class="text-fg-brand hover:underline">Paragraphs</a>
                </th>
                <td class="px-6 py-4">Read semantic content and descriptions, and activate available links or buttons</td>
            </tr>
            <tr class="border-b bg-neutral-primary border-default">
                <th scope="row" class="px-6 py-4 font-medium whitespace-nowrap">
                    <a href="{{< ref "typography/blockquote" >}}" class="text-fg-brand hover:underline">Blockquote</a>
                </th>
                <td class="px-6 py-4">Read semantic content and descriptions, and activate available links or buttons</td>
            </tr>
            <tr class="border-b bg-neutral-primary border-default">
                <th scope="row" class="px-6 py-4 font-medium whitespace-nowrap">
                    <a href="{{< ref "typography/images" >}}" class="text-fg-brand hover:underline">Images</a>
                </th>
                <td class="px-6 py-4">Read semantic content and descriptions, and activate available links or buttons</td>
            </tr>
            <tr class="border-b bg-neutral-primary border-default">
                <th scope="row" class="px-6 py-4 font-medium whitespace-nowrap">
                    <a href="{{< ref "typography/lists" >}}" class="text-fg-brand hover:underline">Lists</a>
                </th>
                <td class="px-6 py-4">Read semantic content and descriptions, and activate available links or buttons</td>
            </tr>
            <tr class="border-b bg-neutral-primary border-default">
                <th scope="row" class="px-6 py-4 font-medium whitespace-nowrap">
                    <a href="{{< ref "typography/links" >}}" class="text-fg-brand hover:underline">Links</a>
                </th>
                <td class="px-6 py-4">Read semantic content and descriptions, and activate available links or buttons</td>
            </tr>
            <tr class="border-b bg-neutral-primary border-default">
                <th scope="row" class="px-6 py-4 font-medium whitespace-nowrap">
                    <a href="{{< ref "typography/text" >}}" class="text-fg-brand hover:underline">Text</a>
                </th>
                <td class="px-6 py-4">Read semantic content and descriptions, and activate available links or buttons</td>
            </tr>
            <tr class="border-b bg-neutral-primary border-default">
                <th scope="row" class="px-6 py-4 font-medium whitespace-nowrap">
                    <a href="{{< ref "typography/hr" >}}" class="text-fg-brand hover:underline">Horizontal rules</a>
                </th>
                <td class="px-6 py-4">Read semantic content and descriptions, and activate available links or buttons</td>
            </tr>
        </tbody>
    </table>
</div>

Select the UI SDK tab to copy the integration for an example. The HTML and JavaScript tabs contain the standard Flowbite version.

Some examples include a custom adapter built with `definePrimitive` and `createParts`. Copy that adapter along with the markup and imports. Use the UI SDK markup shown for each example when converting an existing component. The datepicker and dropdown adapters connect to Flowbite's components, preserving their styles and behavior. Follow each example's attributes so one instance manages the component's state.

## Open-source community

You can learn more about UI SDK in the [Web Components documentation](https://ui-sdk.dev/docs/web-components) and explore its source code on [GitHub](https://github.com/vercel-labs/ui). The installed packages also include documentation for their version under `node_modules/@ui-sdk/web/docs/`.
