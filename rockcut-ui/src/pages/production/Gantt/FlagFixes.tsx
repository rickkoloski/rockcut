import { useState } from "react";
import {
  Box,
  Button,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  FormControlLabel,
  Radio,
  RadioGroup,
  TextField,
  Typography,
} from "@mui/material";
import { useQueryClient } from "@tanstack/react-query";
import { Link as RouterLink } from "react-router-dom";
import parseApiError from "../../../lib/parseApiError";
import { useApiList, useApiQuery } from "../../../hooks/useApiQuery";
import { usePhoneBackCloses } from "../../../hooks/useBackCloses";
import useIsDevice from "../../../hooks/useIsDevice";
import { dayLabel, daysBetween, firstBrew } from "../../../lib/gantt";
import {
  prodPath,
  SCHEDULE_KEY,
  substituteLines,
  type Flag,
  type NotReadyFix,
  type ShortFix,
  type VolumeFix,
} from "../../../lib/production";
import type {
  IngredientLot,
  IngredientProduct,
  PurchaseOrder,
} from "../../../lib/types";
import OrderDialog from "../../ingredients/OrderDialog";
import MoveDialog from "../../ingredients/MoveDialog";
import DateField from "../DateField";
import ErrorAlert from "../ErrorAlert";
import { useFlows } from "./flowsContext";
import { useFlagErrorSink, useFlagFixHost } from "./flagFixContext";

/** "#41 Enos Pils" from a flag's text ("#41 Enos Pils: …"). */
const batchTitle = (flag: Flag) => flag.message.split(": ")[0];

/**
 * D67 Stop 5 (spec §6.2, §8.3, §4.2): a planned-need flag's fix buttons,
 * each opening an existing dialog with its values filled. Not on a muted
 * (pencilled) flag or one signed off. The brewhouse device gets the ones
 * it may do (a substitute, a recipe or turns change, a move or the
 * volume, with a staff code), not Add to an order or a lot's Move (§11).
 */
export default function FlagFixes({ flag }: { flag: Flag }) {
  const fix = flag.fix;
  if (!fix || flag.muted || flag.signed_off) return null;
  const batchId = flag.batch_ids[0];
  return (
    <Box
      sx={{ display: "flex", gap: 1, flexWrap: "wrap", mt: 1 }}
      data-testid="flag-fixes"
    >
      {fix.type === "short" && (
        <ShortFixes flag={flag} fix={fix} batchId={batchId} />
      )}
      {fix.type === "not_ready" && <NotReadyFixes fix={fix} />}
      {fix.type === "volume" && (
        <VolumeFixes flag={flag} fix={fix} batchId={batchId} />
      )}
    </Box>
  );
}

function ShortFixes({
  flag,
  fix,
  batchId,
}: {
  flag: Flag;
  fix: ShortFix;
  batchId: number;
}) {
  const isDevice = useIsDevice();
  const host = useFlagFixHost();
  const [open, setOpen] = useState<"order" | "substitute" | "move" | null>(
    null,
  );
  const grainLines = substituteLines(fix);
  return (
    <>
      {!isDevice && fix.product_id != null && (
        <Button
          size="small"
          variant="outlined"
          onClick={() => setOpen("order")}
          data-testid="fix-add-to-order"
        >
          Add to an order
        </Button>
      )}
      {grainLines.length > 0 && (
        <Button
          size="small"
          variant="outlined"
          onClick={() => setOpen("substitute")}
          data-testid="fix-substitute"
        >
          Use a substitute
        </Button>
      )}
      {host && (
        <Button
          size="small"
          variant="outlined"
          onClick={() => host.openBatch(batchId, "recipe")}
          data-testid="fix-recipe"
        >
          Pick another recipe or version
        </Button>
      )}
      {host && (
        <Button
          size="small"
          variant="outlined"
          onClick={() => setOpen("move")}
          data-testid="fix-move-batch"
        >
          Move the batch
        </Button>
      )}
      {open === "order" && fix.product_id != null && (
        <AddToOrder
          productId={fix.product_id}
          quantity={fix.short}
          onClose={() => setOpen(null)}
        />
      )}
      {open === "substitute" && (
        <SubstituteDialog
          title={batchTitle(flag)}
          batchId={batchId}
          productId={grainLines[0].product_id!}
          lineIds={grainLines
            .filter((l) => l.product_id === grainLines[0].product_id)
            .map((l) => l.line_id)}
          onClose={() => setOpen(null)}
        />
      )}
      {open === "move" && (
        <MoveBatchDialog
          title={batchTitle(flag)}
          batchId={batchId}
          item={fix.item}
          onClose={() => setOpen(null)}
        />
      )}
    </>
  );
}

// ── Add to an order (§6.2 item 1, L8) ──

interface OrderTarget {
  product_id: number;
  offer_id: number;
  supplier_party_id: number;
  supplier_name: string | null;
  packs: number;
  pack_name: string | null;
  price: string | null;
  order_id: number | null;
  open_orders: number;
}

/**
 * The supplier's single open order with a line for the shortage in whole
 * packs, or a new order when it has none or more than one. Saving doesn't
 * clear the flag (it says "on order"); receiving does.
 */
export function AddToOrder({
  productId,
  quantity,
  onClose,
  onDone,
}: {
  productId: number;
  quantity: string;
  onClose: () => void;
  /** D69 Stop 7: after saving (the board's warning card refreshes the board). */
  onDone?: () => void;
}) {
  const qc = useQueryClient();
  const flows = useFlows();
  const targetQuery = useApiQuery<OrderTarget>(
    ["ingredient_reorder", "target", productId, quantity],
    "/api/ingredient_reorder/target",
    { product_id: productId, quantity },
    { retry: false },
  );
  const target = targetQuery.data;
  const orderQuery = useApiQuery<PurchaseOrder>(
    ["purchase_orders", target?.order_id],
    `/api/purchase_orders/${target?.order_id ?? 0}`,
    undefined,
    { enabled: target?.order_id != null },
  );
  const failed = targetQuery.error ?? orderQuery.error;

  if (failed) {
    return (
      <Dialog
        open
        onClose={onClose}
        maxWidth="xs"
        fullWidth
        data-testid="fix-order-error"
      >
        <DialogTitle>Add to an order</DialogTitle>
        <DialogContent>
          <Typography variant="body2">{parseApiError(failed)}</Typography>
        </DialogContent>
        <DialogActions>
          <Button onClick={onClose}>Close</Button>
        </DialogActions>
      </Dialog>
    );
  }
  if (!target || (target.order_id != null && !orderQuery.data)) return null;
  const order = target.order_id != null ? orderQuery.data! : null;
  const line = {
    offerId: target.offer_id,
    packs: target.packs,
    price: target.price,
  };
  return (
    <OrderDialog
      open
      onClose={onClose}
      order={order ?? undefined}
      addLine={order ? line : undefined}
      initial={
        order
          ? undefined
          : { supplierId: target.supplier_party_id, lines: [line] }
      }
      titleNote={
        target.open_orders > 1
          ? `${target.supplier_name ?? "The supplier"} has ${target.open_orders} open orders: this is a new one`
          : undefined
      }
      onSaved={() => {
        void qc.invalidateQueries({ queryKey: SCHEDULE_KEY });
        onDone?.();
        flows.notify(
          "Added to the order. The flag says “on order” until it’s received.",
        );
      }}
    />
  );
}

// ── Use a substitute (§6.2 item 2, L10) ──

export function SubstituteDialog({
  title,
  batchId,
  productId,
  lineIds,
  onClose,
}: {
  title: string;
  batchId: number;
  productId: number;
  lineIds: number[];
  onClose: () => void;
}) {
  usePhoneBackCloses(true, onClose);
  const flows = useFlows();
  const query = useApiQuery<IngredientProduct>(
    ["ingredient_products", productId],
    `/api/ingredient_products/${productId}`,
  );
  const product = query.data;
  const subs = (product?.substitutes ?? []).filter((s) => s.active);
  const [pick, setPick] = useState<number | null>(null);
  const [amount, setAmount] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const chosen = pick ?? subs[0]?.id ?? null;

  const save = async () => {
    if (chosen == null) return;
    const typed = amount.trim();
    if (typed !== "" && !/^\d+(\.\d+)?$/.test(typed))
      return setError("The amount must be a number, like 12.5.");
    setBusy(true);
    const name = subs.find((s) => s.id === chosen)?.name ?? "the substitute";
    for (const lineId of lineIds) {
      const r = await flows.write(
        (a) =>
          a.post(prodPath("batches", batchId, "substitutions"), {
            line_id: lineId,
            product_id: chosen,
            amount: typed === "" ? null : typed,
          }),
        `${title}: ${product?.display_name ?? "the grain"} → ${name} (substitute).`,
      );
      if (!r.ok) {
        setBusy(false);
        if (r.code === "cancelled") return;
        return setError(r.error);
      }
    }
    setBusy(false);
    onClose();
  };

  return (
    <Dialog
      open
      onClose={onClose}
      maxWidth="xs"
      fullWidth
      data-testid="substitute-dialog"
    >
      <DialogTitle>Use a substitute</DialogTitle>
      <DialogContent
        sx={{ display: "flex", flexDirection: "column", gap: 1.5 }}
      >
        <ErrorAlert error={error} testId="substitute-error" />
        <Typography variant="body2">
          {title}: instead of {product?.display_name ?? "…"}. Only this batch
          changes; the recipe doesn’t.
        </Typography>
        {query.isLoading ? (
          <Typography variant="body2" color="text.secondary">
            Loading…
          </Typography>
        ) : subs.length === 0 ? (
          <Typography
            variant="body2"
            color="text.secondary"
            data-testid="substitute-none"
          >
            No substitutes are listed for{" "}
            {product?.display_name ?? "this grain"}. A Brewery manager adds them
            on its{" "}
            <RouterLink to={`/ingredients/products/${productId}`}>
              product page
            </RouterLink>
            .
          </Typography>
        ) : (
          <RadioGroup
            value={chosen ?? ""}
            onChange={(e) => setPick(Number(e.target.value))}
          >
            {subs.map((s) => (
              <FormControlLabel
                key={s.id}
                value={s.id}
                control={<Radio size="small" />}
                label={`${s.name} · ${Number(s.on_hand)} ${s.unit} on hand`}
                data-testid={`substitute-option-${s.id}`}
              />
            ))}
          </RadioGroup>
        )}
        {subs.length > 0 && (
          <TextField
            size="small"
            label="Amount per turn"
            placeholder="The recipe’s amount"
            helperText="Leave blank for the same amount as the recipe."
            value={amount}
            onChange={(e) => setAmount(e.target.value)}
            slotProps={{
              htmlInput: {
                inputMode: "decimal",
                "data-testid": "substitute-amount",
              },
            }}
          />
        )}
      </DialogContent>
      <DialogActions>
        <Button onClick={onClose} data-testid="substitute-cancel">
          Cancel
        </Button>
        <Button
          variant="contained"
          disabled={busy || chosen == null}
          onClick={save}
          data-testid="substitute-save"
        >
          Use it
        </Button>
      </DialogActions>
    </Dialog>
  );
}

// ── Move the batch (§6.2 item 4) ──

/**
 * The batch's brew day moved, with D47's move prompt (move all / move
 * only). The day is filled with the latest day before its brew day on
 * which stock covers it (`/cover_day`), else left as it is.
 */
function MoveBatchDialog({
  title,
  batchId,
  item,
  onClose,
}: {
  title: string;
  batchId: number;
  item: string;
  onClose: () => void;
}) {
  usePhoneBackCloses(true, onClose);
  const flows = useFlows();
  const host = useFlagFixHost();
  const batch = host?.batches.find((b) => b.id === batchId);
  const brew = batch ? firstBrew(batch.steps) : null;
  const cover = useApiQuery<{ day: string | null }>(
    [...SCHEDULE_KEY, "cover_day", batchId, item],
    prodPath("batches", batchId, "cover_day"),
    { item },
  );
  const found = cover.data?.day ?? null;
  const [day, setDay] = useState<string | null>(null);
  const picked = day ?? found ?? brew?.due_on ?? "";
  const [error, setError] = useState<string | null>(null);

  const move = async () => {
    if (!brew || !picked) return;
    const r = await flows.moveSteps(
      [brew.id],
      daysBetween(brew.due_on, picked),
    );
    if (r == null) return;
    if (!r.ok) return setError(r.error);
    onClose();
  };

  return (
    <Dialog
      open
      onClose={onClose}
      maxWidth="xs"
      fullWidth
      data-testid="move-batch-dialog"
    >
      <DialogTitle>Move {title}</DialogTitle>
      <DialogContent
        sx={{ display: "flex", flexDirection: "column", gap: 1.5 }}
      >
        <ErrorAlert error={error} testId="move-batch-error" />
        {!brew ? (
          <Typography variant="body2">
            Its brew day isn’t on the schedule now. Show its dates on the Gantt
            to move it.
          </Typography>
        ) : (
          <>
            <Typography variant="body2" data-testid="move-batch-hint">
              {cover.isLoading
                ? "Finding the first day the stock covers it…"
                : found
                  ? `The stock covers it if it brews on ${dayLabel(found)} or earlier (on order doesn’t count).`
                  : "No day before its brew day has the stock for it (on order doesn’t count). Pick a day, or fix it another way."}
            </Typography>
            <DateField
              size="small"
              label="Brew day"
              value={picked}
              onCommit={setDay}
              slotProps={{ htmlInput: { "data-testid": "move-batch-day" } }}
            />
          </>
        )}
      </DialogContent>
      <DialogActions>
        <Button onClick={onClose} data-testid="move-batch-cancel">
          Cancel
        </Button>
        <Button
          variant="contained"
          disabled={!brew || !picked || picked === brew.due_on}
          onClick={move}
          data-testid="move-batch-save"
        >
          Move
        </Button>
      </DialogActions>
    </Dialog>
  );
}

// ── Not ready to use → Move (§8.3) ──

function NotReadyFixes({ fix }: { fix: NotReadyFix }) {
  const isDevice = useIsDevice();
  const [open, setOpen] = useState<NotReadyFix["moves"][number] | null>(null);
  if (isDevice) return null;
  return (
    <>
      {fix.moves.map((m) => (
        <Button
          key={`${m.lot_id}-${m.from_location_id}`}
          size="small"
          variant="outlined"
          onClick={() => setOpen(m)}
          data-testid={`fix-lot-move-${m.lot_id}`}
        >
          Move {m.amount} {m.unit} (lot {m.lot_number ?? m.lot_id})
        </Button>
      ))}
      {open && <LotMove move={open} onClose={() => setOpen(null)} />}
    </>
  );
}

export function LotMove({
  move,
  onClose,
  onDone,
}: {
  move: NotReadyFix["moves"][number];
  onClose: () => void;
  /** D69 Stop 7: after the move (the board's warning card refreshes the board). */
  onDone?: () => void;
}) {
  const qc = useQueryClient();
  const product = useApiQuery<IngredientProduct>(
    ["ingredient_products", move.product_id],
    `/api/ingredient_products/${move.product_id}`,
  ).data;
  const { data: lots, isLoading } = useApiList<IngredientLot>(
    ["ingredient_lots", { product_id: move.product_id }],
    "/api/ingredient_lots",
    { product_id: move.product_id },
  );
  if (!product || isLoading || !lots) return null;
  return (
    <MoveDialog
      open
      onClose={onClose}
      product={product}
      lots={lots}
      lotId={move.lot_id}
      fromId={move.from_location_id}
      toId={move.to_location_id}
      amount={Number(move.amount)}
      onMoved={() => {
        void qc.invalidateQueries({ queryKey: SCHEDULE_KEY });
        onDone?.();
      }}
    />
  );
}

// ── Volume mismatch (§4.2, L2) ──

function VolumeFixes({
  flag,
  fix,
  batchId,
}: {
  flag: Flag;
  fix: VolumeFix;
  batchId: number;
}) {
  const flows = useFlows();
  const host = useFlagFixHost();
  // QA gap 12: a stale Set volume's 409 refreshes the schedule, which can
  // remove this row; the dialog around it shows the sentence then.
  const sink = useFlagErrorSink();
  const [error, setError] = useState<string | null>(null);
  const report = sink ?? setError;
  return (
    <>
      {host && (
        <Button
          size="small"
          variant="outlined"
          onClick={() => host.openBatch(batchId, "turns")}
          data-testid="fix-change-turns"
        >
          Change turns
        </Button>
      )}
      <Button
        size="small"
        variant="outlined"
        onClick={async () => {
          report(null);
          const r = await flows.write(
            (a) =>
              a.patch(prodPath("batches", batchId), {
                volume_bbl: fix.volume,
                lock_version: fix.lock_version ?? undefined,
              }),
            `${batchTitle(flag)}: volume is now ${fix.volume} bbl.`,
          );
          report(r.ok || r.code === "cancelled" ? null : r.error);
        }}
        data-testid="fix-set-volume"
      >
        Set volume to {fix.volume} bbl
      </Button>
      {error && (
        <Typography
          variant="caption"
          color="error"
          role="alert"
          sx={{ width: "100%" }}
        >
          {error}
        </Typography>
      )}
    </>
  );
}
