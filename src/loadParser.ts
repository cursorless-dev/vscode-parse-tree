import { Parser } from "web-tree-sitter";
import type { Language as TreeSitterLanguage } from "web-tree-sitter";
import type { Language } from "./languages";

/**
 * Creates a function that makes sure a language has a parser.
 * @param loadGrammar loads the tree-sitter grammar for a language module name
 */
export function createParserLoader(
  loadGrammar: (module: string) => Promise<TreeSitterLanguage>,
): (language: Language) => Promise<void> {
  return async (language) => {
    if (language.parser != null) {
      return;
    }

    const grammar = await loadGrammar(language.module);
    const parser = new Parser();
    parser.setLanguage(grammar);
    language.parser = parser;
  };
}
