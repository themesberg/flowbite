---
layout: docs
title: Tailwind CSS Video - Flowbite
description: Use the video component to configure an embedded video player using native HTML 5 functionality based on the utility classes from Tailwind CSS
group: components
toc: true

previous: QR Code
previousLink: components/qr-code/
next: Input field
nextLink: forms/input-field/
---

Get started with the video component to embed internal video source into a native HTML 5 video player and set custom options such as autoplay or muted to enhance the user experience.

## Video player

Use this example to create a native browser video player and apply the `w-full` utility class from Tailwind CSS to span the full width of the parent container.

{{< example github="components/video.md" show_dark=true agentic="video/default" >}}
<video class="w-full rounded-base" controls>
  <source src="/docs/videos/flowbite.mp4" type="video/mp4">
  Your browser does not support the video tag.
</video>
{{< /example >}}

## Autoplay

Use the `autoplay` attribute on the video component to automatically start the video when the page has been loaded.

{{< example github="components/video.md" show_dark=true agentic="video/autoplay" >}}
<video class="w-full rounded-base" controls>
  <source src="/docs/videos/flowbite.mp4" type="video/mp4">
  Your browser does not support the video tag.
</video>
{{< /example >}}

## Muted

Use the `muted` attribute together with the `autoplay` option to start the video while the sound is muted.

{{< example github="components/video.md" show_dark=true agentic="video/muted" >}}
<video class="w-full rounded-base" autoplay muted controls>
  <source src="/docs/videos/flowbite.mp4" type="video/mp4">
  Your browser does not support the video tag.
</video>
{{< /example >}}

## Sizes

Set the width and height of the video component using the `w-{size}` and `h-{size}` utility classes from Tailwind CSS.

### Width

Use the `w-{size}` class to set the width of the video component.

{{< example github="components/video.md" show_dark=true agentic="video/width" >}}
<video class="w-96 rounded-base" controls>
  <source src="/docs/videos/flowbite.mp4" type="video/mp4">
  Your browser does not support the video tag.
</video>
{{< /example >}}

### Height

Use the `h-{size}` class to set the height of the video player.

{{< example github="components/video.md" show_dark=true agentic="video/height" >}}
<video class="h-80 rounded-base" controls>
  <source src="/docs/videos/flowbite.mp4" type="video/mp4">
  Your browser does not support the video tag.
</video>
{{< /example >}}

### Responsive

Use the following example to make the video responsive across all devices and viewports.

{{< example github="components/video.md" show_dark=true agentic="video/responsive" >}}
<video class="w-full h-auto max-w-full rounded-base" controls>
  <source src="/docs/videos/flowbite.mp4" type="video/mp4">
  Your browser does not support the video tag.
</video>
{{< /example >}}

## Custom styles

Customize the video player appearance using the utility classes from Tailwind CSS such as `rounded-{size}` or `border` to set rounded-sm corners and border.

{{< example github="components/video.md" show_dark=true agentic="video/custom-styles" >}}
<video class="w-full h-auto max-w-full border border-default rounded-base" controls>
  <source src="/docs/videos/flowbite.mp4" type="video/mp4">
  Your browser does not support the video tag.
</video>
{{< /example >}}

## UI SDK integration

Use UI SDK with Flowbite to let AI agents control a native video player. Agents can read playback information, play or pause a video, seek to a position, and change audio settings or playback speed.

Use the Agentic preview button in each example to simulate these actions. Select the UI SDK tab to copy the markup and JavaScript for the integration. The HTML and JavaScript tabs contain the standard Flowbite version.

Install the following packages in a project with a JavaScript bundler:

{{< code lang="bash" >}}
npm install @ui-sdk/web@0.1.0-beta.17 @ui-sdk/core@0.1.0-beta.17
{{< /code >}}

Add `@layer ui-sdk;` before the Tailwind import in your CSS entry file. The example defines a `flowbite-video` adapter using `definePrimitive` and `createParts`. Wrap the native `video` element with this component and give the video an accessible label. Keep the source, controls, and Tailwind classes on the video element.

Connect `snapshot`, `query`, and `act` to your agent's tools. The adapter exposes `play`, `pause`, `seek`, `setMuted`, `setVolume`, and `setPlaybackRate`. Native media events keep the snapshot in sync when a user operates the player. Wait for the video duration before seeking, and check action results because browser playback policies can prevent playback.
