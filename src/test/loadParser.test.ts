import assert from "node:assert/strict";
import { test } from "node:test";
import type { Language } from "../languages";
import { createParserLoader } from "../loadParser";
import { loadGrammar } from "./helpers";

// Opening a file and showing its editor both ask for the language at nearly
// the same time. Each ask must not load its own copy of the grammar, because
// trees from one copy cannot be reparsed by a parser using another.
void test("overlapping loads of one language share a single grammar load", async () => {
  let grammarLoads = 0;
  const load = createParserLoader((module) => {
    grammarLoads++;
    return loadGrammar(module);
  });

  const language = { module: "tree-sitter-json" };

  await Promise.all([load(language), load(language)]);

  assert.equal(grammarLoads, 1);
});

void test("both overlapping callers see the same parser", async () => {
  const load = createParserLoader(loadGrammar);
  const language: Language = {
    module: "tree-sitter-json",
  };
  const seen: unknown[] = [];

  await Promise.all([
    load(language).then(() => seen.push(language.parser)),
    load(language).then(() => seen.push(language.parser)),
  ]);

  assert.equal(seen[0], seen[1]);
  assert.notEqual(seen[0], undefined);
});

void test("a failed load can be retried", async () => {
  let attempts = 0;
  const load = createParserLoader((module) => {
    attempts++;
    if (attempts === 1) {
      return Promise.reject(new Error("boom"));
    }
    return loadGrammar(module);
  });

  const language = { module: "tree-sitter-json" };

  await assert.rejects(load(language), /boom/u);
  await load(language);

  assert.equal(attempts, 2);
});
