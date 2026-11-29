import type { LocationType, MovementType, StockBalance, StockMovementDoc } from "./types";

/** Nome de cada tipo de movimento na tela. */
export const MOVEMENT_LABELS: Record<MovementType, string> = {
  production: "Produção",
  transfer: "Transferência",
  sale: "Venda",
  return: "Retorno",
  loss: "Perda",
  adjustment: "Ajuste",
};

/** Quantidade de cada cor somando todos os locais. */
export const totalsByVariant = (balances: StockBalance[]): Map<string, number> => {
  const totals = new Map<string, number>();
  for (const balance of balances) {
    totals.set(balance.variantId, (totals.get(balance.variantId) ?? 0) + balance.quantity);
  }

  return totals;
};

/** +8 (entrou), −1 (saiu) ou a quantidade (transferência entre locais). */
export const signedQuantity = (movement: Pick<StockMovementDoc, "quantity" | "fromLocationId" | "toLocationId">): string => {
  if (movement.toLocationId && !movement.fromLocationId) {
    return `+${movement.quantity}`;
  }
  if (movement.fromLocationId && !movement.toLocationId) {
    return `−${movement.quantity}`;
  }

  return String(movement.quantity);
};

/** Prefixo de cada tipo de local, para "Estoque Matriz" e "Expositor Matriz" não se confundirem. */
const LOCATION_PREFIX: Record<LocationType, string> = {
  unit: "Estoque",
  review: "",
  display: "Expositor",
  marketplace: "Marketplace",
};

/** "Estoque Matriz", "Expositor Anetech", "Em análise". */
export const locationLabel = (location?: { name: string; type: LocationType | "" } | null) => {
  if (!location) {
    return "";
  }
  const prefix = location.type ? LOCATION_PREFIX[location.type] : "";

  return prefix ? `${prefix} ${location.name}` : location.name;
};
