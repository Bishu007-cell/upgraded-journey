import { useEffect } from 'react';
import { RegisteredPageState } from './types';

export const REGISTERED_STATE_KEY = 'registered_page_state_v1';

export const getInitialRegisteredState = (): RegisteredPageState | null => {
    try {
        const raw = sessionStorage.getItem(REGISTERED_STATE_KEY);
        if (!raw) return null;
        return JSON.parse(raw);
    } catch (_error) {
        return null;
    }
};

export const usePersistRegisteredState = (state: RegisteredPageState) => {
    useEffect(() => {
        try {
            sessionStorage.setItem(REGISTERED_STATE_KEY, JSON.stringify(state));
        } catch (_error) {
            // ignore storage write errors
        }
    }, [state]);
};
