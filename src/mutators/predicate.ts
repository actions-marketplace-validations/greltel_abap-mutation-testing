import { Expressions, Nodes, type Token } from "@abaplint/core";
import type { Change, Mutator } from "./mutator.ts";

const PREDICATES = new Set(["INITIAL", "BOUND", "ASSIGNED", "SUPPLIED"]);

/** In ABAP SQL the database decides what is initial or null, and no repository had enough of it to learn from. */
const COMPARISONS = [Expressions.Compare, Expressions.ComponentCompare];

/**
 * Turns a check into its opposite: `IS INITIAL` to `IS NOT INITIAL`, the same for BOUND, ASSIGNED and SUPPLIED,
 * and `line_exists( )` to `NOT line_exists( )`. Such a check has no operator that the comparison mutators could change.
 */
export const predicate: Mutator = {
  name: "predicate",
  find: (statement) =>
    COMPARISONS.flatMap((comparison) => statement.findAllExpressionsRecursive(comparison))
      .filter((comparison) => comparison.get() instanceof Expressions.Compare || !usesKey(statement))
      .flatMap(opposite),
};

function opposite(comparison: Nodes.ExpressionNode): Change[] {
  const parts = comparison.getChildren();
  const tokens = parts.filter((part) => part instanceof Nodes.TokenNode).map((part) => part.getFirstToken());
  const words = tokens.map(upper);
  const added = words.includes("IS") ? addedToPredicate(tokens) : addedToLineExists(parts);
  if (added === undefined) {
    return [];
  }
  // NOT a IS INITIAL and a IS NOT INITIAL are the same, so either NOT goes
  const not = tokens[words.indexOf("NOT")];
  return [not === undefined ? added : { token: not, replacement: "" }];
}

function addedToPredicate(tokens: readonly Token[]): Change | undefined {
  const is = tokens.find((token) => upper(token) === "IS");
  return is !== undefined && PREDICATES.has(upper(tokens.at(-1)!)) ? { token: is, replacement: `${is.getStr()} NOT` } : undefined;
}

/** Only if the call is the whole condition. */
function addedToLineExists(parts: readonly (Nodes.ExpressionNode | Nodes.TokenNode)[]): Change | undefined {
  const expressions = parts.filter((part) => part instanceof Nodes.ExpressionNode);
  const [call] = expressions;
  if (expressions.length !== 1 || !(call!.get() instanceof Expressions.MethodCallChain)) {
    return undefined;
  }
  const name = call!.getFirstToken();
  return upper(name) === "LINE_EXISTS" ? { token: name, replacement: `NOT ${name.getStr()}` } : undefined;
}

/** With a secondary key the WHERE of a LOOP or DELETE accepts IS INITIAL, but not IS NOT INITIAL. */
function usesKey(statement: Nodes.StatementNode): boolean {
  const words = statement.getTokens().map(upper);
  return words.some((word, index) => word === "USING" && words[index + 1] === "KEY");
}

function upper(token: Token): string {
  return token.getStr().toUpperCase();
}
