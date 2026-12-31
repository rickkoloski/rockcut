defmodule RockcutApi.Application do
  # See https://hexdocs.pm/elixir/Application.html
  # for more information on OTP Applications
  @moduledoc false

  use Application

  @impl true
  def start(_type, _args) do
    children =
      [
        RockcutApiWeb.Telemetry,
        RockcutApi.Repo,
        # D66 Stop 0 (3856): query times and SQLite health, logged; off in :test.
        RockcutApi.Repo.Health,
        {Ecto.Migrator,
         repos: Application.fetch_env!(:rockcut_api, :ecto_repos), skip: skip_migrations?()},
        {DNSCluster, query: Application.get_env(:rockcut_api, :dns_cluster_query) || :ignore},
        {Phoenix.PubSub, name: RockcutApi.PubSub},
        # Periodic shift-reminder scanner (D22); no-ops in :test.
        RockcutApi.Reminders.Scheduler,
        # Wrong pairing-code counter per IP (D33).
        RockcutApi.Devices.PairingRateLimiter,
        # Wrong staff-code counter per tablet (D37).
        RockcutApi.StaffCodes.RateLimiter,
        # Lines just removed from a draft, for Undo (D68 Stop 7c).
        RockcutApi.Recipes.RemovedLines,
        # Who else read a brew turn in the last minute, "also here" (D72).
        RockcutApi.Production.TurnPresence
      ] ++
        RockcutApiWeb.RequestTiming.children() ++
        [
          # Start to serve requests, typically the last entry
          RockcutApiWeb.Endpoint
        ]

    # See https://hexdocs.pm/elixir/Supervisor.html
    # for other strategies and supported options
    opts = [strategy: :one_for_one, name: RockcutApi.Supervisor]
    # D67 Stop 0: the schedule read's timing (on in dev and DEV only).
    RockcutApi.Production.ReadTiming.attach()
    # D74: one line per API request, to a file (on in dev and DEV only).
    RockcutApiWeb.RequestTiming.attach()
    Supervisor.start_link(children, opts)
  end

  # Tell Phoenix to update the endpoint configuration
  # whenever the application is updated.
  @impl true
  def config_change(changed, _new, removed) do
    RockcutApiWeb.Endpoint.config_change(changed, removed)
    :ok
  end

  defp skip_migrations?() do
    # By default, sqlite migrations are run when using a release
    System.get_env("RELEASE_NAME") == nil
  end
end
