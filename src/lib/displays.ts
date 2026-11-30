import type { DisplayDoc, PartnerAddress } from "./types";

/** Contagem vale por este tempo para mudar o expositor de parceiro. Igual à API. */
export const COUNT_VALID_HOURS = 24;

/** "Rua A, 10 · Centro · Porto Alegre/RS" */
export const addressLine = (address?: PartnerAddress) => {
  if (!address) {
    return "";
  }
  const street = [address.street, address.number].filter(Boolean).join(", ");
  const city = [address.city, address.state].filter(Boolean).join("/");

  return [street, address.complement, address.district, city].filter(Boolean).join(" · ");
};

/** Mudar de parceiro com peças exige contagem das últimas 24 h (a API confere de novo). */
export const needsCountBeforeMove = (display: Pick<DisplayDoc, "pieces" | "lastCountAt">, now = new Date()) =>
  display.pieces > 0
  && (!display.lastCountAt || now.getTime() - new Date(display.lastCountAt).getTime() > COUNT_VALID_HOURS * 60 * 60 * 1000);

/** Preço que o cliente pagou, para abrir a contagem: venda direta na Matriz, preço sugerido no parceiro. */
export const countPriceOf = (display: Pick<DisplayDoc, "partnerOwn">, line: { unitPrice: number; partnerPrice: number }) =>
  display.partnerOwn ? line.unitPrice : line.partnerPrice;

/** O que fica conosco por peça: tudo na Matriz; no parceiro, o preço menos a parte dele. Igual à API. */
export const keptPrice = (display: Pick<DisplayDoc, "partnerSharePct">, price: number) =>
  Math.round(price * (100 - (display.partnerSharePct || 0))) / 100;
