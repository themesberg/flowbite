---
layout: docs
title: Tailwind CSS Progress Bar - Flowbite
description: Use the progress bar component to show the completion rate of a data indicator or use it as a loader element
group: components
toc: true

previous: Popover
previousLink: components/popover/
next: Rating
nextLink: components/rating/
---

The progress bar component can be used as an indicator to show the completion rate of data sets or it can be used as an animated loader component. There are multiple sizes, colors, and styles available.

## Default progress bar

Use the following example of a progress bar element to show a completion rate of 45% by using an inline style and the utility classes from Tailwind CSS.

{{< example github="components/progress.md" show_dark=true agentic="progress/default" agentic_label="Default progress" >}}
<div class="w-full bg-neutral-quaternary rounded-full h-2">
  <div class="bg-brand h-2 rounded-full" style="width: 45%"></div>
</div>
{{< /example >}}

## Sizes

You can also use different sizes by using various sizing utility classes from Flowbite and Tailwind CSS.

{{< example class="space-y-4" github="components/progress.md" show_dark=true agentic="progress/sizes" agentic_label="Progress sizes" >}}
<div class="mb-1 text-sm font-medium text-heading">Small</div>
<div class="w-full bg-neutral-quaternary rounded-full h-1.5">
  <div class="bg-brand h-1.5 rounded-full" style="width: 45%"></div>
</div>
<div class="mb-1 text-sm font-medium text-heading">Default</div>
<div class="w-full bg-neutral-quaternary rounded-full h-2">
  <div class="bg-brand h-2 rounded-full" style="width: 45%"></div>
</div>
<div class="mb-1 text-base font-medium text-heading">Large</div>
<div class="w-full bg-neutral-quaternary rounded-full h-2.5">
  <div class="bg-brand h-2.5 rounded-full" style="width: 45%"></div>
</div>
{{< /example >}}

## With label inside

Here is an example of using a progress bar with the label inside the bar.

{{< example github="components/progress.md" show_dark=true agentic="progress/label-inside" agentic_label="Progress with inside label" >}}
  <div class="w-full bg-neutral-quaternary rounded-full">
    <div class="bg-brand text-xs font-medium text-white text-center p-0.5 leading-none rounded-full h-4 flex items-center justify-center" style="width: 45%"> 45%</div>
  </div>
{{< /example >}}

## With label outside

And this is an example of using a progress bar outside the bar.

{{< example github="components/progress.md" show_dark=true agentic="progress/label-outside" agentic_label="Flowbite progress" >}}
<div class="flex justify-between mb-1">
  <span class="text-sm font-medium text-body">Flowbite</span>
  <span class="text-sm font-medium text-body">45%</span>
</div>
<div class="w-full bg-neutral-quaternary rounded-full h-2">
  <div class="bg-brand h-2 rounded-full" style="width: 45%"></div>
</div>
{{< /example >}}

## Colors

You can also apply any color using the `bg-{color}` utility classes from Tailwind CSS and Flowbite.

{{< example class="space-y-4" github="components/progress.md" show_dark=true agentic="progress/colors" agentic_label="Progress colors" >}}
<div class="mb-1 text-sm font-medium text-heading">Dark</div>
<div class="w-full bg-neutral-quaternary rounded-full h-2">
  <div class="bg-dark h-2 rounded-full" style="width: 45%"></div>
</div>
<div class="mb-1 text-sm font-medium text-fg-brand">Brand</div>
<div class="w-full bg-neutral-quaternary rounded-full h-2">
  <div class="bg-brand h-2 rounded-full" style="width: 45%"></div>
</div>
<div class="mb-1 text-sm font-medium text-fg-success">Success</div>
<div class="w-full bg-neutral-quaternary rounded-full h-2">
  <div class="bg-success h-2 rounded-full" style="width: 45%"></div>
</div>
<div class="mb-1 text-sm font-medium text-fg-danger">Danger</div>
<div class="w-full bg-neutral-quaternary rounded-full h-2">
  <div class="bg-danger h-2 rounded-full" style="width: 45%"></div>
</div>
<div class="mb-1 text-sm font-medium text-fg-warning">Warning</div>
<div class="w-full bg-neutral-quaternary rounded-full h-2">
  <div class="bg-warning h-2 rounded-full" style="width: 45%"></div>
</div>

{{< /example >}}

## UI SDK integration

Use UI SDK with Flowbite to make progress indicators available to AI agents. Agents can read a task's current value, percentage, and completion state as your application updates it.

Select the UI SDK tab to copy the markup and JavaScript for the integration. The HTML and JavaScript tabs contain the standard Flowbite version.

Install the following packages in a project with a JavaScript bundler:

{{< code lang="bash" >}}
npm install @ui-sdk/web@0.1.0-beta.17 @ui-sdk/core@0.1.0-beta.17
{{< /code >}}

Add `@layer ui-sdk;` before the Tailwind import in your CSS entry file. Import `@ui-sdk/web/progress` and use `ui-progress` with `ui-progress-track` and `ui-progress-indicator`. Keep Flowbite's classes on the track and indicator to preserve its size, color, and rounded corners.

Give each progress bar an accessible name using `aria-label`, `aria-labelledby`, or `ui-progress-label`. Set `value` from your application's task state. The range defaults to 0–100; use `min` and `max` for a different range. The indicator width and accessibility attributes update automatically. Add an empty `ui-progress-value` element to display the percentage inside or outside the bar.

Connect `snapshot` and `query` to your agent's tools and query the `progress` component to read its `value`, `min`, and `max`. A value at or above `max` indicates completion, and a `null` value means progress is unknown. Progress indicators are read-only and do not expose actions or emit a `valuechange` event. Update the `value` attribute when your task reports new progress. Remove it when progress is unknown; UI SDK exposes an indeterminate state without announcing a percentage.
