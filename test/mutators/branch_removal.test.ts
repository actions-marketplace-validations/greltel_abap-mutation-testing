import assert from "node:assert/strict";
import { test } from "node:test";
import { branchRemoval } from "../../src/mutators/branch_removal.ts";
import { applyMutation, findMutations } from "../../src/mutators/mutator.ts";
import { parseMethod } from "../helpers.ts";

/** Returns the statement of every branch that loses its code. */
function emptied(...statements: string[]): string[] {
  return findMutations(parseMethod(...statements).file, [branchRemoval]).map((mutation) => mutation.before);
}

test("branch removal: the code inside IF, ELSEIF and ELSE", () => {
  const branches = emptied("IF a > b.", "  x = 1.", "  y = 2.", "ELSEIF a = b.", "  x = 3.", "  y = 4.", "ELSE.", "  x = 5.", "  y = 6.", "ENDIF.");
  assert.deepEqual(branches, ["IF a > b.", "ELSEIF a = b.", "ELSE."]);
});

test("branch removal: the code inside WHEN and WHEN OTHERS, also of CASE TYPE OF", () => {
  assert.deepEqual(emptied("CASE a.", "  WHEN 1 OR 2.", "    x = 1.", "    y = 2.", "  WHEN OTHERS.", "    x = 3.", "    y = 4.", "ENDCASE."), [
    "WHEN 1 OR 2.",
    "WHEN OTHERS.",
  ]);
  assert.deepEqual(
    emptied("CASE TYPE OF ref.", "  WHEN TYPE zcl_x INTO DATA(found).", "    x = 1.", "    y = 2.", "  WHEN OTHERS.", "    RETURN.", "ENDCASE."),
    ["WHEN TYPE zcl_x INTO DATA(found).", "WHEN OTHERS."],
  );
});

test("branch removal: the code inside CATCH, but not inside TRY or CLEANUP", () => {
  const lines = ["TRY.", "    x = 1.", "    y = 2.", "  CATCH zcx_x INTO DATA(error).", "    x = 3.", "    y = 4.", "  CLEANUP.", "    x = 5.", "    y = 6.", "ENDTRY."];
  assert.deepEqual(emptied(...lines), ["CATCH zcx_x INTO DATA(error)."]);
});

test("branch removal: code that only raises an exception or returns, no other mutant reaches it", () => {
  const lines = ["IF a IS INITIAL.", "  RAISE EXCEPTION NEW zcx_x( ).", "ELSEIF b IS INITIAL.", "  RETURN.", "ELSE.", "  EXIT.", "ENDIF."];
  assert.deepEqual(emptied(...lines), ["IF a IS INITIAL.", "ELSEIF b IS INITIAL.", "ELSE."]);
});

test("branch removal: loops are left alone", () => {
  assert.deepEqual(emptied("LOOP AT t INTO x.", "  y = 1.", "  z = 2.", "ENDLOOP.", "DO 3 TIMES.", "  y = 1.", "  z = 2.", "ENDDO.", "WHILE a > b.", "  y = 1.", "  z = 2.", "ENDWHILE."), []);
});

test("branch removal: an empty branch stays", () => {
  assert.deepEqual(emptied("IF a > b.", "  \" nothing to do", "ELSE.", "ENDIF.", "TRY.", "    x = 1.", "  CATCH zcx_x.", "ENDTRY."), []);
});

test("branch removal: one statement that statement removal takes out is not taken out twice", () => {
  assert.deepEqual(emptied("IF a > b.", "  x = 1.", "ELSE.", "  obj->run( ).", "ENDIF."), []);
  // Statement removal leaves these alone
  assert.deepEqual(emptied("IF a > b.", "  CLEAR: x, y.", "ELSEIF a = b.", "  DATA(z) = 1.", "ELSE.", "  WRITE x.", "ENDIF."), ["IF a > b.", "ELSE."]);
});

test("branch removal: a branch that declares something stays, the code after it can need it", () => {
  const branches = emptied(
    ...["IF a > b.", "  DATA(x) = 1.", "  y = x.", "ELSEIF a = b.", "  DATA z TYPE i.", "  z = 1.", "ELSE.", "  FIELD-SYMBOLS <f> TYPE i.", "  y = 1.", "ENDIF."],
    ...["IF a < b.", "  LOOP AT t ASSIGNING FIELD-SYMBOL(<l>).", "    y = <l>.", "  ENDLOOP.", "  y = 2.", "ENDIF."],
  );
  assert.deepEqual(branches, []);
});

test("branch removal: an IF without ELSE as the only code of a branch is the one that is emptied", () => {
  assert.deepEqual(emptied("IF a > b.", "  IF a > 1.", "    x = 1.", "    y = 2.", "  ENDIF.", "ENDIF."), ["IF a > 1."]);
  const withElse = ["IF a > b.", "  IF a > 1.", "    x = 1.", "    y = 2.", "  ELSE.", "    RETURN.", "  ENDIF.", "ENDIF."];
  assert.deepEqual(emptied(...withElse), ["IF a > b.", "IF a > 1.", "ELSE."]);
});

test("branch removal: a branch with code from a macro stays", () => {
  assert.deepEqual(emptied("DEFINE _m.", "  CLEAR &1.", "END-OF-DEFINITION.", "IF a > b.", "  _m a.", "  x = 1.", "ENDIF."), []);
});

test("branch removal: the statement stays and its code goes, with comments, and all other code keeps its row", () => {
  const { file, source } = parseMethod("x = 0.  IF a > b. x = 1.", "  \" comment", "  y = 2.  ELSE.", "  RETURN.", "ENDIF.");
  const [first, second] = findMutations(file, [branchRemoval]);
  assert.deepEqual([first!.before, first!.after], ["IF a > b.", "(code inside removed)"]);
  assert.deepEqual([first!.row, first!.column, first!.endRow], [7, 9, 9]);
  assert.deepEqual(applyMutation(source, first!).split("\n").slice(6, 11), ["x = 0.  IF a > b. ", "", "  ELSE.", "  RETURN.", "ENDIF."]);
  assert.deepEqual([second!.row, second!.endRow], [9, 10]);
  assert.deepEqual(applyMutation(source, second!).split("\n").slice(8, 11), ["  y = 2.  ELSE.", "  ", "ENDIF."]);
});
