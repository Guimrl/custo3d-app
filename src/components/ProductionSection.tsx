import { MenuItem, Stack, TextField, Typography } from "@mui/material";
import { money } from "../lib/format";
import { activeVariants } from "../lib/products";
import type { ProducedUnit, ProductDoc } from "../lib/types";
import { FieldGrid, NumberField, Section } from "./common";

interface ProductionSectionProps {
  products: ProductDoc[];
  productId?: string | null;
  producedUnits: ProducedUnit[];
  /** "Peças neste lote" da impressão. */
  lotQuantity: number;
  /** Custo total do lote (com a margem de falha). */
  totalCost: number;
  isDone: boolean;
  /** As peças desta impressão já estão no estoque. */
  recorded: boolean;
  onChange: (productId: string, producedUnits: ProducedUnit[]) => void;
}

/**
 * Liga a impressão a um produto da Vitrine: ao dar baixa, as peças boas de
 * cada cor entram no estoque da Matriz, com custo = total do lote ÷ peças.
 */
export const ProductionSection = ({
  products,
  productId,
  producedUnits,
  lotQuantity,
  totalCost,
  isDone,
  recorded,
  onChange,
}: ProductionSectionProps) => {
  const product = products.find((item) => item.id === productId);
  const variants = product ? activeVariants(product) : [];
  const pieces = producedUnits.reduce((sum, unit) => sum + (Number(unit.quantity) || 0), 0);
  const quantityOf = (variantId?: string) => producedUnits.find((unit) => unit.variantId === variantId)?.quantity;

  const chooseProduct = (id: string) => {
    const chosen = products.find((item) => item.id === id);
    const chosenVariants = chosen ? activeVariants(chosen) : [];
    // Uma cor só: já assume que todas as peças do lote são dela.
    onChange(id, chosenVariants.length === 1 ? [{ variantId: chosenVariants[0].id ?? "", quantity: lotQuantity }] : []);
  };

  const setQuantity = (variantId: string, quantity: number) =>
    onChange(productId ?? "", [
      ...producedUnits.filter((unit) => unit.variantId !== variantId),
      ...(quantity > 0 ? [{ variantId, quantity }] : []),
    ]);

  const status = () => {
    if (!product) {
      return "Sem produto: as peças não entram no estoque (encomenda ou peça avulsa).";
    }
    if (!pieces) {
      return "Informe quantas peças boas saíram de cada cor.";
    }

    const perPiece = `${pieces} peça(s) boa(s) · custo por peça no estoque ${money(totalCost / pieces)}.`;
    const lotNote = pieces !== lotQuantity ? ` O lote tem ${lotQuantity}; o custo é dividido só pelas peças boas.` : "";
    const recordedNote = isDone && recorded ? " Já estão no estoque: mudar o produto ou as quantidades refaz os movimentos." : "";

    return perPiece + lotNote + recordedNote;
  };

  return (
    <Section
      title="Produto da Vitrine"
      subtitle={isDone ? "Peças desta impressão no estoque da Matriz." : "Ao dar baixa, as peças boas entram no estoque da Matriz."}
    >
      <Stack spacing={2}>
        <TextField select fullWidth label="Produto" value={productId ?? ""} onChange={(event) => chooseProduct(event.target.value)}>
          <MenuItem value="">Nenhum (encomenda ou peça avulsa)</MenuItem>
          {productId && !product && <MenuItem value={productId}>Produto arquivado ou removido</MenuItem>}
          {products.map((item) => (
            <MenuItem key={item.id} value={item.id}>
              {item.name}
              {item.collectionName ? ` · ${item.collectionName}` : ""}
            </MenuItem>
          ))}
        </TextField>

        {variants.length > 0 && (
          <FieldGrid>
            {variants.map((variant) => (
              <NumberField
                key={variant.id}
                label={variant.name}
                suffix="peças"
                step={1}
                value={quantityOf(variant.id) ?? ""}
                onChange={(value) => setQuantity(variant.id ?? "", Number(value) || 0)}
              />
            ))}
          </FieldGrid>
        )}

        <Typography variant="caption" sx={{ color: product && !pieces ? "warning.main" : "text.secondary" }}>
          {status()}
        </Typography>
      </Stack>
    </Section>
  );
};
