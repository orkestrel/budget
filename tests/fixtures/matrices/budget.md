# Budget

How does `Budget` transition across `start`, `consume`, `clear`, and parent cancellation, and how does a zero-ceiling budget behave across construction and resets?

## Reading

- Each row is one rule: every non-blank condition cell must match for the row to fire.
- Blank condition cells impose no restriction on that column.
- `holds` rows describe implemented behavior verified against `'ruled'` and `'today'`.
- `owed <unit>` rows record target behavior not yet delivered; `out` rows are retired.

## Axes

| column        | part      | from                                                                                  |
| ------------- | --------- | ------------------------------------------------------------------------------------- |
| surface       | condition | `transition` (positive-ceiling lifecycle) or `zeroCeiling` (`max = 0`)                |
| from          | condition | Current budget state (`open`, `exhausted`, `parentAborted`)                           |
| event         | condition | Operation or signal (`start`, `consumeBelow`, `consumeCross`, `clear`, `parentAbort`) |
| parent        | condition | Native parent signal state (`clean`, `abortedParent`)                                 |
| zeroStep      | condition | Zero-ceiling step (`constructZero`, `startZero`, `consumeZero`, `clearZero`)          |
| to            | outcome   | Resulting budget state (`open`, `exhausted`, `parentAborted`)                         |
| outcome       | outcome   | Observed operation verdict                                                            |
| exhausted     | outcome   | Whether `budget.exhausted` is true (`yes`/`no`)                                       |
| signalAborted | outcome   | Whether `budget.signal.aborted` is true (`yes`/`no`)                                  |
| reason        | outcome   | Signal reason verdict (`budgetError`, `freshBudgetError`, `parentReason`, `"none"`)   |

## Transitions

| id        | surface    | from          | event                        | parent        | to            | outcome            | exhausted | signalAborted | reason           | why                                                                                                            | state | today |
| --------- | ---------- | ------------- | ---------------------------- | ------------- | ------------- | ------------------ | --------- | ------------- | ---------------- | -------------------------------------------------------------------------------------------------------------- | ----- | ----- |
| budget-1  | transition | open          | start                        |               | open          | rearmed            | no        | no            | "none"           | Calling start from open replaces signal with a fresh unaborted controller without altering consumed tally.     | holds |       |
| budget-2  | transition | open          | consumeBelow                 |               | open          | charged            | no        | no            | "none"           | Consuming below ceiling increases tally and keeps signal unaborted while from open stays open.                 | holds |       |
| budget-3  | transition | open          | consumeCross                 |               | exhausted     | crossed            | yes       | yes           | budgetError      | Reaching or exceeding ceiling from open flips exhausted and aborts with a BudgetError carrying exact tally.    | holds |       |
| budget-4  | transition | open          | clear                        | clean         | open          | reset              | no        | no            | "none"           | Calling clear from open on a clean parent resets consumed to zero and arms an unaborted signal.                | holds |       |
| budget-5  | transition | open          | clear                        | abortedParent | parentAborted | resetToParent      | no        | yes           | parentReason     | Calling clear on an abortedParent resets consumed to zero and recomposes the aborted parent reason.            | holds |       |
| budget-6  | transition | open          | parentAbort                  |               | parentAborted | parentFired        | no        | yes           | parentReason     | When the parent signal aborts from open the exposed signal aborts with parentReason while consumed stays open. | holds |       |
| budget-7  | transition | exhausted     | start                        | clean         | exhausted     | rearmedExhausted   | yes       | yes           | freshBudgetError | Calling start while exhausted on a clean parent replaces signal already aborted with a fresh BudgetError.      | holds |       |
| budget-8  | transition | exhausted     | start                        | abortedParent | exhausted     | rearmedUnderParent | yes       | yes           | parentReason     | Calling start while exhausted on an abortedParent recomposes parent before aborting so parentReason wins.      | holds |       |
| budget-9  | transition | exhausted     | consumeBelow \| consumeCross |               | exhausted     | tallied            | yes       | yes           | budgetError      | Consuming while exhausted continues raising consumed while keeping the crossing abort reason intact.           | holds |       |
| budget-10 | transition | exhausted     | clear                        | clean         | open          | reset              | no        | no            | "none"           | Calling clear from exhausted on a clean parent resets consumed to zero and reopens with a fresh signal.        | holds |       |
| budget-11 | transition | exhausted     | clear                        | abortedParent | parentAborted | resetToParent      | no        | yes           | parentReason     | Calling clear from exhausted on an abortedParent resets consumed to zero and exposes parentReason.             | holds |       |
| budget-12 | transition | exhausted     | parentAbort                  |               | exhausted     | ignoredLateParent  | yes       | yes           | budgetError      | A late parent abort while exhausted keeps BudgetError as the first composite signal reason.                    | holds |       |
| budget-13 | transition | parentAborted | start                        |               | parentAborted | rearmedUnderParent | no        | yes           | parentReason     | Calling start from parentAborted creates a new composite signal immediately aborted with parentReason.         | holds |       |
| budget-14 | transition | parentAborted | consumeBelow                 |               | parentAborted | chargedUnderParent | no        | yes           | parentReason     | Consuming below ceiling from parentAborted raises tally while retaining parentReason on the signal.            | holds |       |
| budget-15 | transition | parentAborted | consumeCross                 |               | exhausted     | crossedUnderParent | yes       | yes           | parentReason     | Crossing ceiling from parentAborted flips exhausted to true while keeping parentReason on the signal.          | holds |       |
| budget-16 | transition | parentAborted | clear                        |               | parentAborted | resetToParent      | no        | yes           | parentReason     | Calling clear from parentAborted resets consumed to zero while recomposing parentReason on the new signal.     | holds |       |
| budget-17 | transition | parentAborted | parentAbort                  |               | parentAborted | noopParent         | no        | yes           | parentReason     | Re-signaling an already aborted parent from parentAborted leaves state and reason unchanged.                   | holds |       |

## Zero ceiling

| id        | surface     | zeroStep      | outcome        | exhausted | signalAborted | reason      | why                                                                                         | state | today |
| --------- | ----------- | ------------- | -------------- | --------- | ------------- | ----------- | ------------------------------------------------------------------------------------------- | ----- | ----- |
| budget-18 | zeroCeiling | constructZero | bornExhausted  | yes       | no            | "none"      | Constructing with zero max starts derived exhausted while signal stays unaborted initially. | holds |       |
| budget-19 | zeroCeiling | startZero     | armedZeroAbort | yes       | yes           | budgetError | Calling start on a zero-ceiling budget immediately aborts the new signal with BudgetError.  | holds |       |
| budget-20 | zeroCeiling | consumeZero   | consumedZero   | yes       | yes           | budgetError | Consuming zero on a zero-ceiling budget aborts the signal with zero-consumed BudgetError.   | holds |       |
| budget-21 | zeroCeiling | clearZero     | resetZero      | yes       | no            | "none"      | Calling clear on a zero-ceiling budget restores the unaborted born state until next step.   | holds |       |
