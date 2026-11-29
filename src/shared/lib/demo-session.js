import {createDemoWorkspace} from '../../features/account/api/account-repository.js';

// Share demo domain data while keeping listener and admin sign-ins independent.
export function createScopedDemoWorkspace(storage, scope) {
    const workspace = createDemoWorkspace(storage);
    const key = `sonora.session.demo.${scope}`;
    const readSession = () => {
        try { return JSON.parse(storage?.getItem(key)) || {}; }
        catch { return {}; }
    };
    return {
        ...workspace,
        read() {
            const state = workspace.read();
            const session = readSession();
            return {...state, sessionId: session.sessionId || null, activeSessionId: session.activeSessionId || null};
        },
        write(state) {
            const listener = workspace.read();
            workspace.write({...state, sessionId: listener.sessionId, activeSessionId: listener.activeSessionId});
            storage.setItem(key, JSON.stringify({sessionId: state.sessionId, activeSessionId: state.activeSessionId}));
        }
    };
}
