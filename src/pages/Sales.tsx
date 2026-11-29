import AddIcon from "@mui/icons-material/Add";
import BlockOutlinedIcon from "@mui/icons-material/BlockOutlined";
import VisibilityOutlinedIcon from "@mui/icons-material/VisibilityOutlined";
import {
  Alert,
  Box,
  Button,
  Chip,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  Paper,
  Stack,
  Table,
  TableBody,
  TableCell,
  TableContainer,
  TableHead,
  TableRow,
  TextField,
  Typography,
} from "@mui/material";
import { useEffect, useMemo, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { api } from "../api";
import { EmptyState, FieldGrid, Kpi, Loading } from "../components/common";
import { useFeedback } from "../components/FeedbackProvider";
import { FilterBar } from "../components/FilterBar";
import { FormDialog } from "../components/FormDialog";
import { PageHeader } from "../components/PageHeader";
import { RowActions } from "../components/RowActions";
import { SaleDialog } from "../components/SaleDialog";
import { matches } from "../hooks/useFilters";
import { useResource } from "../hooks/useResource";
import { date, money } from "../lib/format";
import { balancesAt, currentMonth, itemsSummary, monthLabel, PAYMENT_LABELS, saleTotals } from "../lib/sales";
import type { LocationDoc, ProductDoc, SaleDoc, Settings, StockBalance } from "../lib/types";

/** Detalhe da venda: cada item com os valores congelados no dia. */
const SaleDetail = ({ sale, onClose }: { sale: SaleDoc; onClose: () => void }) => (
  <Dialog open onClose={onClose} maxWidth="md" fullWidth>
    <DialogTitle>
      Venda de {date(sale.date)}
      {sale.status === "cancelled" && <Chip size="small" color="error" label="Cancelada" sx={{ ml: 1 }} />}
    </DialogTitle>
    <DialogContent>
      {sale.status === "cancelled" && (
        <Alert severity="warning" sx={{ mb: 2 }}>
          Cancelada em {date(sale.cancelledAt)}: {sale.cancelReason}. As peças voltaram para o estoque.
        </Alert>
      )}
      <Typography variant="body2" sx={{ color: "text.secondary", mb: 2 }}>
        {[sale.displayName ? `Contagem de ${sale.displayName}` : "", sale.customer, sale.paymentMethod ? PAYMENT_LABELS[sale.paymentMethod] : "", sale.userName ? `registrada por ${sale.userName}` : ""]
          .filter(Boolean)
          .join(" · ")}
      </Typography>
      <TableContainer>
        <Table size="small">
          <TableHead>
            <TableRow>
              <TableCell>Item</TableCell>
              <TableCell align="right">Qtd.</TableCell>
              <TableCell align="right">Preço</TableCell>
              <TableCell align="right">Desconto</TableCell>
              <TableCell align="right">Taxa</TableCell>
              <TableCell align="right">Custo/peça</TableCell>
              <TableCell align="right">Lucro</TableCell>
            </TableRow>
          </TableHead>
          <TableBody>
            {sale.items.map((item) => (
              <TableRow key={item.movementId}>
                <TableCell>{item.productName} {item.variantName}</TableCell>
                <TableCell align="right">{item.quantity}</TableCell>
                <TableCell align="right">{money(item.unitPrice)}</TableCell>
                <TableCell align="right">{money(item.discount)}</TableCell>
                <TableCell align="right">{money(item.fee)}</TableCell>
                <TableCell align="right">{money(item.unitCost)}</TableCell>
                <TableCell align="right" sx={{ fontWeight: 500 }}>{money(item.profit)}</TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </TableContainer>
      <Stack direction="row" spacing={3} sx={{ mt: 2, flexWrap: "wrap", rowGap: 1 }}>
        <Typography variant="body2">Itens {money(sale.subtotal)}</Typography>
        <Typography variant="body2">Desconto {money(sale.discount)}</Typography>
        <Typography variant="body2" sx={{ fontWeight: 600 }}>Total {money(sale.total)}</Typography>
        {sale.feeTotal > 0 && <Typography variant="body2">Taxas {money(sale.feeTotal)}</Typography>}
        <Typography variant="body2">Custo {money(sale.cost)}</Typography>
        <Typography variant="body2" sx={{ fontWeight: 600 }}>Lucro {money(sale.profit)}</Typography>
      </Stack>
      {sale.adjustmentMovementIds?.length > 0 && (
        <Typography variant="caption" sx={{ display: "block", mt: 1, color: "text.secondary" }}>
          Vendida sem estoque registrado: o sistema lançou um ajuste de entrada antes da venda.
        </Typography>
      )}
      {sale.notes && (
        <Typography variant="body2" sx={{ mt: 1 }}>
          {sale.notes}
        </Typography>
      )}
    </DialogContent>
    <DialogActions>
      <Button onClick={onClose}>Fechar</Button>
    </DialogActions>
  </Dialog>
);

/**
 * Vendas da Vitrine, mês a mês. As encomendas (peças sob medida) continuam em
 * Impressões. Venda não se edita: errou, cancela e registra de novo.
 */
export const Sales = () => {
  const [searchParams, setSearchParams] = useSearchParams();
  const month = searchParams.get("mes") || currentMonth();
  const { items, loading, error, reload } = useResource<SaleDoc>(`/sales?month=${month}`);
  const { items: products, reload: reloadProducts } = useResource<ProductDoc>("/products");
  const { items: balances, reload: reloadBalances } = useResource<StockBalance>("/stock");
  const { items: locations } = useResource<LocationDoc>("/locations");
  const { notify } = useFeedback();
  const [settings, setSettings] = useState<Partial<Settings>>({});
  const [search, setSearch] = useState("");
  const [hideCancelled, setHideCancelled] = useState(false);
  const [creating, setCreating] = useState(false);
  const [viewing, setViewing] = useState<SaleDoc | null>(null);
  const [cancelling, setCancelling] = useState<SaleDoc | null>(null);

  useEffect(() => {
    api.get<Settings>("/settings").then(setSettings).catch(() => setSettings({}));
  }, []);

  const mainUnit = locations.find((location) => location.main);
  const available = useMemo(() => balancesAt(balances, mainUnit?.id), [balances, mainUnit]);
  const totals = useMemo(() => saleTotals(items), [items]);
  const visible = useMemo(
    () =>
      items.filter(
        (sale) =>
          (!hideCancelled || sale.status === "registered") &&
          (matches(sale.customer, search) || sale.items.some((item) => matches(`${item.productName} ${item.variantName}`, search))),
      ),
    [items, search, hideCancelled],
  );

  const afterChange = () => {
    reload();
    reloadBalances();
    reloadProducts();
  };

  const cancelSale = async (values: { reason?: string }) => {
    await api.post(`/sales/${cancelling?.id}/cancel`, { reason: values.reason });
    notify("Venda cancelada; as peças voltaram para o estoque.");
    afterChange();
  };

  return (
    <>
      <PageHeader
        title="Vendas"
        subtitle="Vendas de pronta entrega: do estoque e das contagens dos expositores. As encomendas ficam em Orçamentos."
        actions={
          <Button variant="contained" startIcon={<AddIcon />} onClick={() => setCreating(true)} disabled={!products.length}>
            Nova venda
          </Button>
        }
      />

      <Stack direction="row" spacing={2} sx={{ mb: 2, alignItems: "center", flexWrap: "wrap", rowGap: 1 }}>
        <TextField
          label="Mês"
          type="month"
          size="small"
          value={month}
          onChange={(event) => setSearchParams(event.target.value ? { mes: event.target.value } : {})}
          slotProps={{ inputLabel: { shrink: true } }}
        />
        <Typography variant="body2" sx={{ color: "text.secondary" }}>
          {monthLabel(month)}
        </Typography>
      </Stack>

      <Box sx={{ mb: 3 }}>
        <FieldGrid minWidth={200}>
          <Kpi label="Faturamento" value={money(totals.revenue)} detail={`${totals.count} venda(s)`} />
          <Kpi label="Lucro" value={money(totals.profit)} detail={`custo ${money(totals.cost)}`} color={totals.profit < 0 ? "error.main" : "success.main"} />
          <Kpi label="Peças vendidas" value={String(totals.pieces)} detail="sem as canceladas" />
        </FieldGrid>
      </Box>

      <FilterBar
        search={search}
        onSearch={setSearch}
        placeholder="Buscar produto ou cliente…"
        extra={
          <Chip
            label="Esconder canceladas"
            color={hideCancelled ? "primary" : "default"}
            variant={hideCancelled ? "filled" : "outlined"}
            onClick={() => setHideCancelled(!hideCancelled)}
          />
        }
        onClear={() => {
          setSearch("");
          setHideCancelled(false);
        }}
        count={visible.length}
        total={items.length}
      />

      {error && <Alert severity="error" sx={{ mb: 2 }}>{error}</Alert>}
      {loading && <Loading />}
      {!loading && !visible.length && (
        <EmptyState>{items.length ? "Nenhuma venda com esses filtros." : `Nenhuma venda em ${monthLabel(month).toLowerCase()}.`}</EmptyState>
      )}

      {visible.length > 0 && (
        <TableContainer component={Paper}>
          <Table size="small">
            <TableHead>
              <TableRow>
                <TableCell>Data</TableCell>
                <TableCell>Itens</TableCell>
                <TableCell>Cliente</TableCell>
                <TableCell>Pagamento</TableCell>
                <TableCell align="right">Total</TableCell>
                <TableCell align="right">Lucro</TableCell>
                <TableCell />
              </TableRow>
            </TableHead>
            <TableBody>
              {visible.map((sale) => {
                const cancelled = sale.status === "cancelled";
                const struck = cancelled ? { textDecoration: "line-through", color: "text.disabled" } : undefined;

                return (
                  <TableRow key={sale.id} hover sx={{ cursor: "pointer" }} onClick={() => setViewing(sale)}>
                    <TableCell sx={struck}>{date(sale.date)}</TableCell>
                    <TableCell sx={{ ...struck, maxWidth: 320 }}>
                      {itemsSummary(sale)}
                      {sale.displayName && <Chip size="small" variant="outlined" label={sale.channel === "consignment" ? `Consignado · ${sale.displayName}` : sale.displayName} sx={{ ml: 1 }} />}
                      {cancelled && <Chip size="small" color="error" variant="outlined" label="Cancelada" sx={{ ml: 1 }} />}
                    </TableCell>
                    <TableCell sx={struck}>{sale.customer || "—"}</TableCell>
                    <TableCell sx={struck}>{sale.paymentMethod ? PAYMENT_LABELS[sale.paymentMethod] : "—"}</TableCell>
                    <TableCell align="right" sx={{ ...struck, fontWeight: 500 }}>{money(sale.total)}</TableCell>
                    <TableCell align="right" sx={struck ?? { color: sale.profit < 0 ? "error.main" : "success.main" }}>
                      {money(sale.profit)}
                    </TableCell>
                    <TableCell align="right" onClick={(event) => event.stopPropagation()}>
                      <RowActions
                        actions={[
                          { label: "Detalhes", icon: <VisibilityOutlinedIcon fontSize="small" />, onClick: () => setViewing(sale) },
                          ...(cancelled
                            ? []
                            : [{ label: "Cancelar venda", icon: <BlockOutlinedIcon fontSize="small" />, danger: true, onClick: () => setCancelling(sale) }]),
                        ]}
                      />
                    </TableCell>
                  </TableRow>
                );
              })}
            </TableBody>
          </Table>
        </TableContainer>
      )}

      {creating && (
        <SaleDialog
          products={products}
          available={available}
          cardFeePct={Number(settings.platformFeePct) || 0}
          onClose={() => setCreating(false)}
          onSaved={(sale) => {
            setCreating(false);
            const saleMonth = sale.date.slice(0, 7);
            if (saleMonth !== month) {
              setSearchParams({ mes: saleMonth });
            }
            afterChange();
          }}
        />
      )}

      {viewing && <SaleDetail sale={viewing} onClose={() => setViewing(null)} />}

      {cancelling && (
        <FormDialog
          title={`Cancelar venda de ${money(cancelling.total)}`}
          fields={[{ name: "reason", label: "Motivo", required: true, full: true, placeholder: "Ex.: cliente desistiu, registrei errado" }]}
          initial={{ reason: "" }}
          submitLabel="Cancelar venda"
          onSubmit={cancelSale}
          onClose={() => setCancelling(null)}
        >
          {() => (
            <Typography variant="body2" sx={{ color: "text.secondary" }}>
              {itemsSummary(cancelling)}. As peças voltam para o estoque e a venda sai das somas, mas continua aqui, riscada.
            </Typography>
          )}
        </FormDialog>
      )}
    </>
  );
};
