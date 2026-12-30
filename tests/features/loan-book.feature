Feature: Loans keep their rate
  Like a fixed-rate mortgage, a loan keeps the rate it was made at.
  Changing your loan rate only changes what NEW borrowers pay,
  so a bank cannot make money just by putting up the rate on loans it has already made.

  Scenario: Raising the loan rate does not change what existing borrowers pay
    Given a solo game where the player runs a traditional bank
    When the player raises their loan rate to 15%
    Then the interest earned on their existing loans is the same as at 6.5%

  Scenario: New loans are made at the new rate
    Given a solo game where the player runs a traditional bank
    When the player sets their loan rate to 8% and a quarter is played
    Then the average rate on their loans is between 6.5% and 8%

  Scenario Outline: Charging the highest loan rate does not win solo games
    When 10 solo games are played as a <type> bank charging 15% on loans
    Then the solo goal is met in none of them

    Examples:
      | type        |
      | traditional |
      | challenger  |
