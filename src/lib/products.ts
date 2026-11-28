import { round2 } from "./calc";
import type { ProductDoc, ProductVariant } from "./types";

/** Parte da loja na consignação: ela fica com 30%, o repasse padrão é 70%. Igual à API. */
export const STORE_SHARE = 0.3;

/** Repasse padrão da consignação para um preço de venda. */
export const defaultConsignmentPrice = (suggestedPrice: unknown): number =>
  round2(Number(suggestedPrice || 0) * (1 - STORE_SHARE));

/** Repasse do produto; vazio = o padrão. */
export const consignmentPriceOf = (product: Pick<ProductDoc, "consignmentPrice" | "suggestedPrice">): number =>
  Number(product.consignmentPrice) || defaultConsignmentPrice(product.suggestedPrice);

/** Cores que aparecem na Vitrine (as arquivadas ficam só no cadastro). */
export const activeVariants = (product: Pick<ProductDoc, "variants">): ProductVariant[] =>
  (product.variants ?? []).filter((variant) => !variant.archived);
