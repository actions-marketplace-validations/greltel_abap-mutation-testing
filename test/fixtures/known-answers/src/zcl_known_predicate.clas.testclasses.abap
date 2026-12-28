CLASS ltc_test DEFINITION FINAL
  FOR TESTING RISK LEVEL HARMLESS DURATION SHORT.

  PRIVATE SECTION.
    DATA predicate TYPE REF TO zcl_known_predicate.

    METHODS setup.
    METHODS greeting FOR TESTING.
    METHODS visit FOR TESTING.
    METHODS label FOR TESTING.
    METHODS length FOR TESTING.
    METHODS first FOR TESTING.
    METHODS price FOR TESTING.
    METHODS has_name FOR TESTING.
    METHODS with_name FOR TESTING.
    METHODS count_named FOR TESTING.
ENDCLASS.


CLASS ltc_test IMPLEMENTATION.
  METHOD setup.
    predicate = NEW #( ).
  ENDMETHOD.

  METHOD greeting.
    cl_abap_unit_assert=>assert_equals( exp = `Hello` act = predicate->greeting( `` ) ).
    cl_abap_unit_assert=>assert_equals( exp = `Hello Ada` act = predicate->greeting( `Ada` ) ).
  ENDMETHOD.

  METHOD visit.
    cl_abap_unit_assert=>assert_equals( exp = `Welcome Ada` act = predicate->visit( `Ada` ) ).
  ENDMETHOD.

  METHOD label.
    cl_abap_unit_assert=>assert_equals( exp = `nobody` act = predicate->label( `` ) ).
    cl_abap_unit_assert=>assert_equals( exp = `Ada` act = predicate->label( `Ada` ) ).
  ENDMETHOD.

  METHOD length.
    cl_abap_unit_assert=>assert_equals( exp = 0 act = predicate->length( ) ).
    cl_abap_unit_assert=>assert_equals( exp = 3 act = predicate->length( NEW string( `Ada` ) ) ).
  ENDMETHOD.

  METHOD first.
    cl_abap_unit_assert=>assert_equals( exp = `` act = predicate->first( VALUE #( ) ) ).
    cl_abap_unit_assert=>assert_equals( exp = `Ada` act = predicate->first( VALUE #( ( `Ada` ) ( `Bob` ) ) ) ).
  ENDMETHOD.

  METHOD price.
    cl_abap_unit_assert=>assert_equals( exp = 10 act = predicate->price( net = 10 ) ).
    cl_abap_unit_assert=>assert_equals( exp = 12 act = predicate->price( net = 10 tax = 2 ) ).
  ENDMETHOD.

  METHOD has_name.
    cl_abap_unit_assert=>assert_true( predicate->has_name( names = VALUE #( ( `Ada` ) ) name = `Ada` ) ).
    cl_abap_unit_assert=>assert_false( predicate->has_name( names = VALUE #( ( `Ada` ) ) name = `Bob` ) ).
  ENDMETHOD.

  METHOD with_name.
    cl_abap_unit_assert=>assert_equals( exp = VALUE zcl_known_predicate=>names( ( `Ada` ) ( `Bob` ) )
                                        act = predicate->with_name( names = VALUE #( ( `Ada` ) ) name = `Bob` ) ).
    cl_abap_unit_assert=>assert_equals( exp = VALUE zcl_known_predicate=>names( ( `Ada` ) )
                                        act = predicate->with_name( names = VALUE #( ( `Ada` ) ) name = `Ada` ) ).
  ENDMETHOD.

  METHOD count_named.
    cl_abap_unit_assert=>assert_equals( exp = 2 act = predicate->count_named( VALUE #( ( `Ada` ) ( `` ) ( `Bob` ) ) ) ).
  ENDMETHOD.
ENDCLASS.
