import type { OaMaterialPolicy } from "../../api/index.ts";

/** Segment prefixes and table wildcards follow the server's material policy. */
export function materialPrefix(pattern: string, path: string): boolean {
  const parts = path.split(".");
  return pattern.split(".").every((part, index) => index < parts.length && (part === "*" || part === parts[index]));
}

export function materialVisible(policy: OaMaterialPolicy, path: string): boolean {
  return (!policy.visibleFields?.length || policy.visibleFields.some(field => materialPrefix(field, path) || materialPrefix(path, field)))
    && !policy.hiddenFields?.some(field => materialPrefix(field, path));
}

export function hiddenByParent(policy: OaMaterialPolicy, path: string): boolean {
  return policy.hiddenFields?.some(field => field !== path && materialPrefix(field, path)) ?? false;
}

export function setMaterialVisible(policy: OaMaterialPolicy, path: string, visible: boolean): OaMaterialPolicy {
  if (hiddenByParent(policy, path)) return policy;
  if (!visible) return { ...policy, hiddenFields: [...(policy.hiddenFields ?? []).filter(field => field !== path), path] };
  const next = { ...policy, hiddenFields: policy.hiddenFields?.filter(field => field !== path) };
  // A whitelist remains a whitelist; selecting one field must not expose its siblings.
  if (!materialVisible(next, path)) next.visibleFields = [...(next.visibleFields ?? []), path];
  return next;
}
