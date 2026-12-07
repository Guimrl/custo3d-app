import { round2 } from "./calc";
import type { ComboComponent, ProducedUnit, ProductDoc, ProductVariant } from "./types";

/** Parte da loja na consignação: ela fica com 30%, o repasse padrão é 70%. Igual à API. */
export const STORE_SHARE = 0.3;

/** Repasse padrão da consignação para um preço de venda. */
export const defaultConsignmentPrice = (suggestedPrice: unknown): number =>
  round2(Number(suggestedPrice || 0) * (1 - STORE_SHARE));

/** Preço sugerido ao parceiro; sem ele, o preço de venda. Igual à API. */
export const partnerShelfPrice = (product: { partnerPrice?: unknown; suggestedPrice?: unknown }): number =>
  Number(product.partnerPrice) || Number(product.suggestedPrice) || 0;

/** Repasse do produto; vazio = o padrão. */
export const consignmentPriceOf = (product: Pick<ProductDoc, "consignmentPrice" | "suggestedPrice">): number =>
  Number(product.consignmentPrice) || defaultConsignmentPrice(product.suggestedPrice);

/** Cores que aparecem na Vitrine (as arquivadas ficam só no cadastro). */
export const activeVariants = (product: Pick<ProductDoc, "variants">): ProductVariant[] =>
  (product.variants ?? []).filter((variant) => !variant.archived);

/**
 * Produto de uma cor só: quando muda "Peças neste lote", a cor acompanha.
 * Só enquanto ela tinha o lote inteiro (ou estava vazia); se você já informou
 * menos peças boas, a quantidade fica como está.
 */
export const followLotQuantity = (
  product: Pick<ProductDoc, "variants"> | undefined,
  units: ProducedUnit[],
  previousLot: number,
  nextLot: number,
): ProducedUnit[] => {
  const variants = product ? activeVariants(product) : [];
  if (variants.length !== 1 || units.length > 1) {
    return units;
  }

  const variantId = variants[0].id ?? "";
  const current = units.find((unit) => unit.variantId === variantId)?.quantity;
  if (current !== undefined && current !== previousLot) {
    return units;
  }

  return nextLot > 0 ? [{ variantId, quantity: nextLot }] : [];
};

/** Combo: conjunto de outros produtos, sem estoque próprio. */
export const isCombo = (product?: Pick<ProductDoc, "kind"> | null) => product?.kind === "combo";

/** Peças de um componente disponíveis: a cor fixa, ou todas as cores ativas se a cor é escolhida na venda. */
const componentStock = (component: ComboComponent, product: ProductDoc | undefined, stock: Map<string, number>) =>
  component.variantId
    ? (stock.get(component.variantId) ?? 0)
    : (product ? activeVariants(product) : []).reduce((sum, variant) => sum + Math.max(stock.get(variant.id ?? "") ?? 0, 0), 0);

/** Quantos combos dá para montar com o estoque: o item mais escasso manda. */
export const comboAvailable = (combo: Pick<ProductDoc, "components">, products: ProductDoc[], stock: Map<string, number>) => {
  const components = combo.components ?? [];
  if (!components.length) {
    return 0;
  }

  return Math.min(
    ...components.map((component) =>
      Math.floor(componentStock(component, products.find((item) => item.id === component.productId), stock) / (component.quantity || 1)),
    ),
  );
};

/** Custo e preço avulso do combo, somando os itens. */
export const comboTotals = (combo: Pick<ProductDoc, "components">, products: ProductDoc[]) =>
  (combo.components ?? []).reduce(
    (sum, component) => {
      const product = products.find((item) => item.id === component.productId);
      const quantity = Number(component.quantity) || 0;

      return {
        cost: round2(sum.cost + quantity * (Number(product?.unitCost) || 0)),
        listPrice: round2(sum.listPrice + quantity * (Number(product?.suggestedPrice) || 0)),
      };
    },
    { cost: 0, listPrice: 0 },
  );

/** "1× Quadro Paisagem, 1× Moldura 20×20 (cor na venda)" */
export const comboSummary = (combo: Pick<ProductDoc, "components">, products: ProductDoc[]) =>
  (combo.components ?? [])
    .map((component) => {
      const product = products.find((item) => item.id === component.productId);
      const variant = product?.variants.find((item) => item.id === component.variantId);
      const color = component.variantId ? (variant && product && product.variants.length > 1 ? ` ${variant.name}` : "") : " (cor na venda)";

      return `${component.quantity}× ${product?.name ?? "item removido"}${color}`;
    })
    .join(", ");
