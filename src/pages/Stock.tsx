import AddIcon from "@mui/icons-material/Add";
import HistoryOutlinedIcon from "@mui/icons-material/HistoryOutlined";
import PointOfSaleOutlinedIcon from "@mui/icons-material/PointOfSaleOutlined";
import TuneOutlinedIcon from "@mui/icons-material/TuneOutlined";
import {
  Alert,
  Box,
  Button,
  Chip,
  Paper,
  Table,
  TableBody,
  TableCell,
  TableContainer,
  TableHead,
  TableRow,
  Typography,
} from "@mui/material";
import { Fragment, useEffect, useMemo, useState } from "react";
import { Link as RouterLink } from "react-router-dom";
import { api } from "../api";
import { ColorSwatch } from "../components/ColorSwatch";
import { EmptyState, FieldGrid, Kpi, Loading } from "../components/common";
import { FilterBar } from "../components/FilterBar";
import { FormDialog, type FieldDef, type FormValues } from "../components/FormDialog";
import { MovementsDialog } from "../components/MovementsDialog";
import { PageHeader } from "../components/PageHeader";
import { RowActions } from "../components/RowActions";
import { SaleDialog } from "../components/SaleDialog";
import { matches, uniqueSorted, useFilters } from "../hooks/useFilters";
import { useResource } from "../hooks/useResource";
import { money, today } from "../lib/format";
import { activeVariants, comboAvailable, comboSummary, isCombo } from "../lib/products";
import { balancesAt } from "../lib/sales";
import type { LocationDoc, ProductDoc, Settings, StockBalance } from "../lib/types";

/** Ajuste com motivo: entrada (achei peças a mais) ou saída (achei a menos), sempre no estoque da Matriz. */
const adjustFieldsFor = (product: ProductDoc, matrix: Map<string, number>): FieldDef[] => [
  {
    name: "variantId",
    label: "Cor",
    type: "select",
    required: true,
    options: activeVariants(product).map((variant) => ({
      value: variant.id ?? "",
      label: `${variant.name} (${matrix.get(variant.id ?? "") ?? 0} no estoque)`,
    })),
  },
  {
    name: "direction",
    label: "Tipo",
    type: "select",
    options: [
      { value: "in", label: "Entrada (achei peças a mais)" },
      { value: "out", label: "Saída (achei peças a menos)" },
    ],
  },
  { name: "quantity", label: "Quantidade", type: "number", suffix: "peças", required: true },
  { name: "date", label: "Data", type: "date" },
  { name: "reason", label: "Motivo", required: true, full: true, placeholder: "Ex.: contagem semanal, peça quebrou" },
];

/**
 * Estoque (/estoque): as peças prontas de cada cor, no estoque da Matriz e
 * nos expositores. Produção entra pela impressão; correção, por ajuste.
 */
export const Stock = () => {
  const [filters, setFilters] = useFilters({ search: "", collection: "", inStock: true }, "filtros-estoque");
  const { items: products, loading, error } = useResource<ProductDoc>("/products");
  const { items: balances, reload: reloadBalances } = useResource<StockBalance>("/stock");
  const { items: locations } = useResource<LocationDoc>("/locations");
  const [settings, setSettings] = useState<Partial<Settings>>({});
  const [selling, setSelling] = useState<ProductDoc | null | "new">(null);
  const [adjusting, setAdjusting] = useState<ProductDoc | null>(null);
  const [movementsOf, setMovementsOf] = useState<ProductDoc | null>(null);

  useEffect(() => {
    api.get<Settings>("/settings").then(setSettings).catch(() => undefined);
  }, []);

  const mainUnitId = locations.find((location) => location.main)?.id;
  const displayIds = useMemo(() => new Set(locations.filter((location) => location.type === "display").map((location) => location.id)), [locations]);
  const matrix = useMemo(() => balancesAt(balances, mainUnitId), [balances, mainUnitId]);
  const inDisplays = useMemo(() => {
    const totals = new Map<string, number>();
    balances
      .filter((balance) => displayIds.has(balance.locationId))
      .forEach((balance) => totals.set(balance.variantId, (totals.get(balance.variantId) ?? 0) + balance.quantity));

    return totals;
  }, [balances, displayIds]);

  const rowsOf = (product: ProductDoc) =>
    product.variants
      .map((variant) => {
        const id = variant.id ?? "";
        const atMatrix = matrix.get(id) ?? 0;
        const atDisplays = inDisplays.get(id) ?? 0;

        return { variant, atMatrix, atDisplays, total: atMatrix + atDisplays };
      })
      .filter((row) => !row.variant.archived || row.total > 0);

  const sellable = products.filter((product) => !product.archived);
  const active = sellable.filter((product) => !isCombo(product));
  const combos = sellable.filter((product) => isCombo(product));
  const collections = uniqueSorted(active.map((product) => product.collectionName));
  const visible = active.filter((product) => {
    const rows = rowsOf(product);

    return (
      matches([product.name, product.collectionName, ...product.variants.map((variant) => variant.name)].join(" "), filters.search)
      && (!filters.collection || product.collectionName === filters.collection)
      && (!filters.inStock || rows.some((row) => row.total > 0))
    );
  });

  const totalMatrix = [...matrix.values()].reduce((sum, value) => sum + value, 0);
  const totalDisplays = [...inDisplays.values()].reduce((sum, value) => sum + value, 0);
  const stockValue = active.reduce(
    (sum, product) => sum + rowsOf(product).reduce((subtotal, row) => subtotal + row.total, 0) * (Number(product.suggestedPrice) || 0),
    0,
  );

  return (
    <>
      <PageHeader
        title="Estoque"
        subtitle="Peças prontas de cada cor: no estoque da Matriz e nos expositores. A produção entra ao concluir a impressão ligada ao produto."
        actions={
          <>
            <Button variant="outlined" startIcon={<AddIcon />} component={RouterLink} to="/calcular">
              Registrar produção
            </Button>
            <Button variant="contained" startIcon={<PointOfSaleOutlinedIcon />} onClick={() => setSelling("new")}>
              Nova venda
            </Button>
          </>
        }
      />

      <Box sx={{ mb: 2 }}>
        <FieldGrid minWidth={200}>
          <Kpi label="No estoque da Matriz" value={`${totalMatrix} peça(s)`} />
          <Kpi label="Nos expositores" value={`${totalDisplays} peça(s)`} />
          <Kpi label="Valor a preço de venda" value={money(stockValue)} detail="Matriz + expositores" />
        </FieldGrid>
      </Box>

      <FilterBar
        search={filters.search}
        onSearch={(search) => setFilters({ search })}
        placeholder="Buscar produto ou cor…"
        selects={[{ key: "collection", label: "Coleção", value: filters.collection, options: collections }]}
        onSelect={(key, value) => setFilters({ [key]: value })}
        extra={
          <Chip
            label="Só com peças"
            color={filters.inStock ? "primary" : "default"}
            variant={filters.inStock ? "filled" : "outlined"}
            onClick={() => setFilters({ inStock: !filters.inStock })}
          />
        }
        onClear={() => setFilters(null)}
        count={visible.length}
        total={active.length}
      />

      {error && <Alert severity="error" sx={{ mb: 2 }}>{error}</Alert>}
      {loading && <Loading />}
      {!loading && !visible.length && (
        <EmptyState>{active.length ? "Nenhum produto com esses filtros." : "Cadastre os produtos em Produtos para controlar o estoque."}</EmptyState>
      )}

      {visible.length > 0 && (
        <TableContainer component={Paper}>
          <Table size="small">
            <TableHead>
              <TableRow>
                <TableCell>Produto / cor</TableCell>
                <TableCell align="right">Estoque Matriz</TableCell>
                <TableCell align="right">Expositores</TableCell>
                <TableCell align="right">Total</TableCell>
                <TableCell />
              </TableRow>
            </TableHead>
            <TableBody>
              {visible.map((product) => {
                const rows = rowsOf(product);

                return (
                  <Fragment key={product.id}>
                    <TableRow sx={{ "& td": { borderBottom: 0, pt: 1.5 } }}>
                      <TableCell colSpan={4}>
                        <Typography variant="subtitle2" component="span">{product.name}</Typography>
                        <Typography variant="caption" sx={{ color: "text.secondary", ml: 1 }}>
                          {[product.collectionName, product.suggestedPrice ? money(product.suggestedPrice) : ""].filter(Boolean).join(" · ")}
                        </Typography>
                      </TableCell>
                      <TableCell align="right">
                        <RowActions
                          actions={[
                            { label: "Vender", icon: <PointOfSaleOutlinedIcon fontSize="small" />, onClick: () => setSelling(product) },
                            { label: "Ajustar estoque", icon: <TuneOutlinedIcon fontSize="small" />, onClick: () => setAdjusting(product) },
                            { label: "Movimentos", icon: <HistoryOutlinedIcon fontSize="small" />, onClick: () => setMovementsOf(product) },
                          ]}
                        />
                      </TableCell>
                    </TableRow>
                    {rows.map((row, position) => (
                      <TableRow key={row.variant.id ?? row.variant.name} sx={position < rows.length - 1 ? { "& td": { borderBottom: 0 } } : undefined}>
                        <TableCell sx={{ pl: 4 }}>
                          <Box sx={{ display: "inline-flex", alignItems: "center", gap: 1 }}>
                            <ColorSwatch item={row.variant} size={12} />
                            {row.variant.name}
                            {row.variant.archived && <Chip size="small" label="Arquivada" />}
                          </Box>
                        </TableCell>
                        <TableCell align="right" sx={{ color: row.atMatrix ? undefined : "text.disabled" }}>{row.atMatrix}</TableCell>
                        <TableCell align="right" sx={{ color: row.atDisplays ? undefined : "text.disabled" }}>{row.atDisplays}</TableCell>
                        <TableCell align="right" sx={{ fontWeight: 500 }}>{row.total}</TableCell>
                        <TableCell />
                      </TableRow>
                    ))}
                  </Fragment>
                );
              })}
            </TableBody>
          </Table>
        </TableContainer>
      )}

      {combos.length > 0 && (
        <Paper sx={{ p: 2, mt: 2 }}>
          <Typography variant="h6">Combos</Typography>
          <Typography variant="body2" sx={{ color: "text.secondary", mb: 1.5 }}>
            Combo não tem estoque próprio: ao vender, as peças saem de cada item. "Dá para montar" usa o estoque da Matriz.
          </Typography>
          <Table size="small">
            <TableHead>
              <TableRow>
                <TableCell>Combo</TableCell>
                <TableCell>Itens</TableCell>
                <TableCell align="right">Dá para montar</TableCell>
                <TableCell />
              </TableRow>
            </TableHead>
            <TableBody>
              {combos.map((combo) => (
                <TableRow key={combo.id}>
                  <TableCell sx={{ fontWeight: 500 }}>
                    {combo.name}
                    <Typography variant="caption" sx={{ display: "block", color: "text.secondary" }}>{money(combo.suggestedPrice)}</Typography>
                  </TableCell>
                  <TableCell>{comboSummary(combo, products)}</TableCell>
                  <TableCell align="right" sx={{ fontWeight: 500 }}>{comboAvailable(combo, products, matrix)}</TableCell>
                  <TableCell align="right">
                    <Button size="small" startIcon={<PointOfSaleOutlinedIcon />} onClick={() => setSelling(combo)}>Vender</Button>
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </Paper>
      )}

      {adjusting && (
        <FormDialog
          title={`Ajustar estoque: ${adjusting.name}`}
          fields={adjustFieldsFor(adjusting, matrix)}
          initial={{ variantId: activeVariants(adjusting)[0]?.id ?? "", direction: "in", quantity: "", date: today(), reason: "" }}
          onSubmit={async (values: FormValues) => {
            await api.post("/stock/adjustments", { ...values, productId: adjusting.id });
            reloadBalances();
          }}
          onClose={() => setAdjusting(null)}
        />
      )}

      {selling && (
        <SaleDialog
          products={sellable}
          allProducts={products}
          available={matrix}
          cardFeePct={Number(settings.platformFeePct) || 0}
          initialProductId={selling === "new" ? undefined : selling.id}
          onClose={() => setSelling(null)}
          onSaved={() => {
            setSelling(null);
            reloadBalances();
          }}
        />
      )}

      {movementsOf && <MovementsDialog product={movementsOf} onClose={() => setMovementsOf(null)} onChanged={reloadBalances} />}
    </>
  );
};
