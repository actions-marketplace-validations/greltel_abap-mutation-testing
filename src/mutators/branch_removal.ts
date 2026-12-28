import { Expressions, Nodes, Statements, Structures } from "@abaplint/core";
import type { Mutator } from "./mutator.ts";
import { statementRemoval } from "./statement_removal.ts";

/** Statements whose code runs only in one case. A loop or TRY without its code says little about the tests. */
const BRANCHES = [
  Statements.If,
  Statements.ElseIf,
  Statements.Else,
  Statements.When,
  Statements.WhenOthers,
  Statements.WhenType,
  Statements.Catch,
];

/** Without these the code after the branch may not be valid. */
const DECLARATIONS = [
  Statements.Data,
  Statements.DataBegin,
  Statements.Constant,
  Statements.ConstantBegin,
  Statements.Static,
  Statements.StaticBegin,
  Statements.FieldSymbol,
  Statements.Type,
  Statements.TypeBegin,
  Statements.TypeEnum,
  Statements.TypeEnumBegin,
  Statements.Ranges,
  Statements.Tables,
];
const INLINE_DECLARATIONS = [Expressions.InlineData, Expressions.InlineFS];

/**
 * Takes out all code inside an IF, ELSEIF, ELSE, WHEN or CATCH, also if it only raises an exception or returns.
 * No condition can be changed so that such code never runs, and a test that never reaches it notices nothing.
 */
export const branchRemoval: Mutator = {
  name: "branch removal",
  find: (statement, body) =>
    body !== undefined && BRANCHES.some((type) => statement.get() instanceof type) && isWorthIt(body)
      ? [{ emptied: statement, body }]
      : [],
};

function isWorthIt(body: Nodes.StructureNode): boolean {
  const statements = body.findAllStatementNodes();
  return !statements.some(declares) && !isOneRemovableStatement(statements) && !isOneSimpleIf(body);
}

function declares(statement: Nodes.StatementNode): boolean {
  return (
    DECLARATIONS.some((type) => statement.get() instanceof type) ||
    INLINE_DECLARATIONS.some((declaration) => statement.findFirstExpression(declaration) !== undefined)
  );
}

/** Statement removal already takes it out, that is the same change. */
function isOneRemovableStatement(statements: readonly Nodes.StatementNode[]): boolean {
  const [only] = statements;
  return statements.length === 1 && only!.getColon() === undefined && statementRemoval.find(only!).length > 0;
}

/** An IF without ELSE as the only content: the same change is made to that IF. */
function isOneSimpleIf(body: Nodes.StructureNode): boolean {
  const content = body.getChildren().flatMap((normal) => (normal instanceof Nodes.StructureNode ? normal.getChildren() : []));
  const [only] = content;
  return (
    content.length === 1 &&
    only instanceof Nodes.StructureNode &&
    only.get() instanceof Structures.If &&
    only.findDirectStructure(Structures.ElseIf) === undefined &&
    only.findDirectStructure(Structures.Else) === undefined
  );
}
