import { round2 } from "./calc";
import type { ProducedUnit, ProductDoc, ProductVariant } from "./types";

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
