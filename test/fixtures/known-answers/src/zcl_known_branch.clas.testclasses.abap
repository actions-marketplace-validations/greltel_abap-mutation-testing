CLASS ltc_test DEFINITION FINAL
  FOR TESTING RISK LEVEL HARMLESS DURATION SHORT.

  PRIVATE SECTION.
    METHODS size FOR TESTING.
    METHODS color FOR TESTING.
    METHODS percent FOR TESTING RAISING cx_static_check.
    METHODS percent_of_nothing FOR TESTING.
ENDCLASS.


CLASS ltc_test IMPLEMENTATION.
  METHOD size.
    DATA(branch) = NEW zcl_known_branch( ).
    cl_abap_unit_assert=>assert_equals( exp = `small` act = branch->size( 1 ) ).
    cl_abap_unit_assert=>assert_equals( exp = `small` act = branch->size( 10 ) ).
    cl_abap_unit_assert=>assert_equals( exp = `large` act = branch->size( 11 ) ).
  ENDMETHOD.

  METHOD color.
    DATA(branch) = NEW zcl_known_branch( ).
    cl_abap_unit_assert=>assert_equals( exp = `RED` act = branch->color( `R` ) ).
    cl_abap_unit_assert=>assert_equals( exp = `green` act = branch->color( `G` ) ).
  ENDMETHOD.

  METHOD percent.
    cl_abap_unit_assert=>assert_equals( exp = 25 act = NEW zcl_known_branch( )->percent( part = 1 whole = 4 ) ).
  ENDMETHOD.

  METHOD percent_of_nothing.
    TRY.
        NEW zcl_known_branch( )->percent( part = 1 whole = 0 ).
        cl_abap_unit_assert=>fail( ).
      CATCH cx_parameter_invalid ##NO_HANDLER.
    ENDTRY.
  ENDMETHOD.
ENDCLASS.
