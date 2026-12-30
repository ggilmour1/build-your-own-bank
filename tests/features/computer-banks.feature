Feature: Computer banks
  When one person plays alone, two computer banks join the game so there is a market to compete in:
  High Street Bank (a traditional bank) and Zoom Bank (a challenger bank).
  They keep the same rates all game, and stop lending before their safety buffer drops below 115%.
  The solo goal is to grow your own money faster than both of them, with no red quarters.

  Scenario Outline: A solo game adds one computer bank of each type
    Given a solo game where the player runs a <type> bank
    Then the game has 3 banks
    And "High Street Bank" is a computer-run traditional bank
    And "Zoom Bank" is a computer-run challenger bank

    Examples:
      | type        |
      | traditional |
      | challenger  |

  Scenario: Games with two or more players have no computer banks
    Given a game for 2 players
    Then the game has 2 banks
    And none of them is computer-run

  Scenario: Computer banks start on their bank type's normal rates
    Given a solo game where the player runs a traditional bank
    Then "High Street Bank" pays savers 3.00% and charges borrowers 6.50%
    And "Zoom Bank" pays savers 3.50% and charges borrowers 7.00%

  Scenario: Computer banks keep the same rates all game, whatever the player does
    Given a solo game where the player runs a challenger bank
    When the whole game is played with the player changing their rates every quarter
    Then "High Street Bank" pays savers 3.00% and charges borrowers 6.50%
    And "Zoom Bank" pays savers 3.50% and charges borrowers 7.00%

  Scenario: Decisions sent for a computer bank are ignored
    Given a solo game where the player runs a traditional bank
    When a quarter is played with decisions sent for "High Street Bank" and "Zoom Bank"
    Then "High Street Bank" pays savers 3.00% and charges borrowers 6.50%
    And "Zoom Bank" did not buy any government bonds or spend on marketing

  Scenario Outline: Computer banks stop lending before their safety buffer drops below 115%
    Given a solo game where the player runs a <type> bank
    When the whole game is played with the player offering cheap 2% loans
    Then no computer bank ever lent its safety buffer below 115%

    Examples:
      | type        |
      | traditional |
      | challenger  |

  Scenario: Left alone, the computer banks stay green all game
    Given a solo game where the player runs a traditional bank
    When the whole game is played without the player changing anything
    Then every computer bank finished every quarter green
