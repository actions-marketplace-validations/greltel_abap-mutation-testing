"! <p class="shorttext" lang="EN">Known answers: predicates</p>
CLASS zcl_known_predicate DEFINITION
  PUBLIC FINAL
  CREATE PUBLIC.

  PUBLIC SECTION.
    TYPES names TYPE STANDARD TABLE OF string WITH EMPTY KEY.

    METHODS greeting IMPORTING name TYPE string RETURNING VALUE(result) TYPE string.
    METHODS visit IMPORTING name TYPE string RETURNING VALUE(result) TYPE string.
    METHODS label IMPORTING name TYPE string RETURNING VALUE(result) TYPE string.
    METHODS length IMPORTING text TYPE REF TO string OPTIONAL RETURNING VALUE(result) TYPE i.
    METHODS first IMPORTING names TYPE names RETURNING VALUE(result) TYPE string.
    METHODS price IMPORTING net TYPE i tax TYPE i OPTIONAL RETURNING VALUE(result) TYPE i.
    METHODS has_name IMPORTING names TYPE names name TYPE string RETURNING VALUE(result) TYPE abap_bool.
    METHODS with_name IMPORTING names TYPE names name TYPE string RETURNING VALUE(result) TYPE names.
    METHODS count_named IMPORTING names TYPE names RETURNING VALUE(result) TYPE i.

  PRIVATE SECTION.
    DATA visitors TYPE i.
ENDCLASS.


CLASS zcl_known_predicate IMPLEMENTATION.
  METHOD greeting.
    IF name IS INITIAL. " => [IS NOT killed]
      result = `Hello`. " => [removed killed]
    ELSE.
      result = |Hello { name }|. " => [removed killed]
    ENDIF.
  ENDMETHOD.

  METHOD visit.
    " A test runs this, but nothing reads the counter
    IF name IS NOT INITIAL. " => [no NOT survived]
      visitors = visitors + 1. " => [- survived] [removed survived]
    ENDIF.
    result = |Welcome { name }|. " => [removed killed]
  ENDMETHOD.

  METHOD label.
    result = COND #( WHEN name IS INITIAL THEN `nobody` ELSE name ). " => [IS NOT killed] [removed killed]
  ENDMETHOD.

  METHOD length.
    IF text IS BOUND. " => [IS NOT killed]
      result = strlen( text->* ). " => [removed killed]
    ENDIF.
  ENDMETHOD.

  METHOD first.
    READ TABLE names INDEX 1 ASSIGNING FIELD-SYMBOL(<name>).
    IF <name> IS ASSIGNED. " => [IS NOT killed]
      result = <name>. " => [removed killed]
    ENDIF.
  ENDMETHOD.

  METHOD price.
    result = net. " => [removed killed]
    IF tax IS SUPPLIED. " => [IS NOT killed]
      result = net + tax. " => [- killed] [removed killed]
    ENDIF.
  ENDMETHOD.

  METHOD has_name.
    IF line_exists( names[ table_line = name ] ). " => [NOT line_exists killed]
      result = abap_true. " => [abap_false killed] [removed killed]
    ENDIF.
  ENDMETHOD.

  METHOD with_name.
    result = names. " => [removed killed]
    IF NOT line_exists( result[ table_line = name ] ). " => [no NOT killed]
      INSERT name INTO TABLE result. " => [removed killed]
    ENDIF.
  ENDMETHOD.

  METHOD count_named.
    LOOP AT names TRANSPORTING NO FIELDS WHERE table_line IS NOT INITIAL. " => [no NOT killed]
      result = result + 1. " => [- killed] [removed killed]
    ENDLOOP.
  ENDMETHOD.
ENDCLASS.
