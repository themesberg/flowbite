import { toISODate } from '@ui-sdk/core/date';

export function formatFlowbiteDate(value) {
    if (!value) return '';
    const [year, month, day] = value.split('-');
    return `${month}-${day}-${year}`;
}

export function connectDatepickerExamples(root = document) {
    const cleanups = [];
    root.querySelectorAll('[data-today-preset]').forEach((preset) => {
        preset.setAttribute('value', toISODate(new Date()));
        // Refresh on opening so a page left open overnight still uses today.
        const picker = preset.closest('ui-date-picker');
        const update = () =>
            preset.setAttribute('value', toISODate(new Date()));
        picker.addEventListener('openchange', update);
        cleanups.push(() => picker.removeEventListener('openchange', update));
    });
    root.querySelectorAll('[data-date-format="mm-dd-yyyy"]').forEach(
        (picker) => {
            const input = picker.querySelector('ui-date-picker-input input');
            let disposed = false;
            const format = () =>
                queueMicrotask(() => {
                    if (
                        disposed ||
                        input.getAttribute('aria-invalid') === 'true'
                    )
                        return;
                    const value = picker.api.getValue();
                    // Leave an empty or partly typed date alone until it is committed.
                    if (!value || Array.isArray(value)) return;
                    const formatted = formatFlowbiteDate(value);
                    if (input.value === formatted) return;
                    input.value = formatted;
                    // Keep the SDK's input draft in sync through its public DOM event.
                    input.dispatchEvent(new Event('input', { bubbles: true }));
                });
            const onKey = (event) => {
                if (event.key === 'Enter') format();
            };
            picker.addEventListener('valuechange', format);
            input.addEventListener('focusout', format);
            input.addEventListener('keydown', onKey);
            format();
            cleanups.push(() => {
                disposed = true;
                picker.removeEventListener('valuechange', format);
                input.removeEventListener('focusout', format);
                input.removeEventListener('keydown', onKey);
            });
        }
    );
    return () => cleanups.forEach((cleanup) => cleanup());
}
