import { Parser } from "web-tree-sitter";
import type { Language as TreeSitterLanguage } from "web-tree-sitter";
import type { Language } from "./languages";

/**
 * Creates a function that makes sure a language has a parser.
 *
 * Calls for the same language that overlap share one grammar load. Loading the
 * grammar twice yields two incompatible copies, and a tree parsed with one copy
 * cannot be reparsed incrementally by a parser using the other.
 * @param loadGrammar loads the tree-sitter grammar for a language module name
 */
export function createParserLoader(
  loadGrammar: (module: string) => Promise<TreeSitterLanguage>,
): (language: Language) => Promise<void> {
  const inFlight = new Map<Language, Promise<void>>();

  async function load(language: Language): Promise<void> {
    try {
      const grammar = await loadGrammar(language.module);
      const parser = new Parser();
      parser.setLanguage(grammar);
      language.parser = parser;
    } finally {
      // Cleared on failure too, so a later call can retry
      inFlight.delete(language);
    }
  }

  return (language) => {
    if (language.parser != null) {
      return Promise.resolve();
    }

    let pending = inFlight.get(language);
    if (pending == null) {
      pending = load(language);
      inFlight.set(language, pending);
    }
    return pending;
  };
}
