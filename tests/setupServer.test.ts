import { isRecord } from '@orkestrel/contract'
import { createScratch } from '@orkestrel/test/server'
import { spawnSync } from 'node:child_process'
import { readdirSync, readFileSync } from 'node:fs'
import { stripTypeScriptTypes } from 'node:module'
import { basename, extname } from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'
import { executeScenarios } from '@orkestrel/test'
import { readMatrix } from '@orkestrel/test/server'
import {
	BUDGET_MATRIX_DIRECTORY,
	buildBudgetScenarios,
	cloneMatrixWithConflictingRow,
	cloneMatrixWithDroppedRow,
	cloneMatrixWithSpokenWhy,
	cloneMatrixWithTransitionTarget,
	collectBudgetMatrixCases,
	createBudgetScenarioContext,
	RECOGNITION_DRIVER,
	RECOGNITION_DRIVER_SOURCE,
} from './setupServer.js'

describe('recognition driver fixture', () => {
	it('runs as the declared ESM filename and emits the distribution assertion protocol', () => {
		const scratch = createScratch({ prefix: 'budget-recognition-fixture-' })
		try {
			const driver = scratch.write(RECOGNITION_DRIVER, RECOGNITION_DRIVER_SOURCE)
			const source = new URL('../src/core/', import.meta.url)
			for (const name of readdirSync(source).filter((file) => file.endsWith('.ts'))) {
				scratch.write(
					`node_modules/@orkestrel/budget/${name.replace(/\.ts$/u, '.js')}`,
					stripTypeScriptTypes(readFileSync(new URL(name, source), 'utf8')),
				)
			}
			scratch.write(
				'node_modules/@orkestrel/budget/package.json',
				JSON.stringify({
					type: 'module',
					module: './index.js',
					exports: { '.': './index.js', './package.json': './package.json' },
				}),
			)
			scratch.link(
				'node_modules/@orkestrel/contract',
				fileURLToPath(new URL('../node_modules/@orkestrel/contract/', import.meta.url)),
			)
			const result = spawnSync(process.execPath, [driver, '@orkestrel/budget'], {
				cwd: scratch.path,
				encoding: 'utf8',
				timeout: 5_000,
			})
			if (result.status !== 0) {
				throw new Error(`The recognition fixture failed: ${result.stderr}`, { cause: result.error })
			}
			const report: unknown = JSON.parse(result.stdout)
			if (!isRecord(report)) throw new Error('Expected the recognition report')

			expect(basename(driver)).toBe('recognize.mjs')
			expect(extname(driver)).toBe('.mjs')
			expect(result.stderr).toBe('')
			expect(Object.keys(report).sort()).toStrictEqual([
				'context',
				'copyDistinct',
				'copyOnImport',
				'distinct',
				'importLookalike',
				'importOnCopy',
				'importOnRequire',
				'importOwn',
				'plain',
				'proxy',
				'requireCopyDistinct',
				'requireLookalike',
				'requireOnImport',
				'requireOwn',
				'subclass',
			])
			for (const [, value] of Object.entries(report).filter(([key]) => key !== 'context')) {
				expect(typeof value).toBe('boolean')
			}
			expect(report.context).toStrictEqual({ id: 'import', max: 1, consumed: 2 })
		} finally {
			scratch.destroy()
		}
	})
})

describe('budget matrix verification helpers', () => {
	it('collects distinct transition and zero-ceiling cases for budget', () => {
		const cases = collectBudgetMatrixCases()

		expect(cases).toHaveLength(25)
	})

	it('executes sequential Budget transition scenarios against fresh contexts', async () => {
		await expect(
			executeScenarios(buildBudgetScenarios(), createBudgetScenarioContext),
		).resolves.toBeUndefined()
	})

	it('clones matrices with dropped, conflicting, retargeted, and spoken mutations without touching the original', () => {
		const matrix = readMatrix(fileURLToPath(BUDGET_MATRIX_DIRECTORY), 'budget')
		const originalCount = matrix.rows.length
		const dropped = cloneMatrixWithDroppedRow(matrix, 'budget-1')
		const conflicting = cloneMatrixWithConflictingRow(
			matrix,
			'budget-3',
			'budget-999',
			'outcome',
			'charged',
		)
		const retargeted = cloneMatrixWithTransitionTarget(matrix, 'budget-17', 'open')
		const spoken = cloneMatrixWithSpokenWhy(matrix, 'budget-1', 'Updated spoken rationale.')

		expect(matrix.rows).toHaveLength(originalCount)
		expect(dropped.rows).toHaveLength(originalCount - 1)
		expect(conflicting.rows).toHaveLength(originalCount + 1)
		expect(
			retargeted.rows
				.find((row) => row.id === 'budget-17')
				?.outcomes.find((outcome) => outcome.key === 'to')?.value,
		).toBe('open')
		expect(spoken.rows.find((row) => row.id === 'budget-1')?.why).toBe('Updated spoken rationale.')
	})
})
