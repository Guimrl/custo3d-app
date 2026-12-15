import AddIcon from "@mui/icons-material/Add";
import DeleteOutlineIcon from "@mui/icons-material/DeleteOutlined";
import {
  Alert,
  Autocomplete,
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
import { useMemo, useState } from "react";
import { api, ApiError, errorMessage } from "../api";
import { round2 } from "../lib/calc";
import { money, today } from "../lib/format";
import { activeVariants, comboAvailable, comboSummary, isCombo } from "../lib/products";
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
  /** Só no combo: cor escolhida de cada item sem cor fixa, pela posição do item. */
  choices: Record<string, string>;
}

interface SaleDialogProps {
  /** Produtos e combos que podem ser vendidos (sem os arquivados). */
  products: ProductDoc[];
  /** Todo o catálogo, para achar os itens de cada combo (padrão: `products`). */
  allProducts?: ProductDoc[];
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
    variantId: !isCombo(product) && variants.length === 1 ? (variants[0].id ?? "") : "",
    quantity: 1,
    unitPrice: product ? Number(product.suggestedPrice) || "" : "",
    choices: {},
  };
};

/**
 * Venda direta da Vitrine: um ou mais itens, desconto na venda e taxa da
 * maquininha. Mostra a prévia dos valores; o custo real é o custo médio de
 * cada cor, calculado pela API na gravação.
 */
export const SaleDialog = ({ products, allProducts = products, available, cardFeePct, initialProductId, onClose, onSaved }: SaleDialogProps) => {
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
  /** Peças na Matriz de um produto (todas as cores) ou quantos combos dá para montar. */
  const stockOf = (product: ProductDoc) =>
    isCombo(product)
      ? comboAvailable(product, allProducts, available)
      : activeVariants(product).reduce((sum, variant) => sum + (available.get(variant.id ?? "") ?? 0), 0);
  // Lista da busca: sem arquivados, em ordem alfabética (ignora maiúsculas e acentos).
  const options = useMemo(
    () => products.filter((product) => !product.archived).sort((a, b) => a.name.localeCompare(b.name, "pt", { sensitivity: "base" })),
    [products],
  );
  const catalog = (id: string) => allProducts.find((item) => item.id === id);
  /** Peças de cada cor que a linha tira do estoque (no combo, as de cada item). */
  const needsOf = (line: Line): [string, number][] => {
    const product = productOf(line);
    const quantity = Number(line.quantity) || 0;
    if (!isCombo(product)) {
      return line.variantId ? [[line.variantId, quantity]] : [];
    }

    return (product?.components ?? []).flatMap((component, index): [string, number][] => {
      const variantId = component.variantId || line.choices[String(index)];

      return variantId ? [[variantId, component.quantity * quantity]] : [];
    });
  };
  /** Combo com algum item ainda sem cor escolhida. */
  const missingChoice = (line: Line) =>
    isCombo(productOf(line)) && (productOf(line)?.components ?? []).some((component, index) => !component.variantId && !line.choices[String(index)]);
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
  lines.forEach((line) => needsOf(line).forEach(([variantId, quantity]) => usedByVariant.set(variantId, (usedByVariant.get(variantId) ?? 0) + quantity)));

  const send = async (input: SaleInput) => api.post<SaleDoc>("/sales", input);

  const save = async () => {
    setError("");
    if (lines.some((line) => !line.productId || (!isCombo(productOf(line)) && !line.variantId) || missingChoice(line) || !(Number(line.quantity) > 0))) {
      setError("Escolha o produto, a cor e a quantidade de cada item (no combo, a cor de cada peça que pede escolha).");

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
        ...(isCombo(productOf(line)) ? { choices: line.choices } : {}),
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
            const combo = isCombo(product);
            const short = needsOf(line).some(([variantId]) => (usedByVariant.get(variantId) ?? 0) > (available.get(variantId) ?? 0));
            const inStock = available.get(line.variantId) ?? 0;

            return (
              <Box key={line.key} sx={{ pb: 1.5, borderBottom: 1, borderColor: "divider" }}>
                <Stack direction={{ xs: "column", sm: "row" }} spacing={1.5} sx={{ alignItems: { sm: "flex-start" } }}>
                  <Autocomplete
                    options={options}
                    value={product ?? null}
                    sx={{ flex: 2, minWidth: 0 }}
                    getOptionLabel={(item) => item.name}
                    isOptionEqualToValue={(item, chosen) => item.id === chosen.id}
                    noOptionsText="Nenhum produto com esse nome"
                    onChange={(_event, chosen) => {
                      const fresh = lineFor(products, chosen?.id ?? "");
                      updateLine(line.key, { productId: fresh.productId, variantId: fresh.variantId, unitPrice: fresh.unitPrice, choices: {} });
                    }}
                    renderOption={({ key, ...props }, item) => (
                      <Box component="li" key={key} {...props} sx={{ display: "flex", justifyContent: "space-between", gap: 1 }}>
                        <span>
                          {item.name}
                          <Box component="span" sx={{ color: "text.secondary" }}>
                            {isCombo(item) ? " · combo" : item.collectionName ? ` · ${item.collectionName}` : ""}
                          </Box>
                        </span>
                        <Typography variant="caption" sx={{ color: stockOf(item) ? "text.secondary" : "warning.main", whiteSpace: "nowrap" }}>
                          {isCombo(item) ? `dá para montar ${stockOf(item)}` : `${stockOf(item)} na Matriz`}
                        </Typography>
                      </Box>
                    )}
                    renderInput={(params) => <TextField {...params} label="Produto" placeholder="Digite para buscar" />}
                  />
                  {!combo && (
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
                  )}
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
                {combo && product && (
                  <Stack direction={{ xs: "column", sm: "row" }} spacing={1.5} sx={{ mt: 1.5 }}>
                    {(product.components ?? []).map((component, index) => {
                      const part = catalog(component.productId);
                      if (component.variantId || !part) {
                        return null;
                      }

                      return (
                        <TextField
                          key={index}
                          select
                          size="small"
                          label={`Cor de ${part.name}`}
                          value={line.choices[String(index)] ?? ""}
                          sx={{ flex: 1, minWidth: 0 }}
                          onChange={(event) => updateLine(line.key, { choices: { ...line.choices, [String(index)]: event.target.value } })}
                        >
                          {activeVariants(part).map((variant) => (
                            <MenuItem key={variant.id} value={variant.id}>
                              {variant.name} · {available.get(variant.id ?? "") ?? 0} em estoque
                            </MenuItem>
                          ))}
                        </TextField>
                      );
                    })}
                  </Stack>
                )}
                {combo && product && (
                  <Typography variant="caption" sx={{ display: "block", color: "text.secondary" }}>
                    Combo: {comboSummary(product, allProducts)}
                  </Typography>
                )}
                <Typography variant="caption" sx={{ color: short ? "warning.main" : "text.secondary" }}>
                  {money(gross[position])}
                  {discounts[position] ? ` − ${money(discounts[position])} de desconto` : ""}
                  {short && !combo ? ` · Só há ${inStock} na Matriz: ao salvar, o sistema pede confirmação.` : ""}
                  {short && combo ? " · Falta peça de algum item na Matriz: ao salvar, o sistema pede confirmação." : ""}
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
