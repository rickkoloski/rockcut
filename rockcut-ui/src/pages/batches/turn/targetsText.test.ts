import { describe, expect, it } from 'vitest'
import type { TurnTargets } from '../../../lib/brewDay'
import { figures, projectionsText } from './targetsText'

const base: TurnTargets = {
  og: 14,
  og_sg: 1.057,
  expected_og: 14,
  expected_og_sg: 1.057,
  og_measured: false,
  ibu_target: 40,
  ibu_recipe: 34.5,
  ibu_turn: 0,
  ibu_projected: 34.5,
  ibu_batch: null,
  ibu_equation: 'tinseth',
  ibu_tolerance: null,
  srm: 5,
  srm_target: 5,
  volume_target: 15,
  volume_expected: 15,
  volume_measured: false,
  fg: 3,
  abv: 5.5,
  brand: { abv: 5.5, ibu: 40, srm: 5 },
  recipe: { abv: 5.5, srm: 5 },
}

// D72 Stop 6a gap 1: "N under recipe" is from the recipe's expected IBU, not the brand's 40.
describe('targets IBU difference', () => {
  it('is on recipe when the projection equals the recipe, whatever the brand target', () => {
    expect(figures(base).ibu.off).toEqual({ text: 'on recipe', warn: false })
  })

  it('measures from the recipe (32.1 against 34.1 is 2 under, not 7.9)', () => {
    expect(figures({ ...base, ibu_recipe: 34.1, ibu_projected: 32.1 }).ibu.off).toEqual({ text: '2 under recipe', warn: true })
    expect(figures({ ...base, ibu_recipe: 34.1, ibu_projected: 36.6 }).ibu.off).toEqual({ text: '2.5 over recipe', warn: true })
  })

  it('stays green inside the IBU tolerance', () => {
    expect(figures({ ...base, ibu_tolerance: 2, ibu_projected: 33 }).ibu.off).toEqual({ text: '1.5 under recipe, within tolerance', warn: false })
    expect(figures({ ...base, ibu_tolerance: 2, ibu_projected: 31 }).ibu.off?.warn).toBe(true)
  })

  it('has no difference without a recipe IBU', () => {
    expect(figures({ ...base, ibu_recipe: null }).ibu.off).toBeNull()
  })

  it('the closed line still reads the projection', () => {
    expect(projectionsText(base)).toContain('IBU 34.5')
  })
})
