"! <p class="shorttext" lang="EN">Known answers: removed branches</p>
CLASS zcl_known_branch DEFINITION
  PUBLIC FINAL
  CREATE PUBLIC.

  PUBLIC SECTION.
    METHODS size IMPORTING weight TYPE i RETURNING VALUE(result) TYPE string.
    METHODS color IMPORTING code TYPE string RETURNING VALUE(result) TYPE string.
    METHODS percent IMPORTING part TYPE i whole TYPE i RETURNING VALUE(result) TYPE i RAISING cx_parameter_invalid.

  PRIVATE SECTION.
    DATA large TYPE i.
    DATA heaviest TYPE i.
ENDCLASS.


CLASS zcl_known_branch IMPLEMENTATION.
  METHOD size.
    IF weight < 1. " => [<= killed] [>= killed] [emptied survived]
      " No test passes a weight below 1, so no test runs this
      RAISE EXCEPTION NEW cx_sy_zerodivide( ).
    ELSEIF weight <= 10. " => [< killed] [> killed] [emptied killed]
      result = `small`. " => [removed killed]
      RETURN.
    ELSE. " => [emptied survived]
      " A test runs this, but none checks what it counts
      large = large + 1. " => [- survived] [removed survived]
      heaviest = weight. " => [removed survived]
    ENDIF.
    result = `large`. " => [removed killed]
  ENDMETHOD.

  METHOD color.
    result = `unknown`. " => [removed survived]
    CASE code.
      WHEN `R`.
        " One statement, statement removal already takes it out
        result = `red`. " => [removed killed]
      WHEN `G`. " => [emptied killed]
        result = `green`. " => [removed killed]
        RETURN.
      WHEN OTHERS. " => [emptied survived]
        " No test passes another code
        RETURN.
    ENDCASE.
    result = to_upper( result ). " => [removed killed]
  ENDMETHOD.

  METHOD percent.
    TRY.
        result = part * 100 / whole. " => [/ killed] [* killed] [removed killed]
      CATCH cx_sy_zerodivide. " => [emptied killed]
        RAISE EXCEPTION NEW cx_parameter_invalid( ).
      CATCH cx_sy_arithmetic_overflow. " => [emptied survived]
        " No test passes such large numbers
        RETURN.
    ENDTRY.
  ENDMETHOD.
ENDCLASS.
