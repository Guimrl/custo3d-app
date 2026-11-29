import AddIcon from "@mui/icons-material/Add";
import DeleteOutlineIcon from "@mui/icons-material/DeleteOutlined";
import {
  Alert,
  Box,
  Button,
  Checkbox,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  Divider,
  FormControlLabel,
  IconButton,
  MenuItem,
  Stack,
  TextField,
  Tooltip,
  Typography,
} from "@mui/material";
import { useState } from "react";
import { api, ApiError, errorMessage } from "../api";
import { round2 } from "../lib/calc";
import { money, today } from "../lib/format";
import { activeVariants } from "../lib/products";
import { PAYMENT_LABELS, prorate } from "../lib/sales";
import type { PaymentMethod, ProductDoc, SaleDoc, SaleInput } from "../lib/types";
import { FieldGrid, NumberField } from "./common";
import { useFeedback } from "./FeedbackProvider";

interface Line {
  key: number;
  productId: string;
  variantId: string;
  quantity: number | "";
  unitPrice: number | "";
}

interface SaleDialogProps {
  /** Produtos que podem ser vendidos (sem os arquivados). */
  products: ProductDoc[];
  /** Peças de cada cor na Matriz. */
  available: Map<string, number>;
  /** % da maquininha, das Configurações. */
  cardFeePct: number;
  /** Abre já com este produto no primeiro item (atalho "Vender" da Vitrine). */
  initialProductId?: string;
  onClose: () => void;
  onSaved: (sale: SaleDoc) => void;
}

let nextKey = 1;

const lineFor = (products: ProductDoc[], productId = ""): Line => {
  const product = products.find((item) => item.id === productId);
  const variants = product ? activeVariants(product) : [];

  return {
    key: nextKey++,
    productId,
    variantId: variants.length === 1 ? (variants[0].id ?? "") : "",
    quantity: 1,
    unitPrice: product ? Number(product.suggestedPrice) || "" : "",
  };
};

/**
 * Venda direta da Vitrine: um ou mais itens, desconto na venda e taxa da
 * maquininha. Mostra a prévia dos valores; o custo real é o custo médio de
 * cada cor, calculado pela API na gravação.
 */
export const SaleDialog = ({ products, available, cardFeePct, initialProductId, onClose, onSaved }: SaleDialogProps) => {
  const { confirm, notify } = useFeedback();
  const [date, setDate] = useState(today());
  const [customer, setCustomer] = useState("");
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>("pix");
  const [chargeCardFee, setChargeCardFee] = useState(true);
  const [lines, setLines] = useState<Line[]>(() => [lineFor(products, initialProductId)]);
  const [discount, setDiscount] = useState<number | "">("");
  const [notes, setNotes] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  const productOf = (line: Line) => products.find((item) => item.id === line.productId);
  const updateLine = (key: number, patch: Partial<Line>) =>
    setLines((current) => current.map((line) => (line.key === key ? { ...line, ...patch } : line)));

  // Prévia com as mesmas contas da API (o custo usa o custo do cadastro).
  const gross = lines.map((line) => round2((Number(line.quantity) || 0) * (Number(line.unitPrice) || 0)));
  const subtotal = round2(gross.reduce((sum, value) => sum + value, 0));
  const discountValue = Math.min(Number(discount) || 0, subtotal);
  const total = round2(subtotal - discountValue);
  const fee = paymentMethod === "card" && chargeCardFee ? round2((total * cardFeePct) / 100) : 0;
  const estimatedCost = round2(
    lines.reduce((sum, line) => sum + (Number(line.quantity) || 0) * (Number(productOf(line)?.unitCost) || 0), 0),
  );
  const discounts = prorate(gross, discountValue);
  const usedByVariant = new Map<string, number>();
  lines.forEach((line) => usedByVariant.set(line.variantId, (usedByVariant.get(line.variantId) ?? 0) + (Number(line.quantity) || 0)));

  const send = async (input: SaleInput) => api.post<SaleDoc>("/sales", input);

  const save = async () => {
    setError("");
    if (lines.some((line) => !line.productId || !line.variantId || !(Number(line.quantity) > 0))) {
      setError("Escolha o produto, a cor e a quantidade de cada item.");

      return;
    }

    const input: SaleInput = {
      date,
      customer,
      paymentMethod,
      discount: discountValue,
      fees: fee ? [{ name: `Maquininha (${cardFeePct}%)`, amount: fee }] : [],
      notes,
      items: lines.map((line) => ({
        productId: line.productId,
        variantId: line.variantId,
        quantity: Number(line.quantity),
        unitPrice: Number(line.unitPrice) || 0,
      })),
    };

    setBusy(true);
    try {
      let sale: SaleDoc;
      try {
        sale = await send(input);
      } catch (caught) {
        if (!(caught instanceof ApiError) || caught.status !== 409) {
          throw caught;
        }
        const confirmed = await confirm({
          title: "Vender sem estoque?",
          message: `${caught.message} Para vender mesmo assim, o sistema registra antes um ajuste de entrada com o motivo "Venda sem estoque registrado", e depois a venda.`,
          confirmLabel: "Registrar ajuste e vender",
        });
        if (!confirmed) {
          return;
        }
        sale = await send({ ...input, confirmMissingStock: true });
      }

      notify(`Venda de ${money(sale.total)} registrada · lucro ${money(sale.profit)}.`);
      onSaved(sale);
    } catch (caught) {
      setError(errorMessage(caught));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Dialog open onClose={busy ? undefined : onClose} maxWidth="md" fullWidth>
      <DialogTitle>Nova venda</DialogTitle>
      <DialogContent>
        <Stack spacing={2} sx={{ pt: 1 }}>
          {error && <Alert severity="error">{error}</Alert>}

          <FieldGrid minWidth={180}>
            <TextField label="Data" type="date" value={date} onChange={(event) => setDate(event.target.value)} slotProps={{ inputLabel: { shrink: true } }} />
            <TextField label="Cliente (opcional)" value={customer} onChange={(event) => setCustomer(event.target.value)} />
            <TextField select label="Pagamento" value={paymentMethod} onChange={(event) => setPaymentMethod(event.target.value as PaymentMethod)}>
              {(Object.keys(PAYMENT_LABELS) as PaymentMethod[]).map((method) => (
                <MenuItem key={method} value={method}>{PAYMENT_LABELS[method]}</MenuItem>
              ))}
            </TextField>
          </FieldGrid>

          <Typography variant="subtitle2">Itens</Typography>
          {lines.map((line, position) => {
            const product = productOf(line);
            const variants = product ? activeVariants(product) : [];
            const inStock = available.get(line.variantId) ?? 0;
            const short = line.variantId && (usedByVariant.get(line.variantId) ?? 0) > inStock;

            return (
              <Box key={line.key} sx={{ pb: 1.5, borderBottom: 1, borderColor: "divider" }}>
                <Stack direction={{ xs: "column", sm: "row" }} spacing={1.5} sx={{ alignItems: { sm: "flex-start" } }}>
                  <TextField
                    select
                    label="Produto"
                    value={line.productId}
                    sx={{ flex: 2, minWidth: 0 }}
                    onChange={(event) => {
                      const fresh = lineFor(products, event.target.value);
                      updateLine(line.key, { productId: fresh.productId, variantId: fresh.variantId, unitPrice: fresh.unitPrice });
                    }}
                  >
                    {products.map((item) => (
                      <MenuItem key={item.id} value={item.id}>
                        {item.name}
                        {item.collectionName ? ` · ${item.collectionName}` : ""}
                      </MenuItem>
                    ))}
                  </TextField>
                  <TextField
                    select
                    label="Cor"
                    value={line.variantId}
                    disabled={!product}
                    sx={{ flex: 1.3, minWidth: 0 }}
                    onChange={(event) => updateLine(line.key, { variantId: event.target.value })}
                  >
                    {variants.map((variant) => (
                      <MenuItem key={variant.id} value={variant.id}>
                        {variant.name} · {available.get(variant.id ?? "") ?? 0} em estoque
                      </MenuItem>
                    ))}
                  </TextField>
                  <NumberField
                    label="Qtd."
                    step={1}
                    min={1}
                    value={line.quantity}
                    sx={{ flex: 0.7, minWidth: 90 }}
                    onChange={(value) => updateLine(line.key, { quantity: value })}
                  />
                  <NumberField
                    label="Preço"
                    suffix="R$"
                    value={line.unitPrice}
                    sx={{ flex: 1, minWidth: 110 }}
                    onChange={(value) => updateLine(line.key, { unitPrice: value })}
                  />
                  <Tooltip title="Tirar item">
                    <span>
                      <IconButton
                        disabled={lines.length === 1}
                        onClick={() => setLines((current) => current.filter((item) => item.key !== line.key))}
                        sx={{ mt: { sm: 1 } }}
                      >
                        <DeleteOutlineIcon />
                      </IconButton>
                    </span>
                  </Tooltip>
                </Stack>
                <Typography variant="caption" sx={{ color: short ? "warning.main" : "text.secondary" }}>
                  {money(gross[position])}
                  {discounts[position] ? ` − ${money(discounts[position])} de desconto` : ""}
                  {short ? ` · Só há ${inStock} na Matriz: ao salvar, o sistema pede confirmação.` : ""}
                </Typography>
              </Box>
            );
          })}
          <Box>
            <Button startIcon={<AddIcon />} onClick={() => setLines((current) => [...current, lineFor(products)])}>
              Adicionar item
            </Button>
          </Box>

          <FieldGrid minWidth={200}>
            <NumberField
              label="Desconto na venda"
              suffix="R$"
              value={discount}
              onChange={setDiscount}
              helperText="Rateado entre os itens pelo valor de cada um"
            />
            {paymentMethod === "card" && (
              <FormControlLabel
                control={<Checkbox checked={chargeCardFee} onChange={(event) => setChargeCardFee(event.target.checked)} />}
                label={`Descontar a maquininha (${cardFeePct}% = ${money(fee)})`}
              />
            )}
          </FieldGrid>
          <TextField label="Observações" value={notes} onChange={(event) => setNotes(event.target.value)} multiline minRows={1} />

          <Divider />
          <Stack direction="row" spacing={3} sx={{ flexWrap: "wrap", rowGap: 1 }}>
            <Summary label="Itens" value={money(subtotal)} />
            <Summary label="Desconto" value={money(discountValue)} />
            <Summary label="Total" value={money(total)} strong />
            {fee > 0 && <Summary label="Maquininha" value={money(fee)} />}
            <Summary label="Custo estimado" value={money(estimatedCost)} />
            <Summary label="Lucro estimado" value={money(total - fee - estimatedCost)} strong />
          </Stack>
          <Typography variant="caption" sx={{ color: "text.secondary" }}>
            Ao salvar, o custo de cada peça é o custo médio das impressões daquela cor, e fica congelado na venda.
          </Typography>
        </Stack>
      </DialogContent>
      <DialogActions>
        <Button onClick={onClose} disabled={busy}>Cancelar</Button>
        <Button variant="contained" onClick={save} disabled={busy}>Registrar venda</Button>
      </DialogActions>
    </Dialog>
  );
};

const Summary = ({ label, value, strong }: { label: string; value: string; strong?: boolean }) => (
  <Box>
    <Typography variant="caption" sx={{ color: "text.secondary" }}>{label}</Typography>
    <Typography variant={strong ? "subtitle1" : "body2"} sx={{ fontWeight: strong ? 600 : 400 }}>{value}</Typography>
  </Box>
);
