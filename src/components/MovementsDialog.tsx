import UndoOutlinedIcon from "@mui/icons-material/UndoOutlined";
import {
  Alert,
  Button,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  IconButton,
  Table,
  TableBody,
  TableCell,
  TableContainer,
  TableHead,
  TableRow,
  Tooltip,
  Typography,
} from "@mui/material";
import { useState } from "react";
import { api, errorMessage } from "../api";
import { useResource } from "../hooks/useResource";
import { date, money } from "../lib/format";
import { locationLabel, MOVEMENT_LABELS, signedQuantity } from "../lib/stock";
import type { LocationDoc, ProductDoc, StockMovementDoc } from "../lib/types";
import { useFeedback } from "./FeedbackProvider";

interface MovementsDialogProps {
  product: ProductDoc;
  onClose: () => void;
  /** Chamado depois de um estorno, para a tela atualizar o saldo. */
  onChanged: () => void;
}

/** O que gerou o movimento, em texto: motivo, impressão ou estorno. */
const describe = (movement: StockMovementDoc, nameOf: (id?: string | null) => string) => {
  if (movement.reversalOf) {
    return `Estorno${movement.reason ? `: ${movement.reason}` : ""}`;
  }
  if (movement.origin.kind === "print") {
    return "Impressão concluída";
  }
  if (movement.origin.kind === "sale" && movement.type === "sale") {
    return "Venda";
  }
  if (movement.origin.kind === "display") {
    const route = `${nameOf(movement.fromLocationId) || "Entrada"} → ${nameOf(movement.toLocationId) || "Saída"}`;

    return movement.reason ? `${route} (${movement.reason})` : route;
  }

  return movement.reason ?? "";
};

/** Histórico de movimentos do produto, com estorno dos ajustes manuais. */
export const MovementsDialog = ({ product, onClose, onChanged }: MovementsDialogProps) => {
  const { items, loading, error, reload } = useResource<StockMovementDoc>(`/stock/movements?productId=${product.id}`);
  const { items: locations } = useResource<LocationDoc>("/locations");
  const { confirm, notify } = useFeedback();
  const nameOf = (id?: string | null) => (id ? locationLabel(locations.find((location) => location.id === id)) : "");
  const [busy, setBusy] = useState(false);

  const reverse = async (movement: StockMovementDoc) => {
    const confirmed = await confirm({
      title: "Estornar este ajuste?",
      message: `${signedQuantity(movement)} ${movement.variantName} (${movement.reason}). O estorno fica no histórico.`,
      confirmLabel: "Estornar",
    });
    if (!confirmed) {
      return;
    }

    setBusy(true);
    try {
      await api.post(`/stock/movements/${movement.id}/reverse`, { reason: "Ajuste desfeito" });
      await reload();
      onChanged();
    } catch (caught) {
      notify(errorMessage(caught), "error");
    } finally {
      setBusy(false);
    }
  };

  return (
    <Dialog open onClose={onClose} maxWidth="md" fullWidth>
      <DialogTitle>Movimentos: {product.name}</DialogTitle>
      <DialogContent>
        {error && <Alert severity="error" sx={{ mb: 2 }}>{error}</Alert>}
        {!loading && !items.length && (
          <Typography variant="body2" sx={{ color: "text.secondary" }}>
            Nenhum movimento ainda. A produção entra ao concluir uma impressão ligada a este produto.
          </Typography>
        )}
        {items.length > 0 && (
          <TableContainer>
            <Table size="small">
              <TableHead>
                <TableRow>
                  <TableCell>Data</TableCell>
                  <TableCell>Tipo</TableCell>
                  <TableCell>Cor</TableCell>
                  <TableCell align="right">Qtd.</TableCell>
                  <TableCell align="right">Custo/peça</TableCell>
                  <TableCell>Detalhe</TableCell>
                  <TableCell />
                </TableRow>
              </TableHead>
              <TableBody>
                {items.map((movement) => {
                  const canReverse = movement.origin.kind === "manual" && !movement.reversalOf && !movement.reversedById;

                  return (
                    <TableRow key={movement.id} sx={{ opacity: movement.reversedById ? 0.5 : 1 }}>
                      <TableCell>{date(movement.date)}</TableCell>
                      <TableCell>{MOVEMENT_LABELS[movement.type]}</TableCell>
                      <TableCell>{movement.variantName}</TableCell>
                      <TableCell align="right" sx={{ fontWeight: 500 }}>
                        {signedQuantity(movement)}
                      </TableCell>
                      <TableCell align="right">{money(movement.unitCost)}</TableCell>
                      <TableCell>
                        {describe(movement, nameOf)}
                        {movement.reversedById && " (estornado)"}
                        {movement.userName && (
                          <Typography variant="caption" sx={{ display: "block", color: "text.secondary" }}>
                            por {movement.userName}
                          </Typography>
                        )}
                      </TableCell>
                      <TableCell align="right">
                        {canReverse && (
                          <Tooltip title="Estornar ajuste">
                            <IconButton size="small" disabled={busy} onClick={() => reverse(movement)}>
                              <UndoOutlinedIcon fontSize="small" />
                            </IconButton>
                          </Tooltip>
                        )}
                      </TableCell>
                    </TableRow>
                  );
                })}
              </TableBody>
            </Table>
          </TableContainer>
        )}
      </DialogContent>
      <DialogActions>
        <Button onClick={onClose}>Fechar</Button>
      </DialogActions>
    </Dialog>
  );
};
