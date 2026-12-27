import { describe, expect, it } from 'vitest'
import { defaultDayOne, defaultTurns, defaultVersion, mismatchSentence, pickRecipes, turnsByDay, turnsText } from './batchRecipe'
import type { RecipeListItem } from './recipes'

// D67 §4.2 (Stop 2): the batch dialogs show the server's defaults and sentences.
describe('batch recipe rules', () => {
  it('default turns: round(volume ÷ yield), kept between 1 and 3', () => {
    expect(defaultTurns(14, 7)).toBe(2)
    expect(defaultTurns(10, 7)).toBe(1)
    expect(defaultTurns(10.5, 7)).toBe(2)
    expect(defaultTurns(28, 7)).toBe(3)
    expect(defaultTurns(2, 7)).toBe(1)
    expect(defaultTurns(null, 7)).toBe(1)
  })

  it('turns by day: larger half first; a kept split when it fits', () => {
    expect(turnsByDay(3, false, 1)).toEqual([3, 0])
    expect(turnsByDay(2, true, null)).toEqual([1, 1])
    expect(turnsByDay(3, true, null)).toEqual([2, 1])
    expect(turnsByDay(1, true, 0)).toEqual([0, 1])
    expect(turnsByDay(2, true, 3)).toEqual([1, 1])
    expect([1, 2, 3].map(defaultDayOne)).toEqual([1, 1, 2])
  })

  it('the turns text and the volume-mismatch sentence (to 2 places)', () => {
    expect(turnsText(2, 7)).toBe('2 turns × 7 bbl = 14 bbl')
    expect(turnsText(1, 7.5)).toBe('1 turn × 7.5 bbl = 7.5 bbl')
    expect(mismatchSentence(14, 2, 7)).toBeNull()
    expect(mismatchSentence(15, 2, 7)).toBe('batch is 15 bbl, 2 turns × 7 bbl = 14 bbl')
    expect(mismatchSentence(14, 3, 7)).toBe('batch is 14 bbl, 3 turns × 7 bbl = 21 bbl')
    expect(mismatchSentence(14.001, 2, 7)).toBeNull()
    expect(mismatchSentence(null, 2, 7)).toBeNull()
  })

  it('the picker: recipes in use with a published version, the first one’s newest as default', () => {
    const item = (id: number, status: 'in_use' | 'retired', published: number[]): RecipeListItem => ({
      id,
      name: `R${id}`,
      status,
      position: id,
      brand: { id: 1, name: 'B' },
      in_use: null,
      published: published.map((v) => ({ id: v, label: `1.${v}`, display_label: `1.${v}`, target_yield_bbl: 7 })),
      drafts: 0,
      last_changed_at: '',
    })
    const recipes = pickRecipes([item(1, 'retired', [10]), item(2, 'in_use', []), item(3, 'in_use', [32, 31]), item(4, 'in_use', [40])])
    expect(recipes.map((r) => r.id)).toEqual([3, 4])
    expect(defaultVersion(recipes)?.id).toBe(32)
    expect(defaultVersion([])).toBeNull()
  })
})
