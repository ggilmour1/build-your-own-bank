Feature: Safety buffer
  Every bank must keep enough cash and government bonds (its safety buffer)
  to pay savers who want their money back in a bad month.
  The buffer is based on the Bank of England's Liquidity Coverage Ratio (LCR).

  Green: 100% or more. Amber: 75% to 99%. Red: below 75%.
  A traditional bank's buffer must cover 10% of its savings; a challenger's must cover 15%.

  Scenario Outline: Each bank type starts in the green
    Given a new <type> bank
    Then its safety buffer is <percent>%
    And its status is "green"

    Examples:
      | type        | percent |
      | traditional | 167     |
      | challenger  | 121     |

  Scenario Outline: Traditional bank status bands
    Given a traditional bank with reserves of £<reserves>m, gilts of £<gilts>m and savings of £90m
    When the regulator checks the bank
    Then its safety buffer is <percent>%
    And its status is "<status>"

    Examples:
      | reserves | gilts | percent | status |
      | 8        | 7     | 167     | green  |
      | 5        | 4     | 100     | green  |
      | 4.9      | 4     | 99      | amber  |
      | 3.75     | 3     | 75      | amber  |
      | 3.65     | 3     | 74      | red    |
      | 3        | 2     | 56      | red    |

  Scenario Outline: Challenger bank status bands
    Given a challenger bank with reserves of £<reserves>m, gilts of £<gilts>m and savings of £40m
    When the regulator checks the bank
    Then its safety buffer is <percent>%
    And its status is "<status>"

    Examples:
      | reserves | gilts | percent | status |
      | 5        | 3     | 133     | green  |
      | 4        | 2     | 100     | green  |
      | 3.94     | 2     | 99      | amber  |
      | 2.5      | 2     | 75      | amber  |
      | 2.44     | 2     | 74      | red    |
      | 1        | 1     | 33      | red    |

  Scenario Outline: The same cash is safe for one bank type but not the other
    Given a <type> bank with reserves of £4m, gilts of £2m and savings of £60m
    When the regulator checks the bank
    Then its safety buffer is <percent>%
    And its status is "<status>"

    Examples:
      | type        | percent | status |
      | traditional | 100     | green  |
      | challenger  | 67      | red    |

  Scenario: Emergency borrowing counts against the safety buffer
    Given a traditional bank with reserves of £0m, gilts of £9m and savings of £90m
    And it has emergency borrowing of £3m
    When the regulator checks the bank
    Then its safety buffer is 75%
    And its status is "amber"
