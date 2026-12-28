import assert from "node:assert/strict";
import { test } from "node:test";
import { findMutations } from "../../src/mutators/mutator.ts";
import { predicate } from "../../src/mutators/predicate.ts";
import { mutatedLines, parseMethod } from "../helpers.ts";

test("predicate: IS and IS NOT are swapped for INITIAL, BOUND, ASSIGNED and SUPPLIED", () => {
  assert.deepEqual(mutatedLines(predicate, "IF a IS INITIAL.", "ENDIF."), ["IF a IS NOT INITIAL."]);
  assert.deepEqual(mutatedLines(predicate, "IF a IS NOT INITIAL.", "ENDIF."), ["IF a IS INITIAL."]);
  assert.deepEqual(mutatedLines(predicate, "CHECK ref IS BOUND AND <f> IS NOT ASSIGNED OR a is supplied."), [
    "CHECK ref IS NOT BOUND AND <f> IS NOT ASSIGNED OR a is supplied.",
    "CHECK ref IS BOUND AND <f> IS ASSIGNED OR a is supplied.",
    "CHECK ref IS BOUND AND <f> IS NOT ASSIGNED OR a is NOT supplied.",
  ]);
});

test("predicate: a NOT in front is the same as IS NOT, so it is the one that goes", () => {
  assert.deepEqual(mutatedLines(predicate, "CHECK NOT a IS INITIAL."), ["CHECK a IS INITIAL."]);
  assert.deepEqual(mutatedLines(predicate, "CHECK NOT a IS NOT INITIAL."), ["CHECK a IS NOT INITIAL."]);
});

test("predicate: line_exists gets a NOT or loses it, if it is the whole condition", () => {
  assert.deepEqual(mutatedLines(predicate, "CHECK line_exists( t[ 1 ] )."), ["CHECK NOT line_exists( t[ 1 ] )."]);
  assert.deepEqual(mutatedLines(predicate, "CHECK NOT LINE_EXISTS( t[ 1 ] )."), ["CHECK LINE_EXISTS( t[ 1 ] )."]);
  assert.deepEqual(mutatedLines(predicate, "CHECK line_exists( t[ 1 ] ) AND a IS INITIAL."), [
    "CHECK NOT line_exists( t[ 1 ] ) AND a IS INITIAL.",
    "CHECK line_exists( t[ 1 ] ) AND a IS NOT INITIAL.",
  ]);
});

test("predicate: conditions inside expressions and other statements count too", () => {
  assert.deepEqual(mutatedLines(predicate, "x = COND #( WHEN a IS INITIAL THEN 1 ELSE 2 )."), ["x = COND #( WHEN a IS NOT INITIAL THEN 1 ELSE 2 )."]);
  assert.deepEqual(mutatedLines(predicate, "x = xsdbool( a IS NOT INITIAL )."), ["x = xsdbool( a IS INITIAL )."]);
  assert.deepEqual(mutatedLines(predicate, "x = boolc( line_exists( t[ 1 ] ) )."), ["x = boolc( NOT line_exists( t[ 1 ] ) )."]);
  assert.deepEqual(mutatedLines(predicate, "ASSERT ref IS BOUND."), ["ASSERT ref IS NOT BOUND."]);
  assert.deepEqual(mutatedLines(predicate, "WHILE a IS INITIAL.", "ENDWHILE."), ["WHILE a IS NOT INITIAL."]);
});

test("predicate: the WHERE of a LOOP or DELETE, but not with a secondary key", () => {
  assert.deepEqual(mutatedLines(predicate, "LOOP AT t INTO x WHERE name IS INITIAL.", "ENDLOOP."), ["LOOP AT t INTO x WHERE name IS NOT INITIAL."]);
  assert.deepEqual(mutatedLines(predicate, "DELETE t WHERE name IS NOT INITIAL."), ["DELETE t WHERE name IS INITIAL."]);
  // There IS NOT INITIAL is not valid ABAP
  assert.deepEqual(mutatedLines(predicate, "LOOP AT t INTO x USING KEY by_name WHERE name IS INITIAL.", "ENDLOOP."), []);
  assert.deepEqual(mutatedLines(predicate, "DELETE t USING KEY by_name WHERE name IS INITIAL."), []);
  assert.deepEqual(mutatedLines(predicate, "LOOP AT t INTO x WHERE name IS INITIAL AND text = 'USING KEY'.", "ENDLOOP.").length, 1);
});

test("predicate: ABAP SQL, other predicates and other calls are left alone", () => {
  const lines = [
    "SELECT SINGLE id FROM ztab WHERE name IS NOT NULL AND text IS INITIAL INTO @x.",
    "CHECK ref IS INSTANCE OF zcl_x.",
    "CHECK ref IS NOT INSTANCE OF zcl_x.",
    "CHECK contains( val = s sub = `x` ).",
    "CHECK me->is_valid( ).",
    "CHECK NOT a = b.",
    "CHECK a BETWEEN 1 AND 2 OR a IN r.",
    "x = lines( t ).",
  ];
  assert.deepEqual(mutatedLines(predicate, ...lines), []);
});

test("predicate: a NOT that goes takes the blanks after it along", () => {
  const { file } = parseMethod("CHECK a IS NOT   INITIAL.", "CHECK b IS NOT", "  INITIAL.");
  assert.deepEqual(
    findMutations(file, [predicate]).map(({ original, replacement, after }) => [original, replacement, after]),
    [
      ["NOT   ", "", "CHECK a IS INITIAL."],
      ["NOT", "", "CHECK b IS"],
    ],
  );
});
