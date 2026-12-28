import Config

# Configure your database
#
# The MIX_TEST_PARTITION environment variable can be used
# to provide built-in test partitioning in CI environment.
# Run `mix help test` for more information.
config :rockcut_api, RockcutApi.Repo,
  database: Path.expand("../rockcut_api_test.db", __DIR__),
  pool_size: 5,
  pool: Ecto.Adapters.SQL.Sandbox,
  # Async tests write to one SQLite file: wait for a lock instead of
  # failing with "Database busy" (seen in TaskBoardTest setup).
  busy_timeout: 10_000

# We don't run a server during test. If one is required,
# you can enable the server option below.
config :rockcut_api, RockcutApiWeb.Endpoint,
  http: [ip: {127, 0, 0, 1}, port: 4002],
  secret_key_base: "zCrVvgYgVY6SnhghLQsR4kdW3nSFynsKXKWQo4xbRrJEnrhscdx1HiAm4JNV4BOk",
  server: false

# In test we don't send emails
config :rockcut_api, RockcutApi.Mailer, adapter: Swoosh.Adapters.Test

# Don't run the reminder scanner in tests — they drive Reminders.run/1 directly.
config :rockcut_api, RockcutApi.Reminders.Scheduler, enabled: false

# D66 Stop 0 (3856): no repo health logging in tests (its ExUnit drives the functions).
config :rockcut_api, RockcutApi.Repo.Health, enabled: false

# D74: no request timing file in tests (its ExUnit turns it on per test).
config :rockcut_api, :request_timing, false

# Disable swoosh api client as it is only required for production adapters
config :swoosh, :api_client, false

# Print only warnings and errors during test
config :logger, level: :warning

# Initialize plugs at runtime for faster test compilation
config :phoenix, :plug_init_mode, :runtime

# D30: never read a developer's local rockcut_api/.env.synthetic in tests.
config :rockcut_api, :seed_env_file, nil

# Deliver notification email/push inline in tests (D35): no task outlives its test.
config :rockcut_api, :async_delivery, false

# D37: a fixed staff-code key for tests (prod reads STAFF_CODE_KEY).
config :rockcut_api,
       :staff_code_key,
       Base.decode64!("dGVzdC1vbmx5LXN0YWZmLWNvZGUta2V5LTMyYnl0ZSE=")
