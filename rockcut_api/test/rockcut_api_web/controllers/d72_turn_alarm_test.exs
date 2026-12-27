defmodule RockcutApiWeb.D72TurnAlarmTest do
  @moduledoc """
  D72 Stop 3 (spec §6.4, §11; decision 21; L8): the turn screen's bell.

    * `GET /api/me` returns `turn_alarm`; `PATCH /api/me` `{turn_alarm}`
      saves a person's own;
    * the brewhouse device changes its own with no staff code, not logged;
      it keeps its own when someone holds it with a code;
    * a device can't change another account's (Authz), and the Taproom
      tablet can't change its own (as its theme today: refused, 403);
    * an invalid value is 422 with a sentence; other fields are 422.
  """
  use RockcutApiWeb.ConnCase, async: false

  import RockcutApi.PersonaFixtures

  alias RockcutApi.{Accounts, AccountsFixtures, Authz, Repo, StaffCodes}
  alias RockcutApi.Accounts.AuditEntry

  setup do
    p = personas(~w(owner breweryMgr brewer1 bartender1))
    device = AccountsFixtures.device_fixture(%{home: "brewery", name: "Brewhouse"})
    token = AccountsFixtures.device_token_fixture(device, "Brewhouse Tab")
    {:ok, _} = StaffCodes.set(p["brewer1"], "1111", p["breweryMgr"])
    %{p: p, device: Accounts.get_user!(device.id), token: token}
  end

  test "a person: off by default; PATCH saves it; GET /api/me returns it", %{p: p} do
    b = p["brewer1"]
    assert json_response(call(b, :get, "/api/me"), 200)["turn_alarm"] == "off"

    for v <- ~w(alarm alarm_wake off) do
      assert json_response(call(b, :patch, "/api/me", %{turn_alarm: v}), 200) == %{
               "turn_alarm" => v
             }

      assert Accounts.get_user!(b.id).turn_alarm == v
    end

    # A person's setting follows them (another session reads the same).
    call(b, :patch, "/api/me", %{turn_alarm: "alarm"})
    assert json_response(call(b, :get, "/api/me"), 200)["turn_alarm"] == "alarm"
  end

  test "an invalid value is 422 with a sentence; nothing else can be set here", %{p: p} do
    b = p["brewer1"]
    body = json_response(call(b, :patch, "/api/me", %{turn_alarm: "loud"}), 422)

    assert body["errors"]["turn_alarm"] == [
             "Pick an alarm setting: off, alarm, or alarm and keep the screen on."
           ]

    assert json_response(call(b, :patch, "/api/me", %{}), 422)["errors"]["base"] == [
             "Only the alarm setting can be changed here."
           ]

    assert json_response(call(b, :patch, "/api/me", %{turn_alarm: "off", is_owner: true}), 422)
    refute Accounts.get_user!(b.id).is_owner
  end

  test "the brewhouse device: alarm_wake by default; its own change with no code, not logged",
       ctx do
    assert json_response(call_device(ctx.token, :get, "/api/me"), 200)["turn_alarm"] ==
             "alarm_wake"

    audits = Repo.aggregate(AuditEntry, :count)

    assert json_response(call_device(ctx.token, :patch, "/api/me", %{turn_alarm: "alarm"}), 200) ==
             %{"turn_alarm" => "alarm"}

    assert Accounts.get_user!(ctx.device.id).turn_alarm == "alarm"
    assert Repo.aggregate(AuditEntry, :count) == audits
  end

  test "held with a staff code, the device keeps its own setting (decision 21)", ctx do
    # brewer1's own is off; the device's stays alarm_wake, with or without a code.
    assert Accounts.get_user!(ctx.p["brewer1"].id).turn_alarm == "off"

    assert json_response(call_device(ctx.token, :get, "/api/me", %{staff_code: "1111"}), 200)[
             "turn_alarm"
           ] == "alarm_wake"

    # A code sent with the change changes the device's, never the person's.
    call_device(ctx.token, :patch, "/api/me", %{turn_alarm: "off", staff_code: "1111"})
    assert Accounts.get_user!(ctx.device.id).turn_alarm == "off"
    assert Accounts.get_user!(ctx.p["brewer1"].id).turn_alarm == "off"
    call(ctx.p["brewer1"], :patch, "/api/me", %{turn_alarm: "alarm"})
    assert Accounts.get_user!(ctx.device.id).turn_alarm == "off"
  end

  test "Authz: own only; a device never another account's; the Taproom tablet refused", ctx do
    {tap, tap_token} = taproom_device()
    tap = Accounts.get_user!(tap.id)

    # People: their own, never someone else's (owners pass the shortcut).
    for who <- ~w(brewer1 bartender1 breweryMgr),
        do: assert(Authz.can?(ctx.p[who], :set_turn_alarm, ctx.p[who]), who)

    refute Authz.can?(ctx.p["breweryMgr"], :set_turn_alarm, ctx.p["brewer1"])

    # Devices: the brewhouse device its own; no device another account's.
    assert Authz.can?(ctx.device, :set_turn_alarm, ctx.device)
    refute Authz.can?(ctx.device, :set_turn_alarm, ctx.p["brewer1"])
    refute Authz.can?(ctx.device, :set_turn_alarm, tap)
    refute Authz.can?(tap, :set_turn_alarm, ctx.device)

    # The Taproom tablet: refused for its own, as its theme is today.
    refute Authz.can?(tap, :set_turn_alarm, tap)
    assert call_device(tap_token, :patch, "/api/me", %{turn_alarm: "off"}).status == 403
    assert Accounts.get_user!(tap.id).turn_alarm == "alarm_wake"
    assert call_device(tap_token, :put, "/api/me/color_mode", %{color_mode: "dark"}).status == 403
  end
end
