import { fileURLToPath } from 'node:url'
import {
	appendMatrixConflict,
	collectMatrixOwed,
	dropMatrixRow,
	executeScenarios,
	replaceMatrixOutcome,
	replaceMatrixWhy,
	scanMatrix,
	scanMatrixCases,
	scanMatrixConflicts,
	scanMatrixIdle,
	scanMatrixSilent,
	scanMatrixSpoken,
	scanMatrixTransitions,
	scanMatrixUnlisted,
} from '@orkestrel/test'
import { readMatrix } from '@orkestrel/test/server'
import { describe, expect, it } from 'vitest'
import {
	BUDGET_EVENTS,
	BUDGET_MATRIX_DIRECTORY,
	BUDGET_PARENTS,
	BUDGET_SPOKEN_RULES,
	BUDGET_STATES,
	BUDGET_SURFACES,
	BUDGET_ZERO_STEPS,
	buildBudgetScenarios,
	collectBudgetMatrixCases,
	createBudgetScenarioContext,
} from '../../setupServer.js'

const MATRIX_DIRECTORY = fileURLToPath(BUDGET_MATRIX_DIRECTORY)
const BUDGET_MATRIX = readMatrix(MATRIX_DIRECTORY, 'budget')
const TRANSITION_GUARDS = BUDGET_PARENTS.map((parent) => ({ surface: 'transition', parent }))

describe('integration — budget decision and transition matrix', () => {
	it('passes structural and static conflict scans across ruled and today views', () => {
		expect(BUDGET_MATRIX.rows).toHaveLength(21)
		expect(BUDGET_MATRIX.findings).toEqual([])
		expect(scanMatrix(BUDGET_MATRIX)).toEqual([])
		expect(scanMatrixConflicts(BUDGET_MATRIX.rows, 'ruled')).toEqual([])
		expect(scanMatrixConflicts(BUDGET_MATRIX.rows, 'today')).toEqual([])
		expect(collectMatrixOwed([BUDGET_MATRIX])).toEqual([])
	})

	it('proves state-event completeness, determinism, reachability, and zero sinks', () => {
		expect(
			scanMatrixTransitions(BUDGET_MATRIX, {
				states: BUDGET_STATES,
				events: BUDGET_EVENTS,
				initial: ['open', 'parentAborted'],
				guards: TRANSITION_GUARDS,
				time: 'ruled',
			}),
		).toEqual([])
		expect(
			scanMatrixTransitions(BUDGET_MATRIX, {
				states: BUDGET_STATES,
				events: BUDGET_EVENTS,
				initial: ['open', 'parentAborted'],
				guards: TRANSITION_GUARDS,
				time: 'today',
			}),
		).toEqual([])
	})

	it('covers every budget surface, state, event, parent state, and zero-ceiling step', () => {
		expect(scanMatrixUnlisted(BUDGET_MATRIX, 'surface', BUDGET_SURFACES)).toEqual([])
		expect(scanMatrixUnlisted(BUDGET_MATRIX, 'from', BUDGET_STATES)).toEqual([])
		expect(scanMatrixUnlisted(BUDGET_MATRIX, 'event', BUDGET_EVENTS)).toEqual([])
		expect(scanMatrixUnlisted(BUDGET_MATRIX, 'parent', BUDGET_PARENTS)).toEqual([])
		expect(scanMatrixUnlisted(BUDGET_MATRIX, 'zeroStep', BUDGET_ZERO_STEPS)).toEqual([])
	})

	it('matches real Budget executions with zero silent or idle rows', () => {
		const cases = collectBudgetMatrixCases()
		const subjects = cases.map((entry) => entry.subject)

		expect(scanMatrixCases(BUDGET_MATRIX, cases, 'today')).toEqual([])
		expect(scanMatrixCases(BUDGET_MATRIX, cases, 'ruled')).toEqual([])
		expect(
			scanMatrixSilent(
				BUDGET_MATRIX,
				subjects.filter((subject) => subject.surface === 'transition'),
				'to',
				'today',
			),
		).toEqual([])
		expect(scanMatrixSilent(BUDGET_MATRIX, subjects, 'outcome', 'today')).toEqual([])
		expect(scanMatrixIdle(BUDGET_MATRIX, subjects, 'today')).toEqual([])
		expect(scanMatrixIdle(BUDGET_MATRIX, subjects, 'ruled')).toEqual([])
	})

	it('grounds every budget prose rationale concept in checked condition columns', () => {
		expect(scanMatrixSpoken(BUDGET_MATRIX, BUDGET_SPOKEN_RULES)).toEqual([])
	})

	it('executes sequential Budget transition scenarios without drift', async () => {
		await expect(
			executeScenarios(buildBudgetScenarios(), createBudgetScenarioContext),
		).resolves.toBeUndefined()
	})
})

describe('integration — budget matrix planted-fault negative controls', () => {
	it('catches a dropped transition row through transition and case scanners', () => {
		const mutated = dropMatrixRow(BUDGET_MATRIX, 'budget-3')
		const transitionFindings = scanMatrixTransitions(mutated, {
			states: BUDGET_STATES,
			events: BUDGET_EVENTS,
			initial: ['open', 'parentAborted'],
			guards: TRANSITION_GUARDS,
			time: 'ruled',
		})
		const caseFindings = scanMatrixCases(mutated, collectBudgetMatrixCases(), 'today')

		expect(transitionFindings.some((finding) => finding.id.includes('open'))).toBe(true)
		expect(caseFindings.some((finding) => finding.rule === 'outcome')).toBe(true)
	})

	it('catches a planted conflicting outcome through scanMatrix', () => {
		const mutated = appendMatrixConflict(
			BUDGET_MATRIX,
			'budget-3',
			'outcome',
			'charged',
			'budget-999',
		)
		const findings = scanMatrix(mutated)

		expect(findings.some((finding) => finding.rule === 'conflict')).toBe(true)
	})

	it('catches an unlisted catalog value through scanMatrixUnlisted', () => {
		const findings = scanMatrixUnlisted(BUDGET_MATRIX, 'event', [...BUDGET_EVENTS, 'refund'])

		expect(findings.map((finding) => finding.id)).toEqual(['refund'])
	})

	it('catches an unreachable state through scanMatrixTransitions', () => {
		const findings = scanMatrixTransitions(BUDGET_MATRIX, {
			states: [...BUDGET_STATES, 'orphaned'],
			events: BUDGET_EVENTS,
			initial: ['open', 'parentAborted'],
			guards: TRANSITION_GUARDS,
			time: 'ruled',
		})

		expect(
			findings.some(
				(finding) =>
					finding.id === 'orphaned' && finding.detail === 'state is unreachable from initial',
			),
		).toBe(true)
	})

	it('catches a non-terminal deadlock sink through scanMatrixTransitions', () => {
		const isolated = replaceMatrixOutcome(
			replaceMatrixOutcome(
				replaceMatrixOutcome(
					replaceMatrixOutcome(BUDGET_MATRIX, 'budget-10', 'to', 'exhausted'),
					'budget-11',
					'to',
					'exhausted',
				),
				'budget-4',
				'to',
				'open',
			),
			'budget-5',
			'to',
			'open',
		)
		const trapped = replaceMatrixOutcome(
			replaceMatrixOutcome(isolated, 'budget-15', 'to', 'parentAborted'),
			'budget-6',
			'to',
			'parentAborted',
		)
		const findings = scanMatrixTransitions(trapped, {
			states: BUDGET_STATES,
			events: BUDGET_EVENTS,
			initial: ['open', 'parentAborted'],
			terminal: ['parentAborted'],
			guards: TRANSITION_GUARDS,
			time: 'ruled',
		})

		expect(
			findings.some(
				(finding) =>
					finding.id === 'exhausted' &&
					finding.detail === 'reachable non-terminal state has no outgoing exit',
			),
		).toBe(true)
	})

	it('catches an ungrounded prose concept through scanMatrixSpoken', () => {
		const mutated = replaceMatrixWhy(
			BUDGET_MATRIX,
			'budget-1',
			'Calling start on clean parent leaves tally intact.',
		)
		const findings = scanMatrixSpoken(mutated, BUDGET_SPOKEN_RULES)

		expect(
			findings.some((finding) => finding.id === 'budget-1' && finding.rule === 'condition'),
		).toBe(true)
	})
})
