# D68 plan: the 19-recipe check reads a local, git-excluded file; the lead
# runs it with `mix test --only workbook`.
ExUnit.start(exclude: [:workbook])
Ecto.Adapters.SQL.Sandbox.mode(RockcutApi.Repo, :manual)

# D30: synthetic personas need a seed password; there is no default in code.
if System.get_env("SEED_PASSWORD") in [nil, ""],
  do: System.put_env("SEED_PASSWORD", "synthetic-test-password")
