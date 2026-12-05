class Events {
    private _eventType: string;
    private _eventFunctions: EventListener[];

    constructor(eventType: string, eventFunctions: EventListener[] = []) {
        this._eventType = eventType;
        this._eventFunctions = eventFunctions;
    }

    init() {
        this._eventFunctions.forEach((eventFunction) => {
            if (typeof window !== 'undefined') {
                if (this._eventType === 'DOMContentLoaded') {
                    if (window.document.readyState !== 'loading') {
                        eventFunction.call(
                            window,
                            new window.Event(this._eventType)
                        );
                    } else {
                        window.addEventListener(
                            this._eventType,
                            eventFunction,
                            { once: true }
                        );
                    }
                } else {
                    window.addEventListener(this._eventType, eventFunction);
                }
            }
        });
    }
}

export default Events;
