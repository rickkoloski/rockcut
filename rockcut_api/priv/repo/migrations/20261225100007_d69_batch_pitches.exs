defmodule RockcutApi.Repo.Migrations.D69BatchPitches do
  @moduledoc """
  D69 Stop 4 (spec §8, §12; L13, L15): a pitch saved on the batch, not a turn.

  `brew_turn_pitches` gains `batch_id` (NOT NULL, the batch the pitch went
  into) and its `brew_turn_id` becomes nullable:

  - a **brew-day pitch** (D66 / D72) has both: its turn and the turn's batch;
  - an **Add to pitch** (decision 21, L15) has the batch only.

  Every existing row is a brew-day pitch, so `batch_id` is backfilled from
  its turn's batch (the count is logged, and the migration refuses to go on
  if any row is left without one). `TurnPitches` keeps reading brew-day
  pitches by turn.

  A repeated `client_id` answers the first: per turn for a brew-day pitch (as
  before, `brew_turn_pitches_turn_client`), per batch for an Add to pitch
  (`brew_turn_pitches_batch_client`, turn-less rows only).

  SQLite can't drop a NOT NULL, so the table is rebuilt as D66's
  `20261216130002` rebuilt `batch_recipe_lines`: foreign keys off, every row
  copied with its id, the old table dropped and the new one renamed in its
  place (`inventory_movements.brew_turn_pitch_id` keeps pointing at
  `brew_turn_pitches` by name), `foreign_key_check` empty before the commit.
  Prod has no brew turns, so no rows there.

  `down` deletes the turn-less rows (their lot movements lose the pitch id;
  their brink entries stay, as D64 entries), then rebuilds the table as it
  was.
  """
  use Ecto.Migration
  require Logger

  @disable_ddl_transaction true
  @disable_migration_lock true

  @columns ~w(id brew_turn_id source product_id lb quantity yeast_brink_id yeast_entry_id lot_id
              cells_billions pitched_on pitched_by_id device_id note client_id lock_version
              inserted_at updated_at linked_by_id linked_by_device_id linked_at)

  def up, do: rebuild(true)
  def down, do: rebuild(false)

  defp rebuild(up?) do
    in_transaction_without_fks(fn ->
      unless up? do
        q!(
          "UPDATE inventory_movements SET brew_turn_pitch_id = NULL WHERE brew_turn_pitch_id IN " <>
            "(SELECT id FROM brew_turn_pitches WHERE brew_turn_id IS NULL)"
        )

        q!("DELETE FROM brew_turn_pitches WHERE brew_turn_id IS NULL")
      end

      turn_null = if up?, do: "", else: " NOT NULL"

      batch_col =
        if up?,
          do:
            ~s|, "batch_id" INTEGER NOT NULL CONSTRAINT "brew_turn_pitches_batch_id_fkey" | <>
              ~s|REFERENCES "batches"("id") ON DELETE CASCADE|,
          else: ""

      q!("""
      CREATE TABLE "brew_turn_pitches_new" (
        "id" INTEGER PRIMARY KEY AUTOINCREMENT,
        "brew_turn_id" INTEGER#{turn_null} CONSTRAINT "brew_turn_pitches_brew_turn_id_fkey"
          REFERENCES "brew_turns"("id") ON DELETE CASCADE,
        "source" TEXT NOT NULL CONSTRAINT "brew_turn_pitches_source"
          CHECK (source IN ('brink', 'lot', 'none')),
        "product_id" INTEGER CONSTRAINT "brew_turn_pitches_product_id_fkey"
          REFERENCES "ingredient_products"("id") ON DELETE RESTRICT,
        "lb" DECIMAL,
        "quantity" DECIMAL,
        "yeast_brink_id" INTEGER CONSTRAINT "brew_turn_pitches_yeast_brink_id_fkey"
          REFERENCES "yeast_brinks"("id") ON DELETE RESTRICT,
        "yeast_entry_id" INTEGER CONSTRAINT "brew_turn_pitches_yeast_entry_id_fkey"
          REFERENCES "yeast_harvest_entries"("id") ON DELETE SET NULL,
        "lot_id" INTEGER CONSTRAINT "brew_turn_pitches_lot_id_fkey"
          REFERENCES "ingredient_lots"("id") ON DELETE RESTRICT,
        "cells_billions" DECIMAL,
        "pitched_on" TEXT NOT NULL,
        "pitched_by_id" INTEGER CONSTRAINT "brew_turn_pitches_pitched_by_id_fkey"
          REFERENCES "users"("id") ON DELETE SET NULL,
        "device_id" INTEGER CONSTRAINT "brew_turn_pitches_device_id_fkey"
          REFERENCES "users"("id") ON DELETE SET NULL,
        "note" TEXT,
        "client_id" TEXT,
        "lock_version" INTEGER DEFAULT 1 NOT NULL,
        "inserted_at" TEXT NOT NULL,
        "updated_at" TEXT NOT NULL,
        "linked_by_id" INTEGER CONSTRAINT "brew_turn_pitches_linked_by_id_fkey"
          REFERENCES "users"("id") ON DELETE SET NULL,
        "linked_by_device_id" INTEGER CONSTRAINT "brew_turn_pitches_linked_by_device_id_fkey"
          REFERENCES "users"("id") ON DELETE SET NULL,
        "linked_at" TEXT#{batch_col}
      )
      """)

      cols = Enum.map_join(@columns, ", ", &~s|"#{&1}"|)

      if up? do
        # The backfill: every existing pitch is a brew-day pitch; its batch is its turn's.
        q!(
          ~s|INSERT INTO "brew_turn_pitches_new" (#{cols}, "batch_id") | <>
            ~s|SELECT #{Enum.map_join(@columns, ", ", &~s|p."#{&1}"|)}, t."batch_id" | <>
            ~s|FROM "brew_turn_pitches" p JOIN "brew_turns" t ON t."id" = p."brew_turn_id"|
        )
      else
        q!(
          ~s|INSERT INTO "brew_turn_pitches_new" (#{cols}) SELECT #{cols} FROM "brew_turn_pitches"|
        )
      end

      %{rows: [[old]]} = q!("SELECT count(*) FROM brew_turn_pitches")
      %{rows: [[new]]} = q!("SELECT count(*) FROM brew_turn_pitches_new")
      if old != new, do: raise("brew_turn_pitches: #{old} rows, #{new} copied")

      if up? do
        Logger.info("D69 batch pitches: backfilled batch_id on #{new} of #{old} pitch(es)")
        IO.puts("D69 batch pitches: backfilled batch_id on #{new} of #{old} pitch(es)")
      end

      q!(~s|DROP TABLE "brew_turn_pitches"|)
      q!(~s|ALTER TABLE "brew_turn_pitches_new" RENAME TO "brew_turn_pitches"|)

      indexes =
        [
          "brew_turn_id",
          "product_id",
          "yeast_brink_id",
          "yeast_entry_id",
          "lot_id",
          "pitched_by_id",
          "device_id",
          "source"
        ] ++ if(up?, do: ["batch_id"], else: [])

      for col <- indexes do
        q!(~s|CREATE INDEX "brew_turn_pitches_#{col}_index" ON "brew_turn_pitches" ("#{col}")|)
      end

      q!(
        ~s|CREATE UNIQUE INDEX "brew_turn_pitches_turn_client" ON "brew_turn_pitches" | <>
          ~s|("brew_turn_id", "client_id") WHERE client_id IS NOT NULL|
      )

      if up? do
        q!(
          ~s|CREATE UNIQUE INDEX "brew_turn_pitches_batch_client" ON "brew_turn_pitches" | <>
            ~s|("batch_id", "client_id") WHERE client_id IS NOT NULL AND brew_turn_id IS NULL|
        )
      end
    end)
  end

  defp q!(sql, params \\ []), do: repo().query!(sql, params)

  defp in_transaction_without_fks(fun) do
    repo().checkout(fn ->
      q!("PRAGMA foreign_keys = OFF")

      try do
        {:ok, _} =
          repo().transaction(fn ->
            fun.()

            case q!("PRAGMA foreign_key_check") do
              %{rows: []} -> :ok
              %{rows: rows} -> raise "foreign_key_check failed: #{inspect(rows)}"
            end
          end)
      after
        q!("PRAGMA foreign_keys = ON")
      end
    end)
  end
end
