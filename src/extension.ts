import path from "node:path";
import type {
  ExtensionContext,
  TextDocument,
  TextDocumentChangeEvent,
  Uri,
  Location,
} from "vscode";
import { window, workspace } from "vscode";
import type { Tree, Node } from "web-tree-sitter";
import { Parser, Query, Language as TreeSitterLanguage } from "web-tree-sitter";
import {
  DeprecatedError,
  LanguageStillLoadingError,
  UnsupportedLanguageError,
} from "./errors";
import { languages } from "./languages";
import { Trees } from "./Trees";
import {
  getOpenDocument,
  getWasmPath,
  isDocumentVisible,
  parseDocument,
} from "./utils";

interface ReturnValue {
  loadLanguage: (languageId: string) => Promise<boolean>;
  createQuery: (languageId: string, source: string) => Query | undefined;
  getTreeForUri: (uri: Uri) => Tree;
  getTree: (document: TextDocument) => Tree;
  getNodeAtLocation: (location: Location) => Node | null;
  getLanguage: () => never;
  registerLanguage: () => never;
}

// For some reason this crashes if we put it inside activate
// Fix: this isn't a field, suppress package member coloring like Go
const initParser = Parser.init();

export function activate(context: ExtensionContext): ReturnValue {
  // Parse of all visible documents
  const trees = new Trees();

  /**
   * Load the parser model for a given language
   * @param languageId The vscode language id of the language to load
   * @returns a promise resolving to boolean an indicating whether the language could be loaded
   */
  async function loadLanguage(languageId: string): Promise<boolean> {
    const language = Object.hasOwn(languages, languageId)
      ? languages[languageId]
      : undefined;

    // Language without a parser, e.g. plaintext
    if (language == null) {
      return false;
    }

    // Already loading or loaded
    if (language.parserPromise != null) {
      await language.parserPromise;
      return true;
    }

    language.parserPromise = loadModule(language.module);

    try {
      language.parser = await language.parserPromise;
    } catch (error) {
      delete language.parserPromise;
      throw error;
    }

    return true;
  }

  /**
   * Load the WebAssembly module for a given language
   * @param moduleName the name of the module to load
   * @returns a promise resolving to the parser for the language
   */
  async function loadModule(moduleName: string): Promise<Parser> {
    const absolute = getWasmPath(context.extensionPath, moduleName);
    const wasm = path.relative(process.cwd(), absolute);

    await initParser;

    const lang = await TreeSitterLanguage.load(wasm);
    const parser = new Parser();
    parser.setLanguage(lang);

    return parser;
  }

  /**
   * Open a document and parse it, returning the resulting tree
   * @param document the document to open
   * @returns the resulting tree, or undefined if the language couldn't be loaded
   */
  async function openDocument(
    document: TextDocument,
  ): Promise<Tree | undefined> {
    const uriString = document.uri.toString();
    let tree = trees.get(uriString);

    // Document is already opened
    if (tree != null) {
      return tree;
    }

    // Couldn't load language, skip opening document
    if (!(await loadLanguage(document.languageId))) {
      return undefined;
    }

    const language = languages[document.languageId];

    if (language?.parser == null) {
      throw new Error(`No parser for language ${document.languageId}`);
    }

    tree = parseDocument(language.parser, document);

    trees.set(uriString, tree);

    return tree;
  }

  /**
   * Get the parse tree for a given document, parsing it if necessary
   * @param document the document to get the tree for
   * @returns the parse tree for the document
   */
  function getTreeForUri(uri: Uri): Tree {
    const uriString = uri.toString();
    let tree = trees.get(uriString);

    // Document is already opened
    if (tree != null) {
      return tree;
    }

    const document = getOpenDocument(uri);
    const language = languages[document.languageId];

    // Language without a parser, e.g. plaintext
    if (language == null) {
      throw new UnsupportedLanguageError(document.languageId);
    }

    // Language definition exists, but the parser is not loaded. Could be a race
    // condition or a disabled language.
    if (language.parser == null) {
      throw new LanguageStillLoadingError(document.languageId);
    }

    tree = parseDocument(language.parser, document);
    trees.set(uriString, tree);
    return tree;
  }

  // NOTE: if you make this an async function, it seems to cause edit anomalies
  function onChange(edit: TextDocumentChangeEvent): void {
    const language = languages[edit.document.languageId];
    if (language?.parser != null) {
      trees.updateTree(language.parser, edit);
    }
  }

  async function openAllVisibleDocuments(): Promise<void> {
    for (const editor of window.visibleTextEditors) {
      // oxlint-disable-next-line no-await-in-loop
      await openDocument(editor.document);
    }
  }

  async function openDocumentIfVisible(document: TextDocument): Promise<void> {
    if (isDocumentVisible(document)) {
      await openDocument(document);
    }
  }

  function closeDocument(document: TextDocument): void {
    trees.delete(document.uri.toString());
  }

  context.subscriptions.push(
    window.onDidChangeVisibleTextEditors(openAllVisibleDocuments),
    workspace.onDidChangeTextDocument(onChange),
    workspace.onDidCloseTextDocument(closeDocument),
    workspace.onDidOpenTextDocument(openDocumentIfVisible),
  );

  // Don't wait for the initial load, it takes too long to inspect the themes and causes VSCode extension host to hang
  void openAllVisibleDocuments();

  return {
    loadLanguage,
    createQuery,
    getTreeForUri,

    getTree(document: TextDocument) {
      return getTreeForUri(document.uri);
    },

    getNodeAtLocation(location: Location) {
      return getTreeForUri(location.uri).rootNode.descendantForPosition({
        row: location.range.start.line,
        column: location.range.start.character,
      });
    },

    getLanguage() {
      throw new DeprecatedError("getLanguage");
    },
    registerLanguage() {
      throw new DeprecatedError("registerLanguage");
    },
  };
}

/**
 * Create a tree-sitter query for a given language and query source
 * @param languageId the vscode language id of the language to create the query for
 * @param source the source of the query
 * @returns the created query, or undefined if the language couldn't be loaded
 */
function createQuery(languageId: string, source: string): Query | undefined {
  const language = languages[languageId]?.parser?.language;
  if (language == null) {
    return undefined;
  }
  return new Query(language, source);
}
