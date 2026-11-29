import type { ApiInvoiceDetailDto } from "../../api/index.ts";

export function areInvoiceDraftsEqual(left: ApiInvoiceDetailDto, right: ApiInvoiceDetailDto) {
  return areJsonValuesEqual(left, right);
}

/** Cache only immutable draft pairs. Weak references release prior baselines and edited rows. */
export function createInvoiceDraftComparer() {
  const pairs = new WeakMap<object, WeakMap<object, boolean>>();
  return (left: ApiInvoiceDetailDto, right: ApiInvoiceDetailDto) => areJsonValuesEqual(left, right, pairs);
}

function areJsonValuesEqual(left: unknown, right: unknown, pairs?: WeakMap<object, WeakMap<object, boolean>>): boolean {
  if (Object.is(left, right)) return true;
  if (left === null || right === null || typeof left !== "object" || typeof right !== "object") return false;

  const cached = pairs?.get(left)?.get(right);
  if (cached !== undefined) return cached;
  const result = compareObjects(left, right, pairs);
  if (pairs) {
    let rightPairs = pairs.get(left);
    if (!rightPairs) { rightPairs = new WeakMap(); pairs.set(left, rightPairs); }
    rightPairs.set(right, result);
  }
  return result;
}

function compareObjects(left: object, right: object, pairs?: WeakMap<object, WeakMap<object, boolean>>): boolean {
  if (Array.isArray(left) || Array.isArray(right)) {
    if (!Array.isArray(left) || !Array.isArray(right) || left.length !== right.length) return false;
    return left.every((value, index) => areJsonValuesEqual(value, right[index], pairs));
  }

  const leftRecord = left as Record<string, unknown>;
  const rightRecord = right as Record<string, unknown>;
  const leftKeys = Object.keys(leftRecord);
  const rightKeys = Object.keys(rightRecord);
  if (leftKeys.length !== rightKeys.length) return false;

  return leftKeys.every((key) =>
    Object.prototype.hasOwnProperty.call(rightRecord, key)
    && areJsonValuesEqual(leftRecord[key], rightRecord[key], pairs));
}
