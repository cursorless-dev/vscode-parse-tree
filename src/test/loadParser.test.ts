import assert from "node:assert/strict";
import { test } from "node:test";
import type { Language } from "web-tree-sitter";
import { createParserLoader } from "../loadParser";
import { loadGrammar } from "./helpers";

// Opening a file and showing its editor both ask for the language at nearly
// the same time. Each ask must not load its own copy of the grammar, because
// trees from one copy cannot be reparsed by a parser using another.
test("overlapping loads of one language share a single grammar load", async () => {
  let grammarLoads = 0;
  const load = createParserLoader(async (module) => {
    grammarLoads++;
    return loadGrammar(module);
  });
  const language = { module: "tree-sitter-json" };

  await Promise.all([load(language), load(language)]);

  assert.equal(grammarLoads, 1);
});

test("both overlapping callers see the same parser", async () => {
  const load = createParserLoader(loadGrammar);
  const language: { module: string; parser?: unknown } = {
    module: "tree-sitter-json",
  };
  const seen: unknown[] = [];

  await Promise.all([
    load(language as never).then(() => seen.push(language.parser)),
    load(language as never).then(() => seen.push(language.parser)),
  ]);

  assert.equal(seen[0], seen[1]);
  assert.notEqual(seen[0], undefined);
});

test("a failed load can be retried", async () => {
  let attempts = 0;
  const load = createParserLoader(async (module) => {
    attempts++;
    if (attempts === 1) {
      throw new Error("boom");
    }
    return loadGrammar(module) as Promise<Language>;
  });
  const language = { module: "tree-sitter-json" };

  await assert.rejects(load(language), /boom/);
  await load(language);

  assert.equal(attempts, 2);
});
