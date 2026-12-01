import type { Matrix, MatrixCase, MatrixValue, StateScenario } from '@orkestrel/test'
import type { BudgetInterface } from '@src/core'
import { filterMatrixDistinct, requireValue } from '@orkestrel/test'
import { Budget, isBudgetError } from '@src/core'

/** Holds the ESM filename used to drive both installed budget module formats. */
export const RECOGNITION_DRIVER = 'recognize.mjs'

/**
 * Holds the Node driver that reports budget error recognition through both module formats.
 *
 * @remarks The distinct constructors, own-copy answers, and lookalike refusals control the
 * cross-copy answers. The consumer supplies its installed package specifier as the first argument.
 */
export const RECOGNITION_DRIVER_SOURCE = `import { createRequire } from 'node:module'
import { cpSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { pathToFileURL } from 'node:url'
const imported = await import(process.argv[2])
const required = createRequire(import.meta.url)(process.argv[2])
const manifest = createRequire(import.meta.url).resolve(process.argv[2] + '/package.json')
const duplicate = join(dirname(dirname(manifest)), 'budget-copy')
cpSync(dirname(manifest), duplicate, { recursive: true })
const copied = await import(pathToFileURL(join(duplicate, 'package.json')).href, { with: { type: 'json' } })
const second = await import(pathToFileURL(join(duplicate, copied.default.module)).href)
class SpecializedError extends imported.BudgetError {
	constructor() {
		super({ id: 'subclass', max: 1, consumed: 2 })
		this.name = 'SpecializedError'
	}
}
const exhaust = (entry, id) => {
	const budget = entry.createBudget({ id, max: 1, consumer: (charge) => charge })
	budget.consume(2)
	return budget.signal.reason
}
const fromImport = exhaust(imported, 'import')
const fromRequire = exhaust(required, 'require')
const fromCopy = exhaust(second, 'copy')
const subclass = new SpecializedError()
const plain = {}
Object.defineProperty(plain, imported.BUDGET_ERROR_BRAND, { value: plain })
const lookalike = Object.assign(new Error('budget reached its ceiling'), {
	code: 'exhaust',
	context: { id: 'lookalike', max: 1, consumed: 2 },
})
process.stdout.write(
	JSON.stringify({
		distinct: imported.BudgetError !== required.BudgetError,
		importOwn: imported.isBudgetError(fromImport),
		requireOwn: required.isBudgetError(fromRequire),
		importOnRequire: imported.isBudgetError(fromRequire),
		requireOnImport: required.isBudgetError(fromImport),
		importLookalike: imported.isBudgetError(lookalike),
		requireLookalike: required.isBudgetError(lookalike),
		copyDistinct: imported.BudgetError !== second.BudgetError,
		requireCopyDistinct: required.BudgetError !== second.BudgetError,
		importOnCopy: imported.isBudgetError(fromCopy),
		copyOnImport: second.isBudgetError(fromImport),
		subclass: [imported, required, second].every((entry) => entry.isBudgetError(subclass)),
		proxy: [imported, required, second].some((entry) => entry.isBudgetError(new Proxy(fromImport, {}))),
		plain: [imported, required, second].some((entry) => entry.isBudgetError(plain)),
		context: required.isBudgetError(fromImport) ? fromImport.context : undefined,
	}),
)
`

/** Resolves the workspace directory holding Markdown decision matrices for `@orkestrel/budget`. */
export const BUDGET_MATRIX_DIRECTORY: URL = new URL('./fixtures/matrices', import.meta.url)

/** Lists every surface modeled in `budget.md`. */
export const BUDGET_SURFACES: readonly string[] = Object.freeze(['transition', 'zeroCeiling'])

/** Lists every positive-ceiling lifecycle state modeled in `budget.md`. */
export const BUDGET_STATES: readonly string[] = Object.freeze([
	'open',
	'exhausted',
	'parentAborted',
])

/** Lists every transition event modeled in `budget.md`. */
export const BUDGET_EVENTS: readonly string[] = Object.freeze([
	'start',
	'consumeBelow',
	'consumeCross',
	'clear',
	'parentAbort',
])

/** Lists every parent-signal guard modeled in `budget.md`. */
export const BUDGET_PARENTS: readonly string[] = Object.freeze(['clean', 'abortedParent'])

/** Lists every zero-ceiling step modeled in `budget.md`. */
export const BUDGET_ZERO_STEPS: readonly string[] = Object.freeze([
	'constructZero',
	'startZero',
	'consumeZero',
	'clearZero',
])

/** Maps prose concepts in `budget.md` to the condition columns that ground them. */
export const BUDGET_SPOKEN_RULES: ReadonlyArray<
	readonly [pattern: RegExp, fields: readonly string[]]
> = Object.freeze([
	[/\babortedParent\b|\bclean parent\b/iu, ['parent']],
	[/\bfrom open\b|\bwhile exhausted\b|\bfrom exhausted\b|\bfrom parentAborted\b/iu, ['from']],
	[/\bzero-ceiling\b|\bzero max\b/iu, ['zeroStep']],
])

function readBudgetState(budget: BudgetInterface<number>): 'open' | 'exhausted' | 'parentAborted' {
	if (budget.exhausted) return 'exhausted'
	return budget.signal.aborted ? 'parentAborted' : 'open'
}

function classifyBudgetReason(
	budget: BudgetInterface<number>,
	priorReason: unknown,
): 'budgetError' | 'freshBudgetError' | 'parentReason' | 'none' {
	if (!budget.signal.aborted) return 'none'
	const reason = budget.signal.reason
	if (reason === 'parent-stop') return 'parentReason'
	if (isBudgetError(reason)) {
		return priorReason !== undefined && reason !== priorReason ? 'freshBudgetError' : 'budgetError'
	}
	return 'none'
}

function runBudgetTransitionCase(
	from: 'open' | 'exhausted' | 'parentAborted',
	event: 'start' | 'consumeBelow' | 'consumeCross' | 'clear' | 'parentAbort',
	parentState: 'clean' | 'abortedParent',
): MatrixCase {
	const parent = new AbortController()
	const budget = new Budget<number>({
		id: 'matrix',
		max: 10,
		consumer: (value) => value,
		signal: parent.signal,
	})
	if (from === 'exhausted') {
		budget.consume(10)
		if (parentState === 'abortedParent') parent.abort('parent-stop')
	} else if (from === 'parentAborted') {
		parent.abort('parent-stop')
	} else if (parentState === 'abortedParent' && event === 'clear') {
		// Parent aborts immediately before `clear` tests recomposition on open.
		parent.abort('parent-stop')
	}

	const priorSignal = budget.signal
	const priorReason = priorSignal.aborted ? priorSignal.reason : undefined
	const wasExhausted = budget.exhausted

	if (event === 'start') budget.start()
	else if (event === 'consumeBelow') budget.consume(4)
	else if (event === 'consumeCross') budget.consume(12)
	else if (event === 'clear') budget.clear()
	else parent.abort('parent-stop')

	const to = readBudgetState(budget)
	const exhausted = budget.exhausted ? 'yes' : 'no'
	const signalAborted = budget.signal.aborted ? 'yes' : 'no'
	const reason = classifyBudgetReason(budget, event === 'start' ? priorReason : undefined)

	const outcome =
		event === 'start'
			? reason === 'parentReason'
				? 'rearmedUnderParent'
				: budget.exhausted
					? 'rearmedExhausted'
					: 'rearmed'
			: event === 'consumeBelow'
				? wasExhausted
					? 'tallied'
					: budget.signal.aborted
						? 'chargedUnderParent'
						: 'charged'
				: event === 'consumeCross'
					? wasExhausted
						? 'tallied'
						: reason === 'parentReason'
							? 'crossedUnderParent'
							: 'crossed'
					: event === 'clear'
						? reason === 'parentReason'
							? 'resetToParent'
							: 'reset'
						: from === 'exhausted'
							? 'ignoredLateParent'
							: from === 'parentAborted'
								? 'noopParent'
								: 'parentFired'

	return {
		label: `${from}/${event}/${parentState}`,
		subject: { surface: 'transition', from, event, parent: parentState },
		observed: { to, outcome, exhausted, signalAborted, reason },
	}
}

function runBudgetZeroCeilingCase(
	zeroStep: 'constructZero' | 'startZero' | 'consumeZero' | 'clearZero',
): MatrixCase {
	const budget = new Budget<number>({ id: 'zero', max: 0, consumer: (value) => value })
	if (zeroStep === 'startZero') budget.start()
	else if (zeroStep === 'consumeZero') budget.consume(0)
	else if (zeroStep === 'clearZero') {
		budget.start()
		budget.clear()
	}

	const exhausted = budget.exhausted ? 'yes' : 'no'
	const signalAborted = budget.signal.aborted ? 'yes' : 'no'
	const reason = classifyBudgetReason(budget, undefined)
	const outcome =
		zeroStep === 'constructZero'
			? 'bornExhausted'
			: zeroStep === 'startZero'
				? 'armedZeroAbort'
				: zeroStep === 'consumeZero'
					? 'consumedZero'
					: 'resetZero'

	return {
		label: `zeroCeiling/${zeroStep}`,
		subject: { surface: 'zeroCeiling', zeroStep },
		observed: { outcome, exhausted, signalAborted, reason },
	}
}

/** Collects real `Budget` `MatrixCase` executions covering lifecycle and zero-ceiling rules. */
export function collectBudgetMatrixCases(): readonly MatrixCase[] {
	const openClean = (
		['start', 'consumeBelow', 'consumeCross', 'clear', 'parentAbort'] as const
	).map((event) => runBudgetTransitionCase('open', event, 'clean'))
	const openClearAbortedParent = runBudgetTransitionCase('open', 'clear', 'abortedParent')
	const exhaustedClean = BUDGET_EVENTS.map((event) =>
		runBudgetTransitionCase(
			'exhausted',
			event === 'start' ||
				event === 'consumeBelow' ||
				event === 'consumeCross' ||
				event === 'clear' ||
				event === 'parentAbort'
				? event
				: 'start',
			'clean',
		),
	)
	const exhaustedAbortedParent = (
		['start', 'consumeBelow', 'consumeCross', 'clear', 'parentAbort'] as const
	).map((event) => runBudgetTransitionCase('exhausted', event, 'abortedParent'))
	const parentAbortedCases = (
		['start', 'consumeBelow', 'consumeCross', 'clear', 'parentAbort'] as const
	).map((event) => runBudgetTransitionCase('parentAborted', event, 'abortedParent'))
	const zeroCases = (['constructZero', 'startZero', 'consumeZero', 'clearZero'] as const).map(
		runBudgetZeroCeilingCase,
	)

	return filterMatrixDistinct([
		...openClean,
		openClearAbortedParent,
		...exhaustedClean,
		...exhaustedAbortedParent,
		...parentAbortedCases,
		...zeroCases,
	])
}

/** Describes the stateful context used by sequential `Budget` scenarios. */
export interface BudgetScenarioContext {
	readonly parent: AbortController
	readonly budget: BudgetInterface<number>
}

/** Creates a fresh sequential scenario context wrapping a parent-linked `Budget`. */
export function createBudgetScenarioContext(): BudgetScenarioContext {
	const parent = new AbortController()
	return {
		parent,
		budget: new Budget<number>({
			id: 'scenario',
			max: 10,
			consumer: (value) => value,
			signal: parent.signal,
		}),
	}
}

/** Lists sequential `StateScenario` paths exercising real `Budget` transitions. */
export function buildBudgetScenarios(): ReadonlyArray<
	StateScenario<string, string, BudgetScenarioContext>
> {
	return [
		{
			transition: {
				name: 'crossing ceiling moves open to exhausted and clear restores open',
				from: 'open',
				event: 'consumeCross',
				to: 'exhausted',
			},
			arrange: () => {},
			act: (context) => {
				context.budget.consume(4)
				context.budget.consume(7)
			},
			assert: (context) => {
				if (
					readBudgetState(context.budget) !== 'exhausted' ||
					!isBudgetError(context.budget.signal.reason) ||
					context.budget.signal.reason.context.consumed !== 11
				) {
					throw new Error('Expected Budget to exhaust with exact crossing tally')
				}
				context.budget.clear()
				if (readBudgetState(context.budget) !== 'open' || context.budget.consumed !== 0) {
					throw new Error('Expected clear to reset exhausted Budget back to open')
				}
			},
		},
		{
			transition: {
				name: 'crossing ceiling after parentAbort moves to exhausted while keeping parentReason',
				from: 'parentAborted',
				event: 'consumeCross',
				to: 'exhausted',
			},
			arrange: (context) => {
				context.parent.abort('parent-stop')
			},
			act: (context) => {
				context.budget.consume(12)
			},
			assert: (context) => {
				if (
					readBudgetState(context.budget) !== 'exhausted' ||
					context.budget.signal.reason !== 'parent-stop'
				) {
					throw new Error('Expected parent reason to survive exhaustion after parent abort')
				}
				context.budget.clear()
				if (
					readBudgetState(context.budget) !== 'parentAborted' ||
					context.budget.signal.reason !== 'parent-stop'
				) {
					throw new Error('Expected clear to keep parentAborted when parent remains aborted')
				}
			},
		},
	]
}

/** Clones a matrix with the named row removed for negative-control testing. */
export function cloneMatrixWithDroppedRow(matrix: Matrix, id: string): Matrix {
	return {
		...matrix,
		rows: matrix.rows.filter((row) => row.id !== id),
	}
}

/** Clones a matrix with a duplicated row carrying a conflicting outcome value. */
export function cloneMatrixWithConflictingRow(
	matrix: Matrix,
	sourceId: string,
	duplicateId: string,
	key: string,
	value: MatrixValue,
): Matrix {
	const source = requireValue(
		matrix.rows.find((row) => row.id === sourceId),
		`Missing matrix row: ${sourceId}`,
	)
	const conflicting = {
		...source,
		id: duplicateId,
		outcomes: source.outcomes.map((outcome) => (outcome.key === key ? { key, value } : outcome)),
	}
	return {
		...matrix,
		rows: [...matrix.rows, conflicting],
	}
}

/** Clones a matrix with one row's `to` transition target rewritten. */
export function cloneMatrixWithTransitionTarget(matrix: Matrix, id: string, to: string): Matrix {
	return {
		...matrix,
		rows: matrix.rows.map((row) =>
			row.id === id
				? {
						...row,
						outcomes: row.outcomes.map((outcome) =>
							outcome.key === 'to' ? { key: 'to', value: to } : outcome,
						),
					}
				: row,
		),
	}
}

/** Clones a matrix with one row's `why` rationale rewritten. */
export function cloneMatrixWithSpokenWhy(matrix: Matrix, id: string, why: string): Matrix {
	return {
		...matrix,
		rows: matrix.rows.map((row) => (row.id === id ? { ...row, why } : row)),
	}
}
