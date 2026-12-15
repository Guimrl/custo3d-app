import AddIcon from "@mui/icons-material/Add";
import DeleteOutlineIcon from "@mui/icons-material/DeleteOutlined";
import {
  Alert,
  Box,
  Button,
  Checkbox,
  Chip,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  Divider,
  FormControlLabel,
  IconButton,
  MenuItem,
  Stack,
  Table,
  TableBody,
  TableCell,
  TableContainer,
  TableHead,
  TableRow,
  TextField,
  Tooltip,
  Typography,
} from "@mui/material";
import { useEffect, useState, type ReactNode } from "react";
import { api, ApiError, errorMessage } from "../api";
import { useResource } from "../hooks/useResource";
import { round2 } from "../lib/calc";
import { countPriceOf, keptPrice, needsCountBeforeMove } from "../lib/displays";
import { date, money, today } from "../lib/format";
import { activeVariants } from "../lib/products";
import { PAYMENT_LABELS } from "../lib/sales";
import { locationLabel, MOVEMENT_LABELS, signedQuantity } from "../lib/stock";
import type {
  DisplayCountDoc,
  DisplayDoc,
  LocationDoc,
  MoveLine,
  PartnerDoc,
  PaymentMethod,
  ProductDoc,
  StockMovementDoc,
} from "../lib/types";
import { EmptyState, FieldGrid, Loading, NumberField } from "./common";
import { useFeedback } from "./FeedbackProvider";

/** Casca comum: título, erro, Cancelar e o botão de confirmar. */
const ActionDialog = ({
  title,
  error,
  busy,
  submitLabel,
  onSubmit,
  onClose,
  maxWidth = "sm",
  children,
}: {
  title: string;
  error: string;
  busy: boolean;
  submitLabel?: string;
  onSubmit?: () => void;
  onClose: () => void;
  maxWidth?: "sm" | "md";
  children: ReactNode;
}) => (
  <Dialog open onClose={busy ? undefined : onClose} maxWidth={maxWidth} fullWidth>
    <DialogTitle>{title}</DialogTitle>
    <DialogContent>
      <Stack spacing={2} sx={{ pt: 1 }}>
        {error && <Alert severity="error">{error}</Alert>}
        {children}
      </Stack>
    </DialogContent>
    <DialogActions sx={{ px: 3, pb: 2 }}>
      <Button onClick={onClose} disabled={busy}>{onSubmit ? "Cancelar" : "Fechar"}</Button>
      {onSubmit && (
        <Button variant="contained" onClick={onSubmit} disabled={busy}>
          {busy ? "Salvando…" : submitLabel}
        </Button>
      )}
    </DialogActions>
  </Dialog>
);

/** Quantidade por cor que já está no expositor (para remover, transferir). */
const ExistingRows = ({
  display,
  values,
  onChange,
  label,
}: {
  display: DisplayDoc;
  values: Record<string, number | "">;
  onChange: (variantId: string, value: number | "") => void;
  label: string;
}) => {
  if (!display.stock.length) {
    return <Typography variant="body2" sx={{ color: "text.secondary" }}>O expositor está vazio.</Typography>;
  }

  return (
    <Stack spacing={1}>
      {display.stock.map((line) => (
        <Stack key={line.variantId} direction="row" spacing={1.5} sx={{ alignItems: "center" }}>
          <Box sx={{ flex: 1, minWidth: 0 }}>
            <Typography variant="body2">{line.productName} <Box component="span" sx={{ color: "text.secondary" }}>{line.variantName}</Box></Typography>
            <Typography variant="caption" sx={{ color: "text.secondary" }}>{line.quantity} no expositor</Typography>
          </Box>
          <NumberField
            label={label}
            step={1}
            max={line.quantity}
            value={values[line.variantId] ?? ""}
            onChange={(value) => onChange(line.variantId, value)}
            sx={{ width: 110 }}
            fullWidth={false}
          />
        </Stack>
      ))}
    </Stack>
  );
};

interface AddLine {
  key: number;
  productId: string;
  variantId: string;
  quantity: number | "";
}

let nextKey = 1;
const blankLine = (): AddLine => ({ key: nextKey++, productId: "", variantId: "", quantity: 1 });

/** Linhas de produto + cor + quantidade, com o que há na Matriz. */
const AddRows = ({
  lines,
  setLines,
  products,
  matrix,
}: {
  lines: AddLine[];
  setLines: (update: (current: AddLine[]) => AddLine[]) => void;
  products: ProductDoc[];
  matrix: Map<string, number>;
}) => {
  const update = (key: number, patch: Partial<AddLine>) =>
    setLines((current) => current.map((line) => (line.key === key ? { ...line, ...patch } : line)));

  return (
    <Stack spacing={1.5}>
      {lines.map((line) => {
        const product = products.find((item) => item.id === line.productId);
        const variants = product ? activeVariants(product) : [];

        return (
          <Stack key={line.key} direction={{ xs: "column", sm: "row" }} spacing={1} sx={{ alignItems: { sm: "flex-start" } }}>
            <TextField
              select
              label="Produto"
              value={line.productId}
              sx={{ flex: 2, minWidth: 0 }}
              onChange={(event) => {
                const chosen = products.find((item) => item.id === event.target.value);
                const options = chosen ? activeVariants(chosen) : [];
                update(line.key, { productId: event.target.value, variantId: options.length === 1 ? (options[0].id ?? "") : "" });
              }}
            >
              {products.map((item) => (
                <MenuItem key={item.id} value={item.id}>{item.name}</MenuItem>
              ))}
            </TextField>
            <TextField
              select
              label="Cor"
              value={line.variantId}
              disabled={!product}
              sx={{ flex: 1.4, minWidth: 0 }}
              onChange={(event) => update(line.key, { variantId: event.target.value })}
            >
              {variants.map((variant) => (
                <MenuItem key={variant.id} value={variant.id}>
                  {variant.name} · {matrix.get(variant.id ?? "") ?? 0} no estoque
                </MenuItem>
              ))}
            </TextField>
            <NumberField
              label="Qtd."
              step={1}
              min={1}
              value={line.quantity}
              sx={{ width: { sm: 100 } }}
              onChange={(value) => update(line.key, { quantity: value })}
            />
            <Tooltip title="Tirar linha">
              <IconButton onClick={() => setLines((current) => current.filter((item) => item.key !== line.key))} sx={{ mt: { sm: 0.5 } }}>
                <DeleteOutlineIcon />
              </IconButton>
            </Tooltip>
          </Stack>
        );
      })}
      <Box>
        <Button size="small" startIcon={<AddIcon />} onClick={() => setLines((current) => [...current, blankLine()])}>
          Adicionar cor
        </Button>
      </Box>
    </Stack>
  );
};

const toMoveLines = (display: DisplayDoc, values: Record<string, number | "">): MoveLine[] =>
  display.stock
    .map((line) => ({ productId: line.productId, variantId: line.variantId, quantity: Number(values[line.variantId]) || 0 }))
    .filter((line) => line.quantity > 0);

/**
 * Abastecer, remover ou trocar numa operação só: o que sai volta para a
 * Matriz, o que entra sai da Matriz. Sem estoque na Matriz, pede confirmação
 * e registra um ajuste de entrada antes.
 */
export const DisplayStockDialog = ({
  display,
  products,
  matrix,
  onClose,
  onSaved,
}: {
  display: DisplayDoc;
  products: ProductDoc[];
  /** Peças de cada cor na Matriz. */
  matrix: Map<string, number>;
  onClose: () => void;
  onSaved: () => void;
}) => {
  const { confirm, notify } = useFeedback();
  const [lines, setLines] = useState<AddLine[]>(() => (display.stock.length ? [] : [blankLine()]));
  const [removing, setRemoving] = useState<Record<string, number | "">>({});
  const [dateValue, setDateValue] = useState(today());
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  const save = async () => {
    setError("");
    if (lines.some((line) => !line.variantId || !(Number(line.quantity) > 0))) {
      setError("Escolha o produto, a cor e a quantidade de cada linha (ou tire a linha).");

      return;
    }
    const remove = toMoveLines(display, removing);
    const overflow = remove.find((line) => line.quantity > (display.stock.find((row) => row.variantId === line.variantId)?.quantity ?? 0));
    if (overflow) {
      setError("Não dá para tirar mais peças do que o expositor tem.");

      return;
    }
    const input = {
      date: dateValue,
      add: lines.map((line) => ({ productId: line.productId, variantId: line.variantId, quantity: Number(line.quantity) })),
      remove,
    };
    if (!input.add.length && !input.remove.length) {
      setError("Informe as peças para colocar ou tirar.");

      return;
    }

    setBusy(true);
    try {
      try {
        await api.post(`/displays/${display.id}/stock`, input);
      } catch (caught) {
        if (!(caught instanceof ApiError) || caught.status !== 409) {
          throw caught;
        }
        const confirmed = await confirm({
          title: "Colocar sem peças no estoque?",
          message: `${caught.message} Para seguir, o sistema registra antes um ajuste de entrada no estoque da Matriz com o motivo "Abastecimento de expositor sem estoque registrado".`,
          confirmLabel: "Registrar ajuste e colocar",
        });
        if (!confirmed) {
          return;
        }
        await api.post(`/displays/${display.id}/stock`, { ...input, confirmMissingStock: true });
      }
      notify(`${display.name} atualizado.`);
      onSaved();
    } catch (caught) {
      setError(errorMessage(caught));
    } finally {
      setBusy(false);
    }
  };

  return (
    <ActionDialog title={`Abastecer ou trocar: ${display.name}`} error={error} busy={busy} submitLabel="Salvar" onSubmit={save} onClose={onClose} maxWidth="md">
      <TextField label="Data" type="date" value={dateValue} onChange={(event) => setDateValue(event.target.value)} slotProps={{ inputLabel: { shrink: true } }} sx={{ maxWidth: 200 }} />
      <Typography variant="subtitle2">Colocar no expositor (sai do estoque da Matriz)</Typography>
      <AddRows lines={lines} setLines={setLines} products={products} matrix={matrix} />
      <Divider />
      <Typography variant="subtitle2">Tirar do expositor (volta para o estoque da Matriz)</Typography>
      <ExistingRows display={display} values={removing} label="Tirar" onChange={(variantId, value) => setRemoving((current) => ({ ...current, [variantId]: value }))} />
      <Typography variant="caption" sx={{ color: "text.secondary" }}>
        Para trocar uma cor por outra, tire uma e coloque a outra na mesma operação. Peça vendida não se tira aqui: ela sai na contagem.
      </Typography>
    </ActionDialog>
  );
};

/** Passa peças deste expositor para outro. */
export const TransferDialog = ({
  display,
  displays,
  onClose,
  onSaved,
}: {
  display: DisplayDoc;
  displays: DisplayDoc[];
  onClose: () => void;
  onSaved: () => void;
}) => {
  const { notify } = useFeedback();
  const targets = displays.filter((item) => item.id !== display.id && !item.archived);
  const [toDisplayId, setToDisplayId] = useState(targets[0]?.id ?? "");
  const [values, setValues] = useState<Record<string, number | "">>({});
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  const save = async () => {
    setError("");
    const items = toMoveLines(display, values);
    if (!toDisplayId || !items.length) {
      setError("Escolha o expositor de destino e quantas peças vão.");

      return;
    }
    setBusy(true);
    try {
      await api.post(`/displays/${display.id}/transfer`, { toDisplayId, items, date: today() });
      notify(`${items.reduce((sum, item) => sum + item.quantity, 0)} peça(s) transferida(s).`);
      onSaved();
    } catch (caught) {
      setError(errorMessage(caught));
    } finally {
      setBusy(false);
    }
  };

  return (
    <ActionDialog title={`Transferir peças de ${display.name}`} error={error} busy={busy} submitLabel="Transferir" onSubmit={save} onClose={onClose}>
      {!targets.length && <Alert severity="info">Cadastre outro expositor para transferir.</Alert>}
      <TextField select label="Para o expositor" value={toDisplayId} onChange={(event) => setToDisplayId(event.target.value)}>
        {targets.map((item) => (
          <MenuItem key={item.id} value={item.id}>{item.name} · {item.partnerName}</MenuItem>
        ))}
      </TextField>
      <ExistingRows display={display} values={values} label="Vão" onChange={(variantId, value) => setValues((current) => ({ ...current, [variantId]: value }))} />
    </ActionDialog>
  );
};

/**
 * Contagem: quanto sobrou de cada cor. O que faltou vira venda saindo do
 * expositor; direta (com forma de pagamento) na Matriz, consignada (repasse)
 * num parceiro.
 */
export const CountDialog = ({
  display,
  cardFeePct,
  onClose,
  onSaved,
}: {
  display: DisplayDoc;
  cardFeePct: number;
  onClose: () => void;
  onSaved: () => void;
}) => {
  const { notify } = useFeedback();
  const [dateValue, setDateValue] = useState(today());
  // Começa com tudo sobrando: só se altera a cor de onde saiu peça.
  const allLeft = () => Object.fromEntries(display.stock.map((line) => [line.variantId, line.quantity] as [string, number | ""]));
  const [remaining, setRemaining] = useState<Record<string, number | "">>(allLeft);
  const [prices, setPrices] = useState<Record<string, number | "">>(() =>
    Object.fromEntries(display.stock.map((line) => [line.variantId, countPriceOf(display, line)])),
  );
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>("pix");
  const [chargeCardFee, setChargeCardFee] = useState(true);
  const [notes, setNotes] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  const rows = display.stock.map((line) => {
    // Campo apagado conta como não vendido.
    const typed = remaining[line.variantId];
    const left = typed === "" || typed === undefined ? line.quantity : Number(typed);
    const sold = line.quantity - left;

    return { line, left, sold, price: Number(prices[line.variantId]) || 0 };
  });
  const soldPieces = rows.reduce((sum, row) => sum + Math.max(row.sold, 0), 0);
  const customerTotal = round2(rows.reduce((sum, row) => sum + Math.max(row.sold, 0) * row.price, 0));
  // O que fica conosco: tudo na Matriz; no parceiro, o repasse de cada peça.
  const total = round2(rows.reduce((sum, row) => sum + Math.max(row.sold, 0) * keptPrice(display, row.price), 0));
  const fee = display.partnerOwn && paymentMethod === "card" && chargeCardFee ? round2((total * cardFeePct) / 100) : 0;
  const cost = round2(rows.reduce((sum, row) => sum + Math.max(row.sold, 0) * row.line.unitCost, 0));

  const save = async () => {
    setError("");
    const invalid = rows.find((row) => row.sold < 0 || !Number.isInteger(row.left));
    if (invalid) {
      setError(`Informe quantas peças de ${invalid.line.productName} ${invalid.line.variantName} sobraram (de 0 a ${invalid.line.quantity}).`);

      return;
    }
    setBusy(true);
    try {
      const result = await api.post<{ sold: number }>(`/displays/${display.id}/counts`, {
        date: dateValue,
        lines: rows.map((row) => ({ variantId: row.line.variantId, remaining: Number(row.left), unitPrice: row.price })),
        paymentMethod: display.partnerOwn ? paymentMethod : null,
        fees: fee ? [{ name: `Maquininha (${cardFeePct}%)`, amount: fee }] : [],
        notes,
      });
      notify(result.sold ? `Contagem salva: ${result.sold} peça(s) vendida(s), ${money(total)}.` : "Contagem salva: nada vendido.");
      onSaved();
    } catch (caught) {
      setError(errorMessage(caught));
    } finally {
      setBusy(false);
    }
  };

  return (
    <ActionDialog title={`Contar ${display.name}`} error={error} busy={busy} submitLabel="Salvar contagem" onSubmit={save} onClose={onClose} maxWidth="md">
      <Alert severity="info" icon={false}>
        {display.partnerOwn
          ? "Expositor da própria loja (Matriz): o que faltou vira venda direta, pelo preço de venda."
          : `Expositor com ${display.partnerName}: o que faltou vira venda consignada. Informe por quanto ele vendeu (começa no preço sugerido ao parceiro); você recebe ${100 - display.partnerSharePct}% disso. O pagamento do parceiro entra na próxima entrega.`}
      </Alert>
      <FieldGrid minWidth={180}>
        <TextField label="Data" type="date" value={dateValue} onChange={(event) => setDateValue(event.target.value)} slotProps={{ inputLabel: { shrink: true } }} />
        {display.partnerOwn && (
          <TextField select label="Pagamento" value={paymentMethod} onChange={(event) => setPaymentMethod(event.target.value as PaymentMethod)}>
            {(Object.keys(PAYMENT_LABELS) as PaymentMethod[]).map((method) => (
              <MenuItem key={method} value={method}>{PAYMENT_LABELS[method]}</MenuItem>
            ))}
          </TextField>
        )}
      </FieldGrid>

      <Stack direction="row" sx={{ justifyContent: "space-between", alignItems: "center" }}>
        <Typography variant="subtitle2">Quanto sobrou de cada cor? Altere só onde saiu peça.</Typography>
        <Button size="small" onClick={() => setRemaining(allLeft())}>
          Desfazer alterações
        </Button>
      </Stack>
      {rows.map((row) => (
        <Stack key={row.line.variantId} direction={{ xs: "column", sm: "row" }} spacing={1.5} sx={{ alignItems: { sm: "center" }, pb: 1, borderBottom: 1, borderColor: "divider" }}>
          <Box sx={{ flex: 1, minWidth: 0 }}>
            <Typography variant="body2">{row.line.productName} <Box component="span" sx={{ color: "text.secondary" }}>{row.line.variantName}</Box></Typography>
            <Typography variant="caption" sx={{ color: row.sold < 0 ? "error.main" : "text.secondary" }}>
              Tinha {row.line.quantity}
              {row.sold < 0 ? " · sobrou mais do que tinha" : row.sold > 0 ? ` · vendeu ${row.sold}` : " · nada vendido"}
            </Typography>
          </Box>
          <Stack direction="row" spacing={1}>
            <NumberField label="Sobrou" step={1} max={row.line.quantity} value={remaining[row.line.variantId] ?? ""} onChange={(value) => setRemaining((current) => ({ ...current, [row.line.variantId]: value }))} sx={{ width: 110 }} fullWidth={false} />
            <NumberField label={display.partnerOwn ? "Preço" : "Ele vendeu a"} helperText={display.partnerOwn ? undefined : `repasse ${money(keptPrice(display, row.price))}`} suffix="R$" value={prices[row.line.variantId] ?? ""} onChange={(value) => setPrices((current) => ({ ...current, [row.line.variantId]: value }))} sx={{ width: 130 }} fullWidth={false} />
          </Stack>
        </Stack>
      ))}

      {display.partnerOwn && paymentMethod === "card" && (
        <FormControlLabel
          control={<Checkbox checked={chargeCardFee} onChange={(event) => setChargeCardFee(event.target.checked)} />}
          label={`Descontar a maquininha (${cardFeePct}% = ${money(fee)})`}
        />
      )}
      <TextField label="Observações" value={notes} onChange={(event) => setNotes(event.target.value)} />
      <Stack direction="row" spacing={3} sx={{ flexWrap: "wrap", rowGap: 1 }}>
        <Summary label="Vendidas" value={String(soldPieces)} />
        {!display.partnerOwn && <Summary label="Vendido no parceiro" value={money(customerTotal)} />}
        <Summary label={display.partnerOwn ? "Total" : `A receber (${100 - display.partnerSharePct}%)`} value={money(total)} strong />
        {fee > 0 && <Summary label="Maquininha" value={money(fee)} />}
        <Summary label="Lucro estimado" value={money(total - fee - cost)} strong />
      </Stack>
    </ActionDialog>
  );
};

const Summary = ({ label, value, strong }: { label: string; value: string; strong?: boolean }) => (
  <Box>
    <Typography variant="caption" sx={{ color: "text.secondary" }}>{label}</Typography>
    <Typography variant={strong ? "subtitle1" : "body2"} sx={{ fontWeight: strong ? 600 : 400 }}>{value}</Typography>
  </Box>
);

/** Leva o expositor, com as peças, para outro parceiro. Com peças, pede contagem recente. */
export const AssignDialog = ({
  display,
  partners,
  onClose,
  onSaved,
  onCountFirst,
}: {
  display: DisplayDoc;
  partners: PartnerDoc[];
  onClose: () => void;
  onSaved: () => void;
  /** Abre a contagem e volta para cá depois. */
  onCountFirst: () => void;
}) => {
  const { notify } = useFeedback();
  const options = partners.filter((partner) => partner.id !== display.partnerId && !partner.archived);
  const [partnerId, setPartnerId] = useState(options[0]?.id ?? "");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const mustCount = needsCountBeforeMove(display);

  const save = async () => {
    setError("");
    setBusy(true);
    try {
      await api.post(`/displays/${display.id}/assign`, { partnerId });
      notify(`${display.name} agora está com ${partners.find((partner) => partner.id === partnerId)?.name}.`);
      onSaved();
    } catch (caught) {
      if (caught instanceof ApiError && caught.data.needsCount) {
        onCountFirst();

        return;
      }
      setError(errorMessage(caught));
    } finally {
      setBusy(false);
    }
  };

  return (
    <ActionDialog
      title={`Mudar ${display.name} de parceiro`}
      error={error}
      busy={busy}
      submitLabel="Mudar de parceiro"
      onSubmit={mustCount ? undefined : save}
      onClose={onClose}
    >
      <Typography variant="body2">Hoje está com <b>{display.partnerName}</b>. As {display.pieces} peça(s) vão junto.</Typography>
      {mustCount ? (
        <Alert
          severity="warning"
          action={<Button color="inherit" size="small" onClick={onCountFirst}>Contar agora</Button>}
        >
          Conte o expositor antes: o que foi vendido até agora fica com {display.partnerName}.
        </Alert>
      ) : (
        <TextField select label="Novo parceiro" value={partnerId} onChange={(event) => setPartnerId(event.target.value)}>
          {options.map((partner) => (
            <MenuItem key={partner.id} value={partner.id}>{partner.name}</MenuItem>
          ))}
        </TextField>
      )}
    </ActionDialog>
  );
};

/** Contagens, parceiros por onde passou e movimentos do expositor. */
export const HistoryDialog = ({ display, onClose }: { display: DisplayDoc; onClose: () => void }) => {
  const [data, setData] = useState<{ counts: DisplayCountDoc[]; movements: StockMovementDoc[] } | null>(null);
  const [error, setError] = useState("");
  const { items: locations } = useResource<LocationDoc>("/locations");

  useEffect(() => {
    api
      .get<{ counts: DisplayCountDoc[]; movements: StockMovementDoc[] }>(`/displays/${display.id}/history`)
      .then(setData)
      .catch((caught) => setError(errorMessage(caught)));
  }, [display.id]);
  const nameOf = (id?: string | null) => (id ? locationLabel(locations.find((location) => location.id === id)) || "?" : "");

  return (
    <ActionDialog title={`Histórico: ${display.name}`} error={error} busy={false} onClose={onClose} maxWidth="md">
      <Typography variant="subtitle2">Parceiros</Typography>
      <Stack direction="row" spacing={1} sx={{ flexWrap: "wrap", rowGap: 1 }}>
        {display.assignments.map((assignment, position) => (
          <Chip
            key={position}
            variant={assignment.endedAt ? "outlined" : "filled"}
            label={`${assignment.partnerName}: ${date(assignment.startedAt)}${assignment.endedAt ? ` a ${date(assignment.endedAt)}` : " até hoje"}`}
          />
        ))}
      </Stack>
      {!data && !error && <Loading />}
      {data && (
        <>
          <Typography variant="subtitle2">Contagens</Typography>
          {!data.counts.length && <EmptyState>Nenhuma contagem ainda.</EmptyState>}
          {data.counts.length > 0 && (
            <TableContainer>
              <Table size="small">
                <TableHead>
                  <TableRow>
                    <TableCell>Data</TableCell>
                    <TableCell>Parceiro</TableCell>
                    <TableCell>Vendidas</TableCell>
                    <TableCell align="right">Valor</TableCell>
                  </TableRow>
                </TableHead>
                <TableBody>
                  {data.counts.map((count) => (
                    <TableRow key={count.id}>
                      <TableCell>{date(count.date)}</TableCell>
                      <TableCell>{count.partnerName}</TableCell>
                      <TableCell>
                        {count.lines.filter((line) => line.sold > 0).map((line) => `${line.sold}× ${line.productName} ${line.variantName}`).join(", ") || "Nada"}
                      </TableCell>
                      <TableCell align="right">{money(count.lines.reduce((sum, line) => sum + line.sold * line.unitPrice, 0))}</TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </TableContainer>
          )}
          <Typography variant="subtitle2">Movimentos</Typography>
          {!data.movements.length && <EmptyState>Nenhum movimento ainda.</EmptyState>}
          {data.movements.length > 0 && (
            <TableContainer>
              <Table size="small">
                <TableHead>
                  <TableRow>
                    <TableCell>Data</TableCell>
                    <TableCell>Tipo</TableCell>
                    <TableCell>Item</TableCell>
                    <TableCell align="right">Qtd.</TableCell>
                    <TableCell>De → para</TableCell>
                  </TableRow>
                </TableHead>
                <TableBody>
                  {data.movements.map((movement) => (
                    <TableRow key={movement.id}>
                      <TableCell>{date(movement.date)}</TableCell>
                      <TableCell>{movement.reversalOf ? "Estorno" : MOVEMENT_LABELS[movement.type]}</TableCell>
                      <TableCell>{movement.productName} {movement.variantName}</TableCell>
                      <TableCell align="right">{signedQuantity(movement)}</TableCell>
                      <TableCell>{[nameOf(movement.fromLocationId) || "—", nameOf(movement.toLocationId) || "—"].join(" → ")}</TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </TableContainer>
          )}
        </>
      )}
    </ActionDialog>
  );
};
