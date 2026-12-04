// Opt-in runtime for the UI SDK documentation examples.
import '@ui-sdk/web/accordion';
import { createAccordionSimulation } from './docs-agent-accordion';
import { createAlertSimulation } from './docs-agent-alerts';
import { createAvatarSimulation } from './docs-agent-avatar';
import { createBadgeSimulation } from './docs-agent-badges';
import { createBannerSimulation } from './docs-agent-banners';
import { createBottomNavigationSimulation } from './docs-agent-bottom-navigation';
import { createBreadcrumbSimulation } from './docs-agent-breadcrumb';
import { createButtonSimulation } from './docs-agent-buttons';
import { createCardSimulation } from './docs-agent-cards';
import { createCarouselSimulation } from './docs-agent-carousel';
import { createChatBubbleSimulation } from './docs-agent-chat-bubble';
import { createClipboardSimulation } from './docs-agent-clipboard';
import { createDatepickerSimulation } from './docs-agent-datepicker';
import { createDeviceMockupSimulation } from './docs-agent-device-mockups';
import { createDrawerSimulation } from './docs-agent-drawer';
import { createDropdownSimulation } from './docs-agent-dropdowns';
import { createFooterSimulation } from './docs-agent-footer';
import { createFormSimulation } from './docs-agent-forms';
import { createInputFieldSimulation } from './docs-agent-input-field';
import { createFormControlsSimulation } from './docs-agent-form-controls';
import { createGallerySimulation } from './docs-agent-gallery';
import { createIndicatorSimulation } from './docs-agent-indicators';
import { createJumbotronSimulation } from './docs-agent-jumbotron';
import { createKbdSimulation } from './docs-agent-kbd';
import { createListGroupSimulation } from './docs-agent-list-group';
import { createMegaMenuSimulation } from './docs-agent-mega-menu';
import { createModalSimulation } from './docs-agent-modal';
import { createNavbarSimulation } from './docs-agent-navbar';
import { createPaginationSimulation } from './docs-agent-pagination';
import { createPopoverSimulation } from './docs-agent-popover';
import { createProgressSimulation } from './docs-agent-progress';
import { createRatingSimulation } from './docs-agent-rating';
import { createSidebarSimulation } from './docs-agent-sidebar';
import { createSkeletonSimulation } from './docs-agent-skeleton';
import { createSpeedDialSimulation } from './docs-agent-speed-dial';
import { createSpinnerSimulation } from './docs-agent-spinner';
import { createStepperSimulation } from './docs-agent-stepper';
import { createTableSimulation } from './docs-agent-tables';
import { createTabsSimulation } from './docs-agent-tabs';
import { createTimelineSimulation } from './docs-agent-timeline';
import { createToastSimulation } from './docs-agent-toast';
import { createTooltipSimulation } from './docs-agent-tooltips';
import { createPluginSimulation } from './docs-agent-plugins';
import { createTypographySimulation } from './docs-agent-typography';
import { createQRCodeSimulation } from './docs-agent-qr-code';
import { createVideoSimulation } from './docs-agent-video';
export { createAgent } from '@ui-sdk/web/agent';
export { createHighlighter } from './docs-agent-highlight';

const wrapper = document.getElementById('exampleWrapper');
if (wrapper) {
    if (
        ['wysiwyg', 'charts', 'datatables'].includes(
            wrapper.dataset.agenticComponent
        )
    ) {
        window.agenticPreviewReady = createPluginSimulation(wrapper);
        window.simulateAgent = async (signal) =>
            (await window.agenticPreviewReady)(signal);
    } else if (wrapper.querySelector('[data-form-controls-layout]')) {
        window.simulateAgent = createFormControlsSimulation(wrapper);
    } else if (wrapper.dataset.agenticComponent === 'video') {
        window.simulateAgent = createVideoSimulation(wrapper);
    } else if (wrapper.dataset.agenticComponent === 'qr-code') {
        window.simulateAgent = createQRCodeSimulation(wrapper);
    } else if (wrapper.dataset.agenticComponent === 'typography') {
        window.simulateAgent = createTypographySimulation(wrapper);
    } else if (wrapper.dataset.agenticComponent === 'tooltips') {
        window.simulateAgent = createTooltipSimulation(wrapper);
    } else if (wrapper.dataset.agenticComponent === 'toast') {
        window.simulateAgent = createToastSimulation(wrapper);
    } else if (wrapper.dataset.agenticComponent === 'timeline') {
        window.simulateAgent = createTimelineSimulation(wrapper);
    } else if (wrapper.dataset.agenticComponent === 'tabs') {
        window.simulateAgent = createTabsSimulation(wrapper);
    } else if (wrapper.dataset.agenticComponent === 'tables') {
        window.simulateAgent = createTableSimulation(wrapper);
    } else if (wrapper.dataset.agenticComponent === 'stepper') {
        window.simulateAgent = createStepperSimulation(wrapper);
    } else if (wrapper.dataset.agenticComponent === 'spinner') {
        window.simulateAgent = createSpinnerSimulation(wrapper);
    } else if (wrapper.dataset.agenticComponent === 'speed-dial') {
        window.simulateAgent = createSpeedDialSimulation(wrapper);
    } else if (wrapper.dataset.agenticComponent === 'skeleton') {
        window.simulateAgent = createSkeletonSimulation(wrapper);
    } else if (wrapper.dataset.agenticComponent === 'sidebar') {
        window.simulateAgent = createSidebarSimulation(wrapper);
    } else if (wrapper.dataset.agenticComponent === 'rating') {
        window.simulateAgent = createRatingSimulation(wrapper);
    } else if (wrapper.dataset.agenticComponent === 'progress') {
        window.simulateAgent = createProgressSimulation(wrapper);
    } else if (wrapper.dataset.agenticComponent === 'popover') {
        window.simulateAgent = createPopoverSimulation(wrapper);
    } else if (wrapper.dataset.agenticComponent === 'pagination') {
        window.simulateAgent = createPaginationSimulation(wrapper);
    } else if (wrapper.dataset.agenticComponent === 'navbar') {
        window.simulateAgent = createNavbarSimulation(wrapper);
    } else if (wrapper.dataset.agenticComponent === 'modal') {
        window.simulateAgent = createModalSimulation(wrapper);
    } else if (wrapper.dataset.agenticComponent === 'mega-menu') {
        window.simulateAgent = createMegaMenuSimulation(wrapper);
    } else if (wrapper.dataset.agenticComponent === 'list-group') {
        window.simulateAgent = createListGroupSimulation(wrapper);
    } else if (wrapper.dataset.agenticComponent === 'kbd') {
        window.simulateAgent = createKbdSimulation(wrapper);
    } else if (wrapper.dataset.agenticComponent === 'jumbotron') {
        window.simulateAgent = createJumbotronSimulation(wrapper);
    } else if (wrapper.dataset.agenticComponent === 'indicators') {
        window.simulateAgent = createIndicatorSimulation(wrapper);
    } else if (wrapper.dataset.agenticComponent === 'gallery') {
        window.simulateAgent = createGallerySimulation(wrapper);
    } else if (wrapper.dataset.agenticComponent === 'input-field') {
        window.simulateAgent = createInputFieldSimulation(wrapper);
    } else if (wrapper.dataset.agenticComponent === 'forms') {
        window.simulateAgent = createFormSimulation(wrapper);
    } else if (wrapper.dataset.agenticComponent === 'footer') {
        window.simulateAgent = createFooterSimulation(wrapper);
    } else if (wrapper.dataset.agenticComponent === 'dropdowns') {
        window.simulateAgent = createDropdownSimulation(wrapper);
    } else if (wrapper.dataset.agenticComponent === 'drawer') {
        window.simulateAgent = createDrawerSimulation(wrapper);
    } else if (wrapper.dataset.agenticComponent === 'device-mockups') {
        window.simulateAgent = createDeviceMockupSimulation(wrapper);
    } else if (wrapper.dataset.agenticComponent === 'datepicker') {
        window.simulateAgent = createDatepickerSimulation(wrapper);
    } else if (wrapper.dataset.agenticComponent === 'clipboard') {
        window.simulateAgent = createClipboardSimulation(wrapper);
    } else if (wrapper.dataset.agenticComponent === 'chat-bubble') {
        window.simulateAgent = createChatBubbleSimulation(wrapper);
    } else if (wrapper.dataset.agenticComponent === 'carousel') {
        window.simulateAgent = createCarouselSimulation(wrapper);
    } else if (wrapper.dataset.agenticComponent === 'card') {
        window.simulateAgent = createCardSimulation(wrapper);
    } else if (
        ['buttons', 'button-group'].includes(wrapper.dataset.agenticComponent)
    ) {
        window.simulateAgent = createButtonSimulation(wrapper);
    } else if (wrapper.querySelector('flowbite-breadcrumb')) {
        window.simulateAgent = createBreadcrumbSimulation(wrapper);
    } else if (wrapper.querySelector('[data-bottom-navigation]')) {
        window.simulateAgent = createBottomNavigationSimulation(wrapper);
    } else if (wrapper.querySelector('flowbite-banner')) {
        window.simulateAgent = createBannerSimulation(wrapper);
    } else if (
        wrapper.querySelector(
            'flowbite-badge, flowbite-dismissible-badge, ui-button'
        )
    ) {
        window.simulateAgent = createBadgeSimulation(wrapper);
    } else if (wrapper.querySelector('ui-avatar')) {
        window.simulateAgent = createAvatarSimulation(wrapper);
    } else if (
        wrapper.querySelector('flowbite-alert, flowbite-dismissible-alert')
    ) {
        window.simulateAgent = createAlertSimulation(wrapper);
    } else {
        window.simulateAgent = createAccordionSimulation(wrapper);
    }
}
