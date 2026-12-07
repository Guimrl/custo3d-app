import AddIcon from "@mui/icons-material/Add";
import CloseIcon from "@mui/icons-material/Close";
import { Alert, Box, Button, IconButton, MenuItem, Stack, TextField, Typography } from "@mui/material";
import { money, percent } from "../lib/format";
import { activeVariants, comboTotals, isCombo } from "../lib/products";
import type { ComboComponent, ProductDoc } from "../lib/types";
import { NumberField } from "./common";

/** Valor do select de cor quando a cor do item é escolhida na hora da venda. */
const CHOOSE_AT_SALE = "";

/**
 * Itens do combo: produto (só produtos comuns, ativos), cor fixa ou
 * "escolher na venda" e quantidade por combo.
 */
export const ComboEditor = ({
  value,
  onChange,
  products,
}: {
  value: ComboComponent[];
  onChange: (components: ComboComponent[]) => void;
  products: ProductDoc[];
}) => {
  const options = products.filter((product) => !isCombo(product) && !product.archived);
  const update = (position: number, patch: Partial<ComboComponent>) =>
    onChange(value.map((component, index) => (index === position ? { ...component, ...patch } : component)));

  return (
    <Stack spacing={1.5}>
      {!options.length && <Alert severity="info">Cadastre primeiro os produtos que vão dentro do combo.</Alert>}
      {value.map((component, index) => {
        const product = options.find((item) => item.id === component.productId);
        const variants = product ? activeVariants(product) : [];

        return (
          <Stack key={index} direction={{ xs: "column", sm: "row" }} spacing={1} sx={{ alignItems: { sm: "flex-start" } }}>
            <TextField
              select
              size="small"
              label="Item"
              value={component.productId}
              sx={{ flex: 2, minWidth: 0 }}
              onChange={(event) => {
                const chosen = options.find((item) => item.id === event.target.value);
                const colors = chosen ? activeVariants(chosen) : [];
                update(index, { productId: event.target.value, variantId: colors.length === 1 ? colors[0].id : CHOOSE_AT_SALE });
              }}
            >
              {options.map((item) => (
                <MenuItem key={item.id} value={item.id}>
                  {item.name} · {money(item.suggestedPrice)}
                </MenuItem>
              ))}
            </TextField>
            <TextField
              select
              size="small"
              label="Cor"
              value={component.variantId ?? CHOOSE_AT_SALE}
              disabled={!product}
              sx={{ flex: 1.4, minWidth: 0 }}
              slotProps={{ select: { displayEmpty: true }, inputLabel: { shrink: true } }}
              onChange={(event) => update(index, { variantId: event.target.value || null })}
            >
              <MenuItem value={CHOOSE_AT_SALE}>Escolher na venda</MenuItem>
              {variants.map((variant) => (
                <MenuItem key={variant.id} value={variant.id}>{variant.name}</MenuItem>
              ))}
            </TextField>
            <NumberField
              size="small"
              label="Qtd."
              step={1}
              min={1}
              value={component.quantity}
              sx={{ width: { sm: 90 } }}
              onChange={(quantity) => update(index, { quantity: Number(quantity) || 0 })}
            />
            <IconButton aria-label="Tirar item" onClick={() => onChange(value.filter((_, position) => position !== index))}>
              <CloseIcon fontSize="small" />
            </IconButton>
          </Stack>
        );
      })}
      <Box>
        <Button size="small" startIcon={<AddIcon />} onClick={() => onChange([...value, { productId: "", variantId: null, quantity: 1 }])}>
          Adicionar item
        </Button>
      </Box>
    </Stack>
  );
};

/** Custo, preço avulso, economia do cliente e lucro do combo, para o formulário. */
export const ComboSummary = ({ components, price, products }: { components: ComboComponent[]; price: number; products: ProductDoc[] }) => {
  const { cost, listPrice } = comboTotals({ components }, products);
  if (!components.some((component) => component.productId)) {
    return null;
  }
  const profit = price - cost;

  return (
    <Alert severity={price && profit < 0 ? "warning" : "info"} icon={false} sx={{ mt: 2 }}>
      <Typography variant="body2">
        Custo dos itens <b>{money(cost)}</b> · avulso sairia <b>{money(listPrice)}</b>
        {price > 0 && listPrice > price && <> · o cliente economiza <b>{money(listPrice - price)}</b></>}
      </Typography>
      {price > 0 && (
        <Typography variant="body2">
          Combo a {money(price)}: lucro <b>{money(profit)}</b> ({percent(price ? (profit / price) * 100 : 0)} de margem).
        </Typography>
      )}
      <Typography variant="caption" sx={{ color: "text.secondary" }}>
        O combo não tem estoque próprio: ao vender, as peças saem de cada item. O custo real é o custo médio de cada peça no dia.
      </Typography>
    </Alert>
  );
};
