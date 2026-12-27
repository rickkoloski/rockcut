import { describe, expect, it } from 'vitest'
import { pitchStrainDefault, type PitchBrink, type PitchLot, type PlannedSource, type TurnYeast } from './brewDay'

// D72 Stop 6a gap 7: the Pitch form opens on the planned source whatever list it came from.

const lot = (id: number, product_id: number): PitchLot => ({ id, lot_number: `Y${id}`, product_id, product: null, unit: 'pitchables', on_hand: '6', pitch_bbl: '7', quantity: 2 })
const brink = (id: number, product_ids: number[]): PitchBrink => ({ id, name: `YB${id}`, record_id: id, lock_version: 1, generation: 1, coferment: false, product_ids, strains: [], on_hand_lb: '40', count: null, lb: null })
const planned = (kind: 'brink' | 'lot' | null, id: number | null): PlannedSource =>
  ({ kind, id, name: null, key: kind ? `${kind}:${id}` : null, empty: false, detail: '', state: 'selection_needed', text: '' }) as unknown as PlannedSource

const yeast = (p: PlannedSource | undefined): Pick<TurnYeast, 'strain_id' | 'brinks' | 'lots' | 'planned_source'> => ({
  strain_id: 10,
  brinks: [brink(1, [10]), brink(2, [20])],
  lots: [lot(5, 10), lot(6, 20)],
  planned_source: p,
})

describe('pitchStrainDefault', () => {
  it("the recipe's strain when nothing is planned, or the planned source holds it", () => {
    expect(pitchStrainDefault(yeast(undefined))).toBe(10)
    expect(pitchStrainDefault(yeast(planned(null, null)))).toBe(10)
    expect(pitchStrainDefault(yeast(planned('lot', 5)))).toBe(10)
    expect(pitchStrainDefault(yeast(planned('brink', 1)))).toBe(10)
  })

  it('a lot or brink from "Other strains…": its strain, so the form can preselect it', () => {
    expect(pitchStrainDefault(yeast(planned('lot', 6)))).toBe(20)
    expect(pitchStrainDefault(yeast(planned('brink', 2)))).toBe(20)
  })

  it('a planned source no longer listed (used up, dumped): the recipe strain', () => {
    expect(pitchStrainDefault(yeast(planned('lot', 99)))).toBe(10)
  })
})
