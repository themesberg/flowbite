import '@ui-sdk/web/button';
import '@ui-sdk/web/toggle';
import '@ui-sdk/web/tooltip';
import '@ui-sdk/web/menu';
import '@ui-sdk/web/pagination';

export function initBottomNavigation(root) {
    const destinations = Array.from(
        root.querySelectorAll('[data-navigation-target]')
    );
    for (const button of destinations) {
        button.closest('ui-button').addEventListener('action', (event) => {
            // Wait until all listeners have had an opportunity to cancel.
            queueMicrotask(() => {
                if (event.defaultPrevented) return;
                for (const item of destinations) {
                    if (item === button)
                        item.setAttribute('aria-current', 'page');
                    else item.removeAttribute('aria-current');
                }
            });
        });
    }
    for (const pagination of root.querySelectorAll('ui-pagination')) {
        const label = pagination.querySelector('[data-page-label]');
        const renderPage = () => {
            if (label)
                label.textContent = `${pagination.api.getPage()} of ${pagination.api.getPageCount()}`;
        };
        pagination.addEventListener('pagechange', () =>
            queueMicrotask(renderPage)
        );
        queueMicrotask(renderPage);
    }
}
