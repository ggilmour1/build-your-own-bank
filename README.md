# Build your own bank

A browser game for 1 to 4 players that teaches how a bank works. Each player runs a bank for 12 quarters (3 years): attract savers, lend money to borrowers, pay the running costs, and keep a big enough **safety buffer** of cash so savers can always get their money back.

Designed for S1 to S3 pupils (about 11 to 14) in STEM sessions. Played on one laptop, iPad or classroom screen, with players taking turns (hot-seat).

**Play it:** https://ggilmour1.github.io/build-your-own-bank/

## How to play

### 1. Choose your bank

| | Traditional bank | Challenger bank |
| --- | --- | --- |
| Feels like | High-street bank with branches | App-only bank |
| Starting size | £100m | £50m |
| Your own money (equity) | £10m | £6m |
| Running costs | Higher | Lower |
| Savers | Loyal: they stay put | Chase the best rate and leave quickly |
| Safety buffer must cover | 10% of savings | 15% of savings |

Traditional banks are steady and slow. Challengers can grow faster, but one bad quarter for cash can sink them.

### 2. Each quarter, make four decisions

| Decision | What it does |
| --- | --- |
| **Savings rate** | What you pay savers. Higher wins more savers but costs more. |
| **Loan rate** | What you charge new borrowers. Lower wins more borrowers but earns less. Loans you've already made keep the rate they were made at, like a fixed-rate mortgage. |
| **Government bonds (gilts)** | Safe, easy-to-sell savings for your bank. They earn a little more than cash but can't be lent out until you sell them. Buy or sell in £1m steps. |
| **Marketing** | Spend money to win more customers this quarter. |

Before you choose, read the **market news** and your **adviser's tip**. The news is different in every game: a housing boom brings more borrowers, pay rises bring more savers, and rumours about banks make savers nervous. The adviser looks at your bank and suggests what you could do to grow faster or stay safe.

Then pass the device to the next player. When everyone has chosen, the quarter plays out:

1. **Market news** – this quarter's headline changes the pools of new savers and borrowers
2. **Players decide** – the four decisions above
3. **Market shares out** – savers and borrowers pick banks by rate, trust and marketing
4. **Money moves** – interest in and out, running costs, repayments, withdrawals, new loans
5. **Regulator check** – your safety buffer is green, amber or red
6. **Quarter report** – profit and safety buffer for each bank, and **why it happened**: why you won or lost savers and borrowers, where your profit came from, and why your safety buffer moved

### 3. Keep your safety buffer green

Your safety buffer is your cash plus government bonds, compared with the money savers might take out in a bad month. It is based on the Bank of England's **Liquidity Coverage Ratio (LCR)**.

| Safety buffer | What happens |
| --- | --- |
| 🟢 100% or more | All good |
| 🟠 75% to 99% | Warning. Two amber quarters in a row: £0.2m fine |
| 🔴 Below 75% | £0.5m fine and no new loans next quarter |

If your cash runs out, your bank borrows in an emergency at a penalty rate. If that borrowing is more than your own money, **your bank fails** and leaves the game.

### 4. Win

The winner is the surviving bank that grows its own money (equity) by the biggest percentage, plus 2 points for every green quarter. Playing alone? Two computer banks join, one of each type. Your goal is to grow your own money faster than the computer bank of your own type (same starting bank, so it's about who runs it better), with no red quarters.

## What you'll learn

- A bank makes money on the difference between what it pays savers and what it charges borrowers.
- Savers' money is something the bank owes; loans are something the bank owns. The two sides always balance.
- Loans earn the most but the money is tied up; cash and bonds earn less but can be used straight away.
- Regulators make banks keep a safety buffer so they can pay savers who want their money back.
- There is more than one way to run a bank, and each has a cost.

## Roadmap

| Version | Adds |
| --- | --- |
| v0.1 | Core game: bank types, four decisions, safety buffer, 12 quarters, market news and an adviser |
| v0.2 | Bad debts: borrowers who don't pay back |
| v0.3 | Bank Rate changes |
| v0.4 | Stress events, such as a bank run |
| v0.5 | Projector mode for whole-class play |
| v0.6 | Teacher mode and older-pupil difficulty |

## For developers

Plain HTML, CSS and JavaScript ES modules with no build step, published straight from this repo with GitHub Pages. The game rules live in a pure engine (`src/engine/`) with no screen code, so they can be unit tested; the UI (`src/ui/`) only reads state and sends decisions.

Tests use Node's built-in test runner and Cucumber.js feature files, run by GitHub Actions on every push.
