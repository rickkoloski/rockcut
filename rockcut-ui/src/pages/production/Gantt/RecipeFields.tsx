import { useEffect } from 'react'
import { Alert, Box, ListSubheader, MenuItem, TextField, Typography } from '@mui/material'
import { defaultTurns, findVersion, mismatchSentence, NO_RECIPE, turnsByDay, turnsText, type BatchRecipeFields, type CurrentVersion } from '../../../lib/batchRecipe'
import { defaultChoice, useBrandRecipes, type RecipeChoice } from './recipeChoice'

interface Props {
  brandId: number | ''
  volume: number | null
  twoDays: boolean
  /** null: not chosen yet (the brand's default once its recipes load). */
  value: RecipeChoice | null
  onChange: (c: RecipeChoice) => void
  testId: string
  size?: 'small' | 'medium'
  /** The batch's saved version (QA gap 10): offered as the current value when the picker doesn't list it, never for new choices. */
  current?: CurrentVersion | null
}

/**
 * D67 §4.2: Recipe (the brand's recipes in use, each with its published
 * versions, newest first; or No recipe), Turns 1–3 with "2 turns × 7 bbl =
 * 14 bbl", and on a two-day brew "Day 1: _ turns · Day 2: _ turns". The
 * volume-mismatch sentence shows before saving; Save is never refused.
 */
export default function RecipeFields({ brandId, volume, twoDays, value, onChange, testId, size, current }: Props) {
  const { recipes, loaded } = useBrandRecipes(brandId)

  // The brand's default once its recipes are in.
  useEffect(() => {
    if (value === null && brandId && loaded) onChange(defaultChoice(recipes, volume))
  }, [value, brandId, loaded, recipes, volume, onChange])

  const found = value ? findVersion(recipes, value.versionId) : null
  // QA gap 10: a retired recipe's version the batch is on (not in the picker).
  const kept = !found && current && value?.versionId === current.versionId ? current : null
  const yieldBbl = found?.version.target_yield_bbl ?? kept?.targetYield ?? null

  // Turns follow the volume until the brewer picks them.
  useEffect(() => {
    if (!value || value.turnsTouched || value.versionId == null) return
    const t = defaultTurns(volume, yieldBbl)
    if (t !== value.turns) onChange({ ...value, turns: t })
  }, [value, volume, yieldBbl, onChange])

  if (!brandId) return null
  const choice = value ?? defaultChoice(recipes, volume)
  const turns = choice.turns ?? 1
  const [d1, d2] = turnsByDay(turns, twoDays, choice.dayOne)
  const mismatch = choice.versionId != null ? mismatchSentence(volume, choice.turns, yieldBbl) : null

  const pick = (raw: string) => {
    if (raw === 'none') return onChange({ versionId: null, turns: null, dayOne: null, turnsTouched: false })
    const v = findVersion(recipes, Number(raw))?.version
    onChange({
      versionId: Number(raw),
      turns: choice.turnsTouched && choice.turns ? choice.turns : defaultTurns(volume, v?.target_yield_bbl),
      dayOne: choice.dayOne,
      turnsTouched: choice.turnsTouched,
    })
  }

  const items = [
    <MenuItem key="none" value="none" data-testid={`${testId}-recipe-none`}>
      No recipe
    </MenuItem>,
    ...(kept
      ? [
          <MenuItem key="kept" value={String(kept.versionId)} data-testid={`${testId}-recipe-current`}>
            {kept.label}
          </MenuItem>,
        ]
      : []),
    ...recipes.flatMap((r) => [
      <ListSubheader key={`r${r.id}`}>{r.name}</ListSubheader>,
      ...r.versions.map((v) => (
        <MenuItem key={v.id} value={String(v.id)} data-testid={`${testId}-recipe-${v.id}`}>
          {r.name} {v.display_label}
        </MenuItem>
      )),
    ]),
  ]

  return (
    <Box sx={{ display: 'flex', flexDirection: 'column', gap: 1, minWidth: 0 }} data-testid={`${testId}-recipe-fields`}>
      <TextField
        select
        size={size}
        label="Recipe"
        value={!loaded ? '' : choice.versionId == null ? 'none' : found || kept ? String(choice.versionId) : ''}
        onChange={(e) => pick(e.target.value)}
        helperText={choice.versionId == null && loaded ? (recipes.length ? NO_RECIPE : `This brand has no recipe in use. ${NO_RECIPE}.`) : undefined}
        slotProps={{ select: { SelectDisplayProps: { 'data-testid': `${testId}-recipe` } as object }, formHelperText: { 'data-testid': `${testId}-no-recipe` } as object }}
      >
        {items}
      </TextField>
      {choice.versionId != null && (
        <Box sx={{ display: 'flex', gap: 1, flexWrap: 'wrap', alignItems: 'flex-start' }}>
          <TextField
            select
            size={size}
            label="Turns"
            value={choice.turns ?? ''}
            onChange={(e) => onChange({ ...choice, turns: Number(e.target.value), turnsTouched: true })}
            helperText={yieldBbl ? turnsText(turns, yieldBbl) : undefined}
            sx={{ minWidth: 110 }}
            slotProps={{ select: { SelectDisplayProps: { 'data-testid': `${testId}-turns` } as object }, formHelperText: { 'data-testid': `${testId}-turns-text` } as object }}
          >
            {[1, 2, 3].map((n) => (
              <MenuItem key={n} value={n} data-testid={`${testId}-turns-${n}`}>
                {n}
              </MenuItem>
            ))}
          </TextField>
          {twoDays && (
            <Box sx={{ display: 'flex', gap: 1, alignItems: 'center', flexWrap: 'wrap' }}>
              <TextField
                select
                size={size}
                label="Day 1"
                value={d1}
                onChange={(e) => onChange({ ...choice, dayOne: Number(e.target.value) })}
                sx={{ minWidth: 90 }}
                slotProps={{ select: { SelectDisplayProps: { 'data-testid': `${testId}-day-one` } as object } }}
              >
                {Array.from({ length: turns + 1 }, (_, n) => (
                  <MenuItem key={n} value={n} data-testid={`${testId}-day-one-${n}`}>
                    {n}
                  </MenuItem>
                ))}
              </TextField>
              <Typography variant="body2" data-testid={`${testId}-day-split`}>
                Day 1: {d1} {d1 === 1 ? 'turn' : 'turns'} · Day 2: {d2} {d2 === 1 ? 'turn' : 'turns'}
              </Typography>
            </Box>
          )}
        </Box>
      )}
      {mismatch && (
        <Alert severity="info" data-testid={`${testId}-mismatch`}>
          The {mismatch}.
        </Alert>
      )}
    </Box>
  )
}

/** A recipe that can't be changed here: a split's part (its parent's, with its share) or a brewed batch. */
export function RecipeReadOnly({ batch, testId }: { batch: BatchRecipeFields & { brew_two_days?: boolean }; testId: string }) {
  const split = batch.turns_by_day
  const text = batch.recipe_label
    ? [
        batch.recipe_label,
        batch.turns && `${batch.turns} ${batch.turns === 1 ? 'turn' : 'turns'}`,
        batch.brew_two_days && split && `Day 1: ${split[0]} · Day 2: ${split[1]}`,
        batch.recipe_from_parent && batch.share != null && `this part’s share ${Math.round(batch.share * 1000) / 10} %`,
      ]
        .filter(Boolean)
        .join(' · ')
    : batch.recipe_from_parent
      ? NO_RECIPE
      : 'none'
  return (
    <Box data-testid={`${testId}-recipe-readonly`}>
      <Typography variant="body2">
        {batch.recipe_from_parent ? 'Recipe (the parent’s): ' : 'Recipe: '}
        <span data-testid={`${testId}-recipe-text`}>{text}</span>
      </Typography>
      <Typography variant="caption" color="text.secondary">
        {batch.recipe_from_parent ? 'A part brews its parent’s recipe; change it on the parent.' : 'Brewed: the recipe can’t be changed here.'}
      </Typography>
    </Box>
  )
}
