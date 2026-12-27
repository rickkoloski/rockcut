defmodule RockcutApi.Repo.Migrations.D72BatchPlannedPitchSource do
  @moduledoc """
  D72 Stop 4 (spec §7.1, decisions 22–24, L9): a batch's one planned pitch
  source, a brink or a purchased yeast lot (bricks or pitchables), or none.

    * `batches.planned_yeast_brink_id`: a brink (`yeast_brinks`);
    * `batches.planned_yeast_lot_id`: a yeast lot (`ingredient_lots`);
    * `batches_one_planned_source`: at most one of the two is set.

  Both are nullable with `ON DELETE SET NULL` (a brink or lot that goes
  leaves the batch with no planned source). A dumped brink or a used-up lot
  is not deleted, so it stays named ("YB2 is empty · Change").

  No rebuild: SQLite's `ADD COLUMN` takes a named CHECK that reads the row's
  other columns (as D67's `batches_turns`), and every existing row passes
  (both NULL). `down` drops the lot column first (its check reads the brink
  column), then the brink column; nothing else reads them.
  """
  use Ecto.Migration

  def up do
    execute("""
    ALTER TABLE "batches" ADD COLUMN "planned_yeast_brink_id" INTEGER
      CONSTRAINT "batches_planned_yeast_brink_id_fkey" REFERENCES "yeast_brinks"("id") ON DELETE SET NULL
    """)

    execute("""
    ALTER TABLE "batches" ADD COLUMN "planned_yeast_lot_id" INTEGER
      CONSTRAINT "batches_planned_yeast_lot_id_fkey" REFERENCES "ingredient_lots"("id") ON DELETE SET NULL
      CONSTRAINT "batches_one_planned_source" CHECK (
        planned_yeast_brink_id IS NULL OR planned_yeast_lot_id IS NULL
      )
    """)

    create index(:batches, [:planned_yeast_brink_id])
    create index(:batches, [:planned_yeast_lot_id])
  end

  def down do
    drop index(:batches, [:planned_yeast_lot_id])
    drop index(:batches, [:planned_yeast_brink_id])
    execute(~s|ALTER TABLE "batches" DROP COLUMN "planned_yeast_lot_id"|)
    execute(~s|ALTER TABLE "batches" DROP COLUMN "planned_yeast_brink_id"|)
  end
end
