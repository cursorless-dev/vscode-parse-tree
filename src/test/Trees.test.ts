import assert from "node:assert/strict";
import { test } from "node:test";
import type { TextDocumentChangeEvent } from "vscode";
import { Parser } from "web-tree-sitter";
import { Trees } from "../Trees";
import { loadGrammar } from "./helpers";

const uri = "file:///doc.json";

function makeEdit(
  text: string,
  change: { offset: number; length: number; text: string },
): TextDocumentChangeEvent {
  // oxlint-disable-next-line typescript/no-unsafe-type-assertion
  return {
    document: {
      uri: { toString: () => uri },
      getText: () => text,
      positionAt: (offset: number) => {
        const before = text.slice(0, offset).split("\n");
        return { line: before.length - 1, character: before.at(-1)?.length };
      },
    },
    contentChanges: [
      {
        rangeOffset: change.offset,
        rangeLength: change.length,
        text: change.text,
      },
    ],
  } as unknown as TextDocumentChangeEvent;
}

// Two grammar copies are what a double load leaves behind: the stored tree
// came from the first copy, and later edits are parsed by the second.
async function parserOverOwnGrammarCopy(): Promise<Parser> {
  const grammar = await loadGrammar("tree-sitter-json");
  const parser = new Parser();
  parser.setLanguage(grammar);
  return parser;
}

void test("updateTree stores a fresh parse when the incremental reparse fails across grammar copies", async () => {
  const first = await parserOverOwnGrammarCopy();
  const second = await parserOverOwnGrammarCopy();
  const before = '{"a": 1}';
  const after = '{"a": 1, "b": 2}';
  const trees = new Trees();
  const initialTree = first.parse(before);

  if (initialTree == null) {
    throw new Error("Failed to parse initial tree");
  }

  trees.set(uri, initialTree);

  trees.updateTree(
    second,
    makeEdit(after, { offset: 7, length: 0, text: ', "b": 2' }),
  );

  const updatedTree = trees.get(uri);

  if (updatedTree == null) {
    throw new Error("Failed to update tree");
  }

  assert.equal(updatedTree.rootNode.text, after);
});
