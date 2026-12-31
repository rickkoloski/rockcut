import { describe, expect, it } from 'vitest'
import { readMigration } from './e2e-migration.mjs'

const mig = (body, { fn = 'change', before = '', after = '' } = {}) => `defmodule RockcutApi.Repo.Migrations.X do
  @moduledoc """
  Text with def change do and execute in it.
  """
  use Ecto.Migration
${before}
  def ${fn} do
${body.split('\n').map((l) => `    ${l}`).join('\n')}
  end
${after}
end
`

describe('a migration that only adds', () => {
  it('a new table with its index, and what it points at', () => {
    const r = readMigration(mig(`create table(:turn_events) do
  add :kind, :string, null: false
  add :turn_id, references(:brew_turns, on_delete: :delete_all), null: false # "quoted"
  timestamps(type: :utc_datetime)
end

create index(:turn_events, [:turn_id])
create unique_index(:turn_events, [:turn_id, :kind],
         name: :one_each
       )`))
    expect(r).toEqual({ additive: true, tables: ['turn_events'], references: ['brew_turns'] })
  })

  it('a nullable column, and a required one with a default', () => {
    expect(readMigration(mig(`alter table(:brew_turn_readings) do
  add :typed_unit, :string
  add :on_schedule, :boolean, null: false, default: false
end`))).toEqual({ additive: true, tables: ['brew_turn_readings'], references: [] })
  })

  it('reads up, whatever down does', () => {
    const r = readMigration(mig('create index(:a, [:b])', { fn: 'up', after: '\n  def down do\n    execute "DROP INDEX x"\n  end' }))
    expect(r).toMatchObject({ additive: true, tables: ['a'] })
  })
})

describe('anything else is a full run', () => {
  it.each([
    ['execute', 'execute "UPDATE a SET b = 1"'],
    ['modify', 'alter table(:a) do\n  modify :b, :text\nend'],
    ['remove', 'alter table(:a) do\n  add :c, :text\n  remove :b\nend'],
    ['rename', 'rename table(:a), :b, to: :c'],
    ['drop', 'drop table(:a)'],
    ['a dropped index', 'drop index(:a, [:b])'],
    ['a required column with no default', 'alter table(:a) do\n  add :b, :string, null: false\nend'],
    ['a nil default', 'alter table(:a) do\n  add :b, :string, null: false, default: nil\nend'],
    ['a constraint', 'create constraint(:a, :positive, check: "b > 0")'],
    ['a helper', 'create index(:a, [:b])\nbackfill()'],
    ['a loop', 'for t <- [:a, :b] do\n  alter table(t) do\n    add :c, :text\n  end\nend'],
    ['a table by variable', 'create table(@name) do\n  add :c, :text\nend'],
    ['a fragment', 'alter table(:a) do\n  add :b, :string, default: fragment("now()")\nend'],
    ['a heredoc', 'x = """\ncreate table\n"""'],
    ['an add with a pipe after it', 'create index(:a, [:b]) |> run()'],
    ['nothing', ''],
  ])('%s', (_name, body) => {
    expect(readMigration(mig(body)).additive).toBe(false)
  })
  it('a file it cannot place: no change or up, both, or a one-line def', () => {
    expect(readMigration('defmodule X do\nend').additive).toBe(false)
    expect(readMigration(mig('create index(:a, [:b])', { after: '\n  def up do\n  end' })).additive).toBe(false)
    expect(readMigration('defmodule X do\n  def change, do: create(index(:a, [:b]))\nend').additive).toBe(false)
  })
})
