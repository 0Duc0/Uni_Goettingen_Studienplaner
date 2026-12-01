/** Minimal test-only declarations; the production bundle contains no Node API. */
declare module "node:fs/promises" {
  export function readdir(path: string | URL): Promise<string[]>;
  export function readFile(path: string | URL, encoding: "utf8"): Promise<string>;
}
