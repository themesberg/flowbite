// A visual selection overlay for agent actions in documentation previews.
export function createHighlighter() {
    const overlay = document.createElement('div');
    overlay.className = 'docs-agent-highlight';
    overlay.setAttribute('aria-hidden', 'true');
    overlay.hidden = true;

    const dimensions = document.createElement('span');
    dimensions.className = 'docs-agent-highlight-dimensions';
    overlay.append(dimensions);

    const cursor = document.createElement('span');
    cursor.className = 'docs-agent-highlight-cursor';
    cursor.innerHTML = `
        <svg width="24" height="28" viewBox="0 0 24 28" fill="none" xmlns="http://www.w3.org/2000/svg">
            <path d="M3 2 21 16 12 17 8 25 3 2Z" fill="currentColor" stroke="white" stroke-width="1.5" stroke-linejoin="round" />
        </svg>
        <span class="docs-agent-highlight-name">Agent</span>
    `;
    overlay.append(cursor);

    ['top-left', 'top-right', 'bottom-left', 'bottom-right'].forEach(
        (corner) => {
            const handle = document.createElement('span');
            handle.className = 'docs-agent-highlight-handle';
            handle.dataset.corner = corner;
            overlay.append(handle);
        }
    );
    document.body.append(overlay);

    let target = null;
    let cursorPoint = null;
    let animationFrame = 0;
    const topLayer = typeof overlay.showPopover === 'function';
    if (topLayer) overlay.setAttribute('popover', 'manual');

    function raise() {
        if (!topLayer || !target || overlay.hidden) return;
        // Popups use the browser's top layer, which no body z-index can cover.
        // A manual popover keeps the annotation above them without taking focus.
        if (overlay.matches(':popover-open')) overlay.hidePopover();
        overlay.showPopover();
    }

    const onPopupOpen = (event) => {
        if (event.target !== overlay && event.newState === 'open') {
            queueMicrotask(raise);
        }
    };
    document.addEventListener('beforetoggle', onPopupOpen, true);

    function clear() {
        cancelAnimationFrame(animationFrame);
        if (topLayer && overlay.matches(':popover-open')) overlay.hidePopover();
        overlay.hidden = true;
        target = null;
    }

    function position() {
        if (!target?.isConnected) {
            clear();
            return;
        }
        const bounds = target.getBoundingClientRect();
        // Charts can point at an exact data value while keeping the selection
        // outline around its series. Other components retain their placement.
        const point = cursorPoint?.();
        cursor.style.insetInlineStart = point ? 'auto' : '';
        cursor.style.insetInlineEnd = point ? 'auto' : '';
        cursor.style.left = point ? `${point.x - bounds.left - 3}px` : '';
        cursor.style.top = point ? `${point.y - bounds.top - 2}px` : '';
        Object.assign(overlay.style, {
            left: `${bounds.left}px`,
            top: `${bounds.top}px`,
            width: `${bounds.width}px`,
            height: `${bounds.height}px`,
        });
        const width = Math.round(bounds.width);
        const height = Math.round(bounds.height);
        dimensions.textContent = `${width} × ${height}`;
        // Fixed banners can touch either edge of their viewport. Keep labels
        // inside the preview without moving the component or changing its size.
        dimensions.style.top = 'calc(100% + 8px)';
        dimensions.style.bottom = 'auto';
        if (
            dimensions.getBoundingClientRect().bottom >
            document.documentElement.clientHeight - 8
        ) {
            dimensions.style.top = 'auto';
            dimensions.style.bottom = 'calc(100% + 8px)';
            // A full-height drawer touches both edges. Put its size badge
            // inside the bottom edge rather than above the viewport.
            if (dimensions.getBoundingClientRect().top < 8)
                dimensions.style.bottom = '8px';
        }
        // Small avatars can put the labels outside a narrow preview viewport.
        const keepInView = (label, transform = '', preferredLeft) => {
            label.style.transform = transform;
            const rect = label.getBoundingClientRect();
            const left = Math.max(
                8,
                Math.min(
                    preferredLeft ?? rect.left,
                    document.documentElement.clientWidth - 8 - rect.width
                )
            );
            label.style.transform = `${transform} translateX(${
                left - rect.left
            }px)`;
            return { left, right: left + rect.width, width: rect.width };
        };
        const sizeLabel = keepInView(dimensions, 'translateX(-50%)');
        const agentCursor = keepInView(cursor);
        if (overlay.dataset.cursorPlacement === 'bottom-right') {
            // Keep the entire cursor, including its arrow, beside the size badge.
            // If the viewport edge pushes it inward, move the badge with it.
            const rtl = getComputedStyle(overlay).direction === 'rtl';
            const placedCursor = keepInView(
                cursor,
                '',
                rtl
                    ? Math.min(
                          agentCursor.left,
                          sizeLabel.left - agentCursor.width - 8
                      )
                    : Math.max(agentCursor.left, sizeLabel.right + 8)
            );
            keepInView(
                dimensions,
                'translateX(-50%)',
                rtl
                    ? Math.max(sizeLabel.left, placedCursor.right + 8)
                    : Math.min(
                          sizeLabel.left,
                          placedCursor.left - sizeLabel.width - 8
                      )
            );
        }
        const cursorBounds = cursor.getBoundingClientRect();
        const cursorTop = Math.max(
            8,
            Math.min(
                cursorBounds.top,
                document.documentElement.clientHeight - 8 - cursorBounds.height
            )
        );
        cursor.style.transform += ` translateY(${
            cursorTop - cursorBounds.top
        }px)`;
        // Follow the answer as it expands, collapses, or moves in the preview.
        animationFrame = requestAnimationFrame(position);
    }

    function select(
        element,
        { cursorPlacement = 'top-left', cursorPoint: point = null } = {}
    ) {
        cancelAnimationFrame(animationFrame);
        target = element;
        cursorPoint = point;
        overlay.dataset.cursorPlacement = cursorPlacement;
        overlay.hidden = false;
        raise();
        position();
    }

    function destroy() {
        clear();
        document.removeEventListener('beforetoggle', onPopupOpen, true);
        overlay.remove();
        window.removeEventListener('pagehide', destroy);
    }
    window.addEventListener('pagehide', destroy, { once: true });

    return {
        select,
        clear,
        destroy,
    };
}
