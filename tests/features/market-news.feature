Feature: Market news
  Each quarter starts with news that changes the market for every bank.
  Players see the news before they decide, so they can react to it.
  The news is drawn from the game's seed, so every new game is different.

  Scenario: The first quarter is always quiet
    Given a new game with the seed "any-class"
    Then the news for quarter 1 is "A quiet quarter"

  Scenario: Different games get different news
    When 20 games are started with different seeds
    Then at least 18 of them have a different run of news

  Scenario Outline: News changes the market
    Given a game for 2 players where every quarter's news is "<news>"
    When a quarter is played
    Then the <measure> is <change> what it is in a quiet quarter

    Examples:
      | news        | measure                 | change           |
      | housingBoom | loan demand             | 1.5 times        |
      | payRise     | pool of new savings     | 1.5 times        |
      | spending    | pool of new savings     | half             |
      | newFactory  | loan demand             | 1.25 times       |

  Scenario: The adviser warns a bank whose safety buffer is low
    Given a challenger bank whose safety buffer has fallen below 110%
    Then the adviser's first tip is a warning that says "raise your loan rate"
