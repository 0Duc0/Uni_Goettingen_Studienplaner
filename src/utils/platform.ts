import { defaultIdFactory } from "../domain/factories";

/** Creates a cryptographically random local entity id on older WebKit versions too. */
export function createLocalId(prefix: string, compact = false): string {
  const value = defaultIdFactory(prefix);
  return compact ? value.replace(/-/g, "") : value;
}

/** Plans contain JSON-compatible data only; this fallback supports older system WebViews. */
export function cloneSerializable<T>(value: T): T {
  if (typeof globalThis.structuredClone === "function") {
    return globalThis.structuredClone(value);
  }
  return JSON.parse(JSON.stringify(value)) as T;
}
