---
layout: docs
title: Tailwind CSS Device Mockups - Flowbite
description: Use the device mockups component to add content and screenshot previews of your application inside phone and tablet frames coded with Tailwind CSS and Flowbite
group: components
toc: true

previous: Datepicker
previousLink: components/datepicker/
next: Drawer
nextLink: components/drawer/
---

The device mockup component can be used to feature a preview and screenshot of your application as if you would already use it on a mobile phone and it's a great use case for hero and CTA sections.

This component is built using only the utility classes from Tailwind CSS and has built-in dark mode support so it's easy to customize, it loads very fast and integrates perfectly with Tailwind CSS and Flowbite.

You can choose from multiple examples of mockups including phone, tablet, laptop, and even desktop devices with iOS or Android support. The frames use the selected theme’s colors, corner radii, and shadows.

## Default mockup

Use this example to show a standard phone mockup based on Tailwind CSS and add your app screenshot inside of it with dark mode support included.

{{< example github="components/device-mockups.md" show_dark=true id="device-mockups-default" agentic="device-mockups/default" agentic_label="Default phone mockup" >}}
<div class="relative mx-auto border-default-strong bg-neutral-quaternary border-[14px] rounded-[calc(var(--radius-base)+1.75rem)] h-[600px] w-[300px] shadow-lg ring-1 ring-brand/10">
    <div class="h-[32px] w-[3px] bg-neutral-quaternary absolute -start-[17px] top-[72px] rounded-s-lg"></div>
    <div class="h-[46px] w-[3px] bg-neutral-quaternary absolute -start-[17px] top-[124px] rounded-s-lg"></div>
    <div class="h-[46px] w-[3px] bg-neutral-quaternary absolute -start-[17px] top-[178px] rounded-s-lg"></div>
    <div class="h-[64px] w-[3px] bg-neutral-quaternary absolute -end-[17px] top-[142px] rounded-e-lg"></div>
    <div class="rounded-[calc(var(--radius-base)+1.25rem)] overflow-hidden w-[272px] h-[572px] bg-neutral-primary">
        <img src="/docs/images/blocks/marketing-ui/hero/mockup-1-light.png" class="dark:hidden w-[272px] h-[572px]" alt="">
        <img src="/docs/images/blocks/marketing-ui/hero/mockup-1-dark.png" class="hidden dark:block w-[272px] h-[572px]" alt="">
    </div>
</div>
{{< /example >}}

## iPhone 12 mockup (iOS)

Use this example to clearly show that the preview of your application is being used on an iPhone with iOS.

{{< example github="components/device-mockups.md" show_dark=true id="device-mockups-iphone" agentic="device-mockups/iphone" agentic_label="iPhone 12 mockup" >}}
<div class="relative mx-auto border-default-strong bg-neutral-quaternary border-[14px] rounded-[calc(var(--radius-base)+1.75rem)] h-[600px] w-[300px] shadow-lg ring-1 ring-brand/10">
    <div class="w-[148px] h-[18px] bg-neutral-quaternary top-0 rounded-b-lg left-1/2 -translate-x-1/2 absolute"></div>
    <div class="h-[46px] w-[3px] bg-neutral-quaternary absolute -start-[17px] top-[124px] rounded-s-lg"></div>
    <div class="h-[46px] w-[3px] bg-neutral-quaternary absolute -start-[17px] top-[178px] rounded-s-lg"></div>
    <div class="h-[64px] w-[3px] bg-neutral-quaternary absolute -end-[17px] top-[142px] rounded-e-lg"></div>
    <div class="rounded-[calc(var(--radius-base)+1.25rem)] overflow-hidden w-[272px] h-[572px] bg-neutral-primary">
        <img src="/docs/images/blocks/marketing-ui/hero/mockup-2-light.png" class="dark:hidden w-[272px] h-[572px]" alt="">
        <img src="/docs/images/blocks/marketing-ui/hero/mockup-2-dark.png" class="hidden dark:block w-[272px] h-[572px]" alt="">
    </div>
</div>
{{< /example >}}

## Google Pixel (Android)

Use this alternative phone mockup example if you want to feature previews for android gadgets.

{{< example github="components/device-mockups.md" show_dark=true id="device-mockups-android" agentic="device-mockups/android" agentic_label="Google Pixel mockup" >}}
<div class="relative mx-auto border-default-strong bg-neutral-quaternary border-[14px] rounded-base h-[600px] w-[300px] shadow-lg ring-1 ring-brand/10">
    <div class="w-[148px] h-[18px] bg-neutral-quaternary top-0 rounded-b-lg left-1/2 -translate-x-1/2 absolute"></div>
    <div class="h-[32px] w-[3px] bg-neutral-quaternary absolute -start-[17px] top-[72px] rounded-s-lg"></div>
    <div class="h-[46px] w-[3px] bg-neutral-quaternary absolute -start-[17px] top-[124px] rounded-s-lg"></div>
    <div class="h-[46px] w-[3px] bg-neutral-quaternary absolute -start-[17px] top-[178px] rounded-s-lg"></div>
    <div class="h-[64px] w-[3px] bg-neutral-quaternary absolute -end-[17px] top-[142px] rounded-e-lg"></div>
    <div class="rounded-base overflow-hidden w-[272px] h-[572px] bg-neutral-primary">
        <img src="/docs/images/blocks/marketing-ui/hero/mockup-1-light.png" class="dark:hidden w-[272px] h-[572px]" alt="">
        <img src="/docs/images/blocks/marketing-ui/hero/mockup-1-dark.png" class="hidden dark:block w-[272px] h-[572px]" alt="">
    </div>
</div>
{{< /example >}}

## Tablet mockup

This component can be used to show an application preview inside of a responsive tablet mockup.

{{< example github="components/device-mockups.md" show_dark=true id="device-mockups-tablet" agentic="device-mockups/tablet" agentic_label="Tablet mockup" >}}
<div class="relative mx-auto border-default-strong bg-neutral-quaternary border-[14px] rounded-[calc(var(--radius-base)+1.75rem)] h-[454px] max-w-[341px] md:h-[682px] md:max-w-[512px] shadow-lg ring-1 ring-brand/10">
    <div class="h-[32px] w-[3px] bg-neutral-quaternary absolute -start-[17px] top-[72px] rounded-s-lg"></div>
    <div class="h-[46px] w-[3px] bg-neutral-quaternary absolute -start-[17px] top-[124px] rounded-s-lg"></div>
    <div class="h-[46px] w-[3px] bg-neutral-quaternary absolute -start-[17px] top-[178px] rounded-s-lg"></div>
    <div class="h-[64px] w-[3px] bg-neutral-quaternary absolute -end-[17px] top-[142px] rounded-e-lg"></div>
    <div class="rounded-[calc(var(--radius-base)+1.25rem)] overflow-hidden h-[426px] md:h-[654px] bg-neutral-primary">
        <img src="/docs/images/device-mockups/tablet-mockup-image.png" class="dark:hidden h-[426px] md:h-[654px]" alt="">
        <img src="/docs/images/device-mockups/tablet-mockup-image-dark.png" class="hidden dark:block h-[426px] md:h-[654px]" alt="">
    </div>
</div>
{{< /example >}}

## Laptop mockup

This example can be used to show a screenshot of your application inside a laptop mockup.

{{< example github="components/device-mockups.md" show_dark=true id="device-mockups-laptop" agentic="device-mockups/laptop" agentic_label="Laptop mockup" >}}
<div class="relative mx-auto border-default-strong bg-neutral-quaternary border-[8px] rounded-t-base h-[172px] max-w-[301px] md:h-[294px] md:max-w-[512px] shadow-lg ring-1 ring-brand/10">
    <div class="rounded-lg overflow-hidden h-[156px] md:h-[278px] bg-neutral-primary">
        <img src="/docs/images/device-mockups/laptop-screen.png" class="dark:hidden h-[156px] md:h-[278px] w-full rounded-lg" alt="">
        <img src="/docs/images/device-mockups/laptop-screen-dark.png" class="hidden dark:block h-[156px] md:h-[278px] w-full rounded-lg" alt="">
    </div>
</div>
<div class="relative mx-auto bg-neutral-quaternary rounded-b-base rounded-t-sm h-[17px] max-w-[351px] md:h-[21px] md:max-w-[597px]">
    <div class="absolute left-1/2 top-0 -translate-x-1/2 rounded-b-base w-[56px] h-[5px] md:w-[96px] md:h-[8px] bg-neutral-quaternary"></div>
</div>
{{< /example >}}

## Desktop mockup

Use this example to show a preview of your application inside a desktop device such as an iMac.

{{< example github="components/device-mockups.md" show_dark=true id="device-mockups-desktop" agentic="device-mockups/desktop" agentic_label="Desktop mockup" >}}
<div class="relative mx-auto border-default-strong bg-neutral-quaternary border-[16px] rounded-t-base h-[172px] max-w-[301px] md:h-[294px] md:max-w-[512px] shadow-lg ring-1 ring-brand/10">
    <div class="rounded-base overflow-hidden h-[140px] md:h-[262px]">
        <img src="/docs/images/device-mockups/screen-image-imac.png" class="dark:hidden h-[140px] md:h-[262px] w-full rounded-base" alt="">
        <img src="/docs/images/device-mockups/screen-image-imac-dark.png" class="hidden dark:block h-[140px] md:h-[262px] w-full rounded-base" alt="">
    </div>
</div>
<div class="relative mx-auto bg-neutral-quaternary rounded-b-base h-[24px] max-w-[301px] md:h-[42px] md:max-w-[512px]"></div>
<div class="relative mx-auto bg-neutral-quaternary rounded-b-base h-[55px] max-w-[83px] md:h-[95px] md:max-w-[142px]"></div>
{{< /example >}}

## Smartwatch mockup

This component can be used to showcase applications built for smartwatches.

{{< example github="components/device-mockups.md" show_dark=true id="device-mockups-smartwatch" agentic="device-mockups/smartwatch" agentic_label="Smartwatch mockup" >}}
<div class="relative mx-auto bg-neutral-quaternary rounded-t-[calc(var(--radius-base)+1.75rem)] h-[63px] max-w-[133px]"></div>
<div class="relative mx-auto bg-neutral-quaternary border-default-strong border-[10px] rounded-[calc(var(--radius-base)+1.75rem)] h-[213px] w-[208px] shadow-lg ring-1 ring-brand/10">
    <div class="h-[41px] w-[6px] bg-neutral-quaternary absolute -end-[16px] top-[40px] rounded-e-lg"></div>
    <div class="h-[32px] w-[6px] bg-neutral-quaternary absolute -end-[16px] top-[88px] rounded-e-lg"></div>
    <div class="rounded-[calc(var(--radius-base)+1.25rem)] overflow-hidden h-[193px] w-[188px]">
        <img src="/docs/images/device-mockups/watch-screen-image.png" class="dark:hidden h-[193px] w-[188px]" alt="">
        <img src="/docs/images/device-mockups/watch-screen-image-dark.png" class="hidden dark:block h-[193px] w-[188px]" alt="">
    </div>
</div>
<div class="relative mx-auto bg-neutral-quaternary rounded-b-[calc(var(--radius-base)+1.75rem)] h-[63px] max-w-[133px]"></div>
{{< /example >}}

## Mockup colors

Use the brand color from the selected Flowbite theme for the frame and buttons. You can customize the colors with the `border-brand` and `bg-brand` utilities.

{{< example github="components/device-mockups.md" show_dark=true id="device-mockups-colors" agentic="device-mockups/colors" agentic_label="Custom color phone mockup" >}}
<div class="relative mx-auto border-brand bg-brand border-[14px] rounded-[calc(var(--radius-base)+1.75rem)] h-[600px] w-[300px] shadow-lg ring-1 ring-brand/20">
    <div class="h-[32px] w-[3px] bg-brand absolute -start-[17px] top-[72px] rounded-s-lg"></div>
    <div class="h-[46px] w-[3px] bg-brand absolute -start-[17px] top-[124px] rounded-s-lg"></div>
    <div class="h-[46px] w-[3px] bg-brand absolute -start-[17px] top-[178px] rounded-s-lg"></div>
    <div class="h-[64px] w-[3px] bg-brand absolute -end-[17px] top-[142px] rounded-e-lg"></div>
    <div class="rounded-[calc(var(--radius-base)+1.25rem)] overflow-hidden w-[272px] h-[572px] bg-neutral-primary">
        <img src="/docs/images/blocks/marketing-ui/hero/mockup-1-light.png" class="dark:hidden w-[272px] h-[572px]" alt="">
        <img src="/docs/images/blocks/marketing-ui/hero/mockup-1-dark.png" class="hidden dark:block w-[272px] h-[572px]" alt="">
    </div>
</div>
{{< /example >}}

## UI SDK integration

Use UI SDK with Flowbite to make device mockups available to AI agents. Agents can identify each device and read a description of its screen while keeping the original frames, screenshots, and responsive styles.

Use the Agentic preview button in each example to simulate reading the device and its screen. Select the UI SDK tab to copy the markup and JavaScript for the integration. The HTML and JavaScript tabs contain the standard Flowbite version.

Install the following packages in a project with a JavaScript bundler:

{{< code lang="bash" >}}
npm install @ui-sdk/web@0.1.0-beta.17 @ui-sdk/core@0.1.0-beta.17
{{< /code >}}

Add `@layer ui-sdk;` before the Tailwind import in your CSS entry file. The examples include a `flowbite-device-mockup` adapter built with `definePrimitive` and `createParts`. It groups the device frame and screen as a figure and exposes the text in `flowbite-device-mockup-description` to agents.

Give each device a unique `aria-label` and describe the screen in the description part. Update this text and the image `alt` attributes when replacing a screenshot. The agent reads the description you provide; the adapter does not extract text from the image. Screenshots and decorative hardware do not expose click actions.

Connect `snapshot` and `query` to your agent's tools to read the device labels and screen descriptions. The preview highlights the device and its visible screenshot without changing the content or navigating away.
