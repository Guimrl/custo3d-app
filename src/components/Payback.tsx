import { Box, Chip, LinearProgress, Typography } from "@mui/material";
import { date, decimal, money } from "../lib/format";
import type { Payback } from "../lib/types";

interface PaidOffItem {
  paidOff?: boolean;
  paidOffAt?: string | null;
  payback?: Payback;
}

/**
 * Etiqueta "se pagou": liga sozinha quando o desgaste cobrado nas peças cobre o
 * valor pago, ou pela marcação manual do cadastro.
 */
export const PaidOffChip = ({ item }: { item: PaidOffItem }) => {
  const automatic = Boolean(item.payback?.paidOff);
  if (!item.paidOff && !automatic) {
    return null;
  }
  const title = item.paidOff
    ? `Marcado à mão${item.paidOffAt ? ` em ${date(item.paidOffAt)}` : ""}`
    : "O desgaste cobrado nas peças já cobriu o valor pago";

  return <Chip label="se pagou" size="small" color="success" title={title} />;
};

/** Barra de quanto do valor pago já voltou como desgaste cobrado nas peças. */
export const PaybackBar = ({ payback, usedLabel }: { payback?: Payback; usedLabel: (used: number) => string }) => {
  if (!payback || payback.price <= 0) {
    return (
      <Typography variant="caption" sx={{ color: "text.secondary" }}>
        Sem valor pago
      </Typography>
    );
  }

  return (
    <Box sx={{ minWidth: 150 }}>
      <LinearProgress
        variant="determinate"
        value={Math.min(100, payback.pct)}
        color={payback.paidOff ? "success" : "primary"}
        sx={{ height: 6, borderRadius: 3, mb: 0.5 }}
      />
      <Typography variant="caption" sx={{ color: "text.secondary", display: "block", lineHeight: 1.3 }}>
        {money(payback.recovered)} de {money(payback.price)} ({decimal(Math.floor(payback.pct))}%)
      </Typography>
      <Typography variant="caption" sx={{ color: "text.secondary", display: "block", lineHeight: 1.3 }}>
        {usedLabel(payback.used)}
      </Typography>
    </Box>
  );
};
