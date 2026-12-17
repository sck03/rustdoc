// Route drafts belong to one client authorization scope, including browser history restores.
const scopes = new WeakMap<object, string>();
export function routeDraftScopeKey(owner: object) {
  let scope = scopes.get(owner);
  if (!scope) {
    const words = crypto.getRandomValues(new Uint32Array(4));
    scope = Array.from(words, word => word.toString(16).padStart(8, "0")).join("");
    scopes.set(owner, scope);
  }
  return scope;
}
export function withRouteDraftScope<T extends object>(owner: object, state: T) {
  return { ...state, draftScope: routeDraftScopeKey(owner) };
}
export function isRouteDraftScopeCurrent(owner: object, state: unknown) {
  return Boolean(state && typeof state === "object" && "draftScope" in state
    && typeof state.draftScope === "string" && state.draftScope === routeDraftScopeKey(owner));
}
