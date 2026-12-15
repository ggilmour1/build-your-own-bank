Feature: Regulator check
  At the end of every quarter the regulator checks each bank's safety buffer.
  Green: no action. Amber: a warning, and a second amber quarter in a row costs £0.2m.
  Red: a £0.5m fine and no new loans next quarter.

  Scenario Outline: A green quarter brings no action
    Given a <type> bank with a green safety buffer
    When the regulator checks the bank
    Then it is fined £0m
    And it may lend next quarter
    And the quarter counts as green

    Examples:
      | type        |
      | traditional |
      | challenger  |

  Scenario Outline: A first amber quarter is only a warning
    Given a <type> bank with an amber safety buffer
    And its previous quarter was green
    When the regulator checks the bank
    Then it is fined £0m
    And it may lend next quarter
    And it has been amber for 1 quarter in a row

    Examples:
      | type        |
      | traditional |
      | challenger  |

  Scenario Outline: A second amber quarter in a row is fined
    Given a <type> bank with an amber safety buffer
    And its previous quarter was amber
    When the regulator checks the bank
    Then it is fined £0.2m
    And it may lend next quarter
    And it has been amber for 2 quarters in a row

    Examples:
      | type        |
      | traditional |
      | challenger  |

  Scenario Outline: A red quarter is fined and blocks new lending
    Given a <type> bank with a red safety buffer
    When the regulator checks the bank
    Then it is fined £0.5m
    And it may not lend next quarter

    Examples:
      | type        |
      | traditional |
      | challenger  |

  Scenario: Getting back to green ends an amber run
    Given a traditional bank with a green safety buffer
    And its previous quarter was amber
    When the regulator checks the bank
    Then it is fined £0m
    And it has been amber for 0 quarters in a row
