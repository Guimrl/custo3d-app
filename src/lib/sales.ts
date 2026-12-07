import { round2 } from "./calc";
import type { PaymentMethod, SaleDoc, StockBalance } from "./types";

export const PAYMENT_LABELS: Record<PaymentMethod, string> = {
  pix: "Pix",
  cash: "Dinheiro",
  card: "Cartão",
  other: "Outro",
};

/** Mês atual no formato do input month ("2026-11"). */
export const currentMonth = () => {
  const now = new Date();

  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}`;
};

/** "2026-11" → "Novembro de 2026" */
export const monthLabel = (month: string) => {
  const [year, monthNumber] = month.split("-").map(Number);
  if (!year || !monthNumber) {
    return month;
  }

  const label = new Date(Date.UTC(year, monthNumber - 1, 1)).toLocaleDateString("pt-BR", { month: "long", year: "numeric", timeZone: "UTC" });

  return label.charAt(0).toUpperCase() + label.slice(1);
};

/** Peças de cada cor num local (na venda direta, a Matriz). */
export const balancesAt = (balances: StockBalance[], locationId?: string): Map<string, number> => {
  const totals = new Map<string, number>();
  for (const balance of balances) {
    if (balance.locationId === locationId) {
      totals.set(balance.variantId, (totals.get(balance.variantId) ?? 0) + balance.quantity);
    }
  }

  return totals;
};

/** Divide `amount` pelo peso de cada item, em centavos; o último absorve a diferença. Igual à API. */
export const prorate = (weights: number[], amount: number): number[] => {
  const totalWeight = weights.reduce((sum, weight) => sum + weight, 0);
  if (!amount || !totalWeight) {
    return weights.map(() => 0);
  }

  let allocated = 0;

  return weights.map((weight, position) => {
    if (position === weights.length - 1) {
      return round2(amount - allocated);
    }
    const part = round2((amount * weight) / totalWeight);
    allocated = round2(allocated + part);

    return part;
  });
};

/** Somas que aparecem no topo da página Vendas e no Painel (só vendas não canceladas). */
export const saleTotals = (sales: SaleDoc[]) => {
  const active = sales.filter((sale) => sale.status === "registered");

  return {
    count: active.length,
    pieces: active.reduce((sum, sale) => sum + sale.pieces, 0),
    revenue: round2(active.reduce((sum, sale) => sum + sale.total, 0)),
    cost: round2(active.reduce((sum, sale) => sum + sale.cost, 0)),
    profit: round2(active.reduce((sum, sale) => sum + sale.profit, 0)),
  };
};

/** "2× Pikachu Normal, 1× Combo Quadro + moldura (Quadro Paisagem, Moldura Preta)" */
export const itemsSummary = (sale: Pick<SaleDoc, "items">) => {
  const parts: string[] = [];
  const seen = new Set<string>();
  for (const item of sale.items) {
    if (!item.comboId) {
      parts.push(`${item.quantity}× ${item.productName} ${item.variantName}`);
      continue;
    }
    const key = `${item.comboId}:${item.comboKey ?? 0}`;
    if (seen.has(key)) {
      continue;
    }
    seen.add(key);
    const inside = sale.items
      .filter((other) => other.comboId === item.comboId && (other.comboKey ?? 0) === (item.comboKey ?? 0))
      .map((other) => `${other.productName} ${other.variantName}`)
      .join(", ");
    parts.push(`${item.comboQuantity ?? 1}× Combo ${item.comboName} (${inside})`);
  }

  return parts.join(", ");
};
