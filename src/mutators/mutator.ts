import { type ABAPFile, Expressions, Nodes, Statements, Structures, type Token, VirtualPosition } from "@abaplint/core";

/** What the reader sees in place of a statement that was taken out. */
export const REMOVED = "(statement removed)";

/** What the reader sees in place of the code inside a branch that was taken out. */
export const EMPTIED = "(code inside removed)";

/** Another text for one token, a statement to take out, or a statement that loses the code inside it. */
export type Change =
  | { token: Token; replacement: string }
  | { removed: Nodes.StatementNode }
  | { emptied: Nodes.StatementNode; body: Nodes.StructureNode };

/** Finds what it can change in a statement. It never sees raw text. */
export interface Mutator {
  readonly name: string;
  /** The body is the code inside the statement, if it opens a block: the branch of an IF, the content of a LOOP. */
  find(statement: Nodes.StatementNode, body?: Nodes.StructureNode): Change[];
}

/** One change to the source of a file. Rows and columns start at 1. */
export interface Mutation {
  mutator: string;
  row: number;
  column: number;
  /** The last row it touches, a statement can have several. */
  endRow: number;
  original: string;
  replacement: string;
  /** For the reader: the code without and with the change, each on one line. */
  before: string;
  after: string;
}

/** Runs the mutators on the method bodies of a file and returns every possible change to its source once. */
export function findMutations(file: ABAPFile, mutators: readonly Mutator[]): Mutation[] {
  const source = file.getRaw();
  const bodies = bodiesOf(file);
  const mutations = new Map<string, Mutation>();
  for (const statement of methodStatements(file)) {
    for (const mutator of mutators) {
      for (const change of mutator.find(statement, bodies.get(statement))) {
        const mutation = mutationOf(source, change);
        if (mutation !== undefined) {
          // In a chained statement (CHECK a > : b, c.) several statements share the tokens before the colon
          const key = [mutator.name, mutation.row, mutation.column, mutation.replacement].join();
          mutations.set(key, { mutator: mutator.name, ...mutation });
        }
      }
    }
  }
  return [...mutations.values()];
}

/** Returns the source with the mutation in it. */
export function applyMutation(source: string, mutation: Pick<Mutation, "row" | "column" | "original" | "replacement">): string {
  const { row, column, original, replacement } = mutation;
  const start = offsetOf(source, row, column);
  if (!source.startsWith(original, start)) {
    throw new Error(`Expected "${original}" in row ${row}, column ${column}`);
  }
  return source.slice(0, start) + replacement + source.slice(start + original.length);
}

function mutationOf(source: string, change: Change): Omit<Mutation, "mutator"> | undefined {
  if ("removed" in change) {
    return removal(source, change.removed);
  }
  return "emptied" in change ? emptying(source, change.emptied, change.body) : replacement(source, change);
}

function replacement(source: string, change: { token: Token; replacement: string }): Omit<Mutation, "mutator"> | undefined {
  const { token } = change;
  if (isFromMacro(token)) {
    return undefined;
  }
  const row = token.getRow();
  // A token that goes takes the blanks after it along, so NOT leaves no gap
  const blanks = change.replacement === "" ? /^[ \t]*/.exec(source.slice(endOf(source, token)))![0] : "";
  const place = { row, column: token.getCol(), endRow: row, original: token.getStr() + blanks, replacement: change.replacement };
  const line = (text: string) => text.split("\n")[row - 1]!.trim();
  return { ...place, before: line(source), after: line(applyMutation(source, place)) };
}

function removal(source: string, statement: Nodes.StatementNode): Omit<Mutation, "mutator"> | undefined {
  const first = statement.getFirstToken();
  const last = statement.getLastToken();
  // The parts of a chained statement (CLEAR: a, b.) cannot be taken out one by one
  if (isFromMacro(first) || isFromMacro(last) || statement.getColon() !== undefined) {
    return undefined;
  }
  const original = source.slice(startOf(source, first), endOf(source, last));
  return {
    row: first.getRow(),
    column: first.getCol(),
    endRow: last.getRow(),
    original,
    replacement: blank(original),
    before: statement.concatTokens(),
    after: REMOVED,
  };
}

/**
 * The statement itself stays and is where the mutation starts, so the report shows it next to the other changes
 * of its line, and a pull request that changes the statement or anything inside it gets the mutant.
 */
function emptying(source: string, statement: Nodes.StatementNode, body: Nodes.StructureNode): Omit<Mutation, "mutator"> | undefined {
  const first = statement.getFirstToken();
  const tokens = [first, statement.getLastToken(), ...body.findAllStatementNodes().flatMap((inside) => inside.getTokens())];
  if (tokens.some(isFromMacro)) {
    return undefined;
  }
  const start = startOf(source, first);
  const bodyStart = startOf(source, body.getFirstToken());
  const end = endOf(source, body.getLastToken());
  return {
    row: first.getRow(),
    column: first.getCol(),
    endRow: body.getLastToken().getRow(),
    original: source.slice(start, end),
    replacement: source.slice(start, bodyStart) + blank(source.slice(bodyStart, end)),
    before: statement.concatTokens(),
    after: EMPTIED,
  };
}

/** The line breaks stay, so all other code keeps its row. */
function blank(code: string): string {
  return code.replace(/[^\r\n]/g, "");
}

/** A token from a macro has the position of the macro call, there is nothing to change there. */
function isFromMacro(token: Token): boolean {
  return token.getStart() instanceof VirtualPosition;
}

function startOf(source: string, token: Token): number {
  return offsetOf(source, token.getRow(), token.getCol());
}

function endOf(source: string, token: Token): number {
  return startOf(source, token) + token.getStr().length;
}

function offsetOf(source: string, row: number, column: number): number {
  let lineStart = 0;
  for (let line = 1; line < row; line++) {
    lineStart = source.indexOf("\n", lineStart) + 1;
  }
  return lineStart + column - 1;
}

/** The code inside every statement that opens a block, by that statement. */
function bodiesOf(file: ABAPFile): ReadonlyMap<Nodes.StatementNode, Nodes.StructureNode> {
  const bodies = new Map<Nodes.StatementNode, Nodes.StructureNode>();
  const visit = (structure: Nodes.StructureNode) => {
    const [opening] = structure.getChildren();
    const body = structure.findDirectStructure(Structures.Body);
    if (opening instanceof Nodes.StatementNode && body !== undefined) {
      bodies.set(opening, body);
    }
    for (const child of structure.getChildren()) {
      if (child instanceof Nodes.StructureNode) {
        visit(child);
      }
    }
  };
  const structure = file.getStructure();
  if (structure !== undefined) {
    visit(structure);
  }
  return bodies;
}

/**
 * The definition of a class is left alone: other classes depend on it, and only the class itself is transpiled again.
 * Test classes are not the code under test.
 */
function methodStatements(file: ABAPFile): Nodes.StatementNode[] {
  const testClasses = new Set(
    file
      .getInfo()
      .listClassDefinitions()
      .filter((definition) => definition.isForTesting)
      .map((definition) => definition.name.toUpperCase()),
  );
  let insideTestClass = false;
  let insideMethod = false;
  return file.getStatements().filter((statement) => {
    const type = statement.get();
    if (type instanceof Statements.ClassImplementation) {
      const name = statement.findFirstExpression(Expressions.ClassName)?.concatTokens().toUpperCase();
      insideTestClass = name !== undefined && testClasses.has(name);
    } else if (type instanceof Statements.MethodImplementation) {
      insideMethod = true;
    } else if (type instanceof Statements.EndMethod) {
      insideMethod = false;
    }
    return insideMethod && !insideTestClass;
  });
}
