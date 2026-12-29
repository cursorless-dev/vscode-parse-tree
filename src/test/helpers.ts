import path from "node:path";
import { Language, Parser } from "web-tree-sitter";

const wasmDir = path.join(
  __dirname,
  "../../node_modules/@cursorless/tree-sitter-wasms/out",
);

let initialised: Promise<void> | undefined;

export function initParser(): Promise<void> {
  initialised ??= Parser.init();
  return initialised;
}

export async function loadGrammar(module: string): Promise<Language> {
  await initParser();
  return Language.load(path.join(wasmDir, `${module}.wasm`));
}
