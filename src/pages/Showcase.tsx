import AddIcon from "@mui/icons-material/Add";
import ArchiveOutlinedIcon from "@mui/icons-material/ArchiveOutlined";
import CloseIcon from "@mui/icons-material/Close";
import DeleteOutlineIcon from "@mui/icons-material/DeleteOutlined";
import EditOutlinedIcon from "@mui/icons-material/EditOutlined";
import HistoryOutlinedIcon from "@mui/icons-material/HistoryOutlined";
import PointOfSaleOutlinedIcon from "@mui/icons-material/PointOfSaleOutlined";
import TuneOutlinedIcon from "@mui/icons-material/TuneOutlined";
import UnarchiveOutlinedIcon from "@mui/icons-material/UnarchiveOutlined";
import {
  Alert,
  Box,
  Button,
  Card,
  CardContent,
  Chip,
  FormControlLabel,
  IconButton,
  Paper,
  Stack,
  Switch,
  TextField,
  Typography,
} from "@mui/material";
import { useEffect, useMemo, useState } from "react";
import { api } from "../api";
import { ColorsField } from "../components/ColorsField";
import { colorsOf, ColorSwatch } from "../components/ColorSwatch";
import { EmptyState, FieldGrid } from "../components/common";
import { useFeedback } from "../components/FeedbackProvider";
import { FilterBar } from "../components/FilterBar";
import { FormDialog, type FieldDef, type FormValues } from "../components/FormDialog";
import { MovementsDialog } from "../components/MovementsDialog";
import { SaleDialog } from "../components/SaleDialog";
import { PageHeader } from "../components/PageHeader";
import { Photo, PhotoField } from "../components/Photo";
import { RowActions } from "../components/RowActions";
import { matches, uniqueSorted, useFilters } from "../hooks/useFilters";
import { useResource } from "../hooks/useResource";
import { analyzePrice } from "../lib/calc";
import { money, percent, today } from "../lib/format";
import { activeVariants, consignmentPriceOf, defaultConsignmentPrice, STORE_SHARE } from "../lib/products";
import { balancesAt } from "../lib/sales";
import { totalsByVariant } from "../lib/stock";
import type { ColorMode, LocationDoc, ProductDoc, ProductVariant, Settings, StockBalance } from "../lib/types";

const NO_COLLECTION = "Sem coleção";

interface VariantsEditorProps {
  value: ProductVariant[];
  onChange: (variants: ProductVariant[]) => void;
}

/** Uma linha por cor: nome, amostra (uma ou várias cores) e arquivar. */
const VariantsEditor = ({ value, onChange }: VariantsEditorProps) => {
  const update = (position: number, patch: Partial<ProductVariant>) =>
    onChange(value.map((variant, index) => (index === position ? { ...variant, ...patch } : variant)));

  return (
    <Stack spacing={1.5}>
      {value.map((variant, index) => (
        <Paper key={variant.id ?? `nova-${index}`} variant="outlined" sx={{ p: 1.5, opacity: variant.archived ? 0.6 : 1 }}>
          <Stack direction="row" spacing={1} sx={{ alignItems: "flex-start" }}>
            <Stack spacing={1} sx={{ flex: 1 }}>
              <TextField
                label="Nome da cor"
                size="small"
                value={variant.name}
                onChange={(event) => update(index, { name: event.target.value })}
                placeholder="Ex.: Normal, Shiny"
              />
              <ColorsField
                colors={colorsOf(variant)}
                mode={variant.colorMode ?? "solid"}
                onChange={(colors, colorMode) => update(index, { colors, colorMode })}
              />
              {variant.id && (
                <FormControlLabel
                  label="Arquivada (some da Vitrine)"
                  control={
                    <Switch
                      size="small"
                      checked={Boolean(variant.archived)}
                      onChange={(event) => update(index, { archived: event.target.checked })}
                    />
                  }
                />
              )}
            </Stack>
            <IconButton
              aria-label="Remover cor"
              disabled={value.length === 1}
              onClick={() => onChange(value.filter((_, position) => position !== index))}
            >
              <CloseIcon fontSize="small" />
            </IconButton>
          </Stack>
        </Paper>
      ))}
      <Box>
        <Button
          size="small"
          startIcon={<AddIcon />}
          onClick={() => onChange([...value, { name: "", colors: ["#3b82f6"], colorMode: "solid" as ColorMode }])}
        >
          Adicionar cor
        </Button>
      </Box>
    </Stack>
  );
};

const fieldsFor = (collections: string[]): FieldDef[] => [
  { name: "name", label: "Nome do produto", required: true, full: true, placeholder: "Ex.: Chaveiro Pikachu" },
  { name: "collectionName", label: "Coleção", suggestions: collections, placeholder: "Ex.: Pokémon" },
  { name: "suggestedPrice", label: "Preço de venda", type: "number", suffix: "R$", required: true },
  { name: "unitCost", label: "Custo por peça", type: "number", suffix: "R$", help: "Use o custo por peça da impressão." },
  {
    name: "consignmentPrice",
    label: "Repasse na consignação",
    type: "number",
    suffix: "R$",
    help: `Quanto você recebe por peça vendida no expositor. Vazio = ${percent((1 - STORE_SHARE) * 100)} do preço.`,
  },
  {
    name: "variants",
    label: "Cores",
    full: true,
    help: "Mesma peça em outra cor (Normal, Shiny). Outro personagem é outro produto.",
    render: (values, setValue) => (
      <VariantsEditor value={values.variants ?? []} onChange={(variants) => setValue("variants", variants)} />
    ),
  },
  {
    name: "photoUrl",
    label: "Foto",
    full: true,
    render: (values, setValue) => <PhotoField value={values.photoUrl} onChange={(url) => setValue("photoUrl", url)} />,
  },
  { name: "description", label: "Descrição", type: "textarea", full: true },
];

const blankProduct = (): FormValues => ({
  name: "",
  collectionName: "",
  suggestedPrice: "",
  unitCost: "",
  consignmentPrice: "",
  variants: [{ name: "Padrão", colors: ["#3b82f6"], colorMode: "solid" }],
  photoUrl: "",
  description: "",
});

/** Ajuste com motivo: entrada (achei peças a mais) ou saída (achei a menos). */
const adjustFieldsFor = (product: ProductDoc, totals: Map<string, number>): FieldDef[] => [
  {
    name: "variantId",
    label: "Cor",
    type: "select",
    required: true,
    options: product.variants
      .filter((variant) => !variant.archived)
      .map((variant) => ({ value: variant.id ?? "", label: `${variant.name} (${totals.get(variant.id ?? "") ?? 0} em estoque)` })),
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

const InfoRow = ({ label, value }: { label: string; value: string }) => (
  <Stack direction="row" sx={{ justifyContent: "space-between", gap: 1 }}>
    <Typography variant="body2" sx={{ color: "text.secondary" }}>
      {label}
    </Typography>
    <Typography variant="body2" sx={{ fontWeight: 500, textAlign: "right" }}>
      {value}
    </Typography>
  </Stack>
);

/** Lucro na venda direta (com a taxa da maquininha) e na consignação (repasse − custo). */
const profitsOf = (values: FormValues | ProductDoc, settings: Partial<Settings>) => {
  const cost = Number(values.unitCost) || 0;
  const direct = analyzePrice(cost, Number(values.suggestedPrice) || 0, settings);
  const consignment = consignmentPriceOf({
    consignmentPrice: Number(values.consignmentPrice) || 0,
    suggestedPrice: Number(values.suggestedPrice) || 0,
  });

  return { direct, consignment, consignmentProfit: consignment - cost };
};

/** Vitrine (/vitrine): o catálogo de produtos, agrupado por coleção. */
export const Showcase = () => {
  const [filters, setFilters] = useFilters({ search: "", collection: "", inStock: false, archived: false }, "filtros-vitrine");
  const { items, loading, error, reload } = useResource<ProductDoc>(`/products${filters.archived ? "?all=true" : ""}`);
  const { confirm } = useFeedback();
  const { items: locations } = useResource<LocationDoc>("/locations");
  const [selling, setSelling] = useState<ProductDoc | null>(null);
  const [settings, setSettings] = useState<Partial<Settings>>({});
  const [editing, setEditing] = useState<FormValues | null>(null);
  const { items: balances, reload: reloadBalances } = useResource<StockBalance>("/stock");
  const [adjusting, setAdjusting] = useState<ProductDoc | null>(null);
  const [movementsOf, setMovementsOf] = useState<ProductDoc | null>(null);

  const totals = useMemo(() => totalsByVariant(balances), [balances]);
  const stockOf = (product: ProductDoc) =>
    product.variants.reduce((sum, variant) => sum + (totals.get(variant.id ?? "") ?? 0), 0);

  useEffect(() => {
    api
      .get<Settings>("/settings")
      .then(setSettings)
      .catch(() => undefined);
  }, []);

  const collections = uniqueSorted(items.map((product) => product.collectionName));

  const visible = useMemo(
    () =>
      items.filter((product) => {
        const variantNames = product.variants.map((variant) => variant.name).join(" ");

        return (
          matches([product.name, product.collectionName, product.description, variantNames].join(" "), filters.search) &&
          (!filters.collection || (product.collectionName || NO_COLLECTION) === filters.collection) &&
          (!filters.inStock || product.variants.some((variant) => (totals.get(variant.id ?? "") ?? 0) > 0))
        );
      }),
    [items, filters, totals],
  );

  // Coleções em ordem alfabética; produtos sem coleção por último.
  const groups = useMemo(() => {
    const byCollection = new Map<string, ProductDoc[]>();
    for (const product of visible) {
      const key = product.collectionName || NO_COLLECTION;
      byCollection.set(key, [...(byCollection.get(key) ?? []), product]);
    }

    return [...byCollection.entries()].sort(([first], [second]) =>
      first === NO_COLLECTION ? 1 : second === NO_COLLECTION ? -1 : first.localeCompare(second, "pt"),
    );
  }, [visible]);

  const save = async (values: FormValues) => {
    if (values.id) {
      await api.put(`/products/${values.id}`, values);
    } else {
      await api.post("/products", values);
    }
    await reload();
  };

  const saveAdjustment = async (values: FormValues) => {
    await api.post("/stock/adjustments", { ...values, productId: adjusting?.id });
    await reloadBalances();
  };

  const toggleArchive = async (product: ProductDoc) => {
    await api.put(`/products/${product.id}`, { archived: !product.archived });
    await reload();
  };

  const remove = async (product: ProductDoc) => {
    const confirmed = await confirm({
      title: `Excluir "${product.name}"?`,
      message: "Para só tirar da Vitrine, use Arquivar.",
      confirmLabel: "Excluir",
      danger: true,
    });

    if (confirmed) {
      await api.delete(`/products/${product.id}`);
      await reload();
    }
  };

  const openEdit = (product: ProductDoc) =>
    setEditing({ ...product, variants: product.variants.map((variant) => ({ ...variant, colors: colorsOf(variant) })) });

  return (
    <>
      <PageHeader
        title="Vitrine"
        subtitle={`${visible.length} produtos no catálogo`}
        actions={
          <Button variant="contained" startIcon={<AddIcon />} onClick={() => setEditing(blankProduct())}>
            Novo produto
          </Button>
        }
      />

      <FilterBar
        search={filters.search}
        onSearch={(search) => setFilters({ search })}
        placeholder="Buscar produto, coleção, cor…"
        selects={[
          {
            key: "collection",
            label: "Coleção",
            value: filters.collection,
            options: [...collections, ...(items.some((product) => !product.collectionName) ? [NO_COLLECTION] : [])],
          },
        ]}
        onSelect={(key, value) => setFilters({ [key]: value })}
        extra={
          <>
            <Chip
              label="Com estoque"
              color={filters.inStock ? "primary" : "default"}
              variant={filters.inStock ? "filled" : "outlined"}
              onClick={() => setFilters({ inStock: !filters.inStock })}
            />
            <Chip
              label="Arquivados"
              color={filters.archived ? "primary" : "default"}
              variant={filters.archived ? "filled" : "outlined"}
              onClick={() => setFilters({ archived: !filters.archived })}
            />
          </>
        }
        onClear={() => setFilters(null)}
        count={visible.length}
        total={items.length}
      />

      {error && <Alert severity="error" sx={{ mb: 2 }}>{error}</Alert>}
      {!loading && !items.length && (
        <EmptyState>
          Nenhum produto ainda. Cadastre aqui ou use "Transformar em produto" numa impressão.
        </EmptyState>
      )}
      {!loading && items.length > 0 && !visible.length && <EmptyState>Nenhum produto com esses filtros.</EmptyState>}

      <Stack spacing={3}>
        {groups.map(([collection, products]) => (
          <Box key={collection}>
            <Typography variant="subtitle1" sx={{ fontWeight: 600, mb: 1 }}>
              {collection}{" "}
              <Typography component="span" variant="body2" sx={{ color: "text.secondary" }}>
                · {products.length}
              </Typography>
            </Typography>
            <FieldGrid minWidth={260}>
              {products.map((product) => {
                const { direct, consignment, consignmentProfit } = profitsOf(product, settings);
                const variants = activeVariants(product);
                const photo = product.photoUrl || variants.find((variant) => variant.photoUrl)?.photoUrl;

                return (
                  <Card key={product.id} sx={{ display: "flex", flexDirection: "column", opacity: product.archived ? 0.55 : 1 }}>
                    <Photo url={photo} alt={product.name} cover />
                    <CardContent sx={{ flex: 1 }}>
                      <Stack direction="row" sx={{ alignItems: "flex-start", justifyContent: "space-between", gap: 1 }}>
                        <Typography variant="subtitle1" sx={{ fontWeight: 600 }}>
                          {product.name}
                        </Typography>
                        <RowActions
                          actions={[
                            { label: "Editar", icon: <EditOutlinedIcon fontSize="small" />, onClick: () => openEdit(product) },
                            ...(product.archived
                              ? []
                              : [{ label: "Vender", icon: <PointOfSaleOutlinedIcon fontSize="small" />, onClick: () => setSelling(product) }]),
                            { label: "Ajustar estoque", icon: <TuneOutlinedIcon fontSize="small" />, onClick: () => setAdjusting(product) },
                            { label: "Movimentos", icon: <HistoryOutlinedIcon fontSize="small" />, onClick: () => setMovementsOf(product) },
                            {
                              label: product.archived ? "Reativar" : "Arquivar",
                              icon: product.archived ? <UnarchiveOutlinedIcon fontSize="small" /> : <ArchiveOutlinedIcon fontSize="small" />,
                              onClick: () => toggleArchive(product),
                            },
                            { label: "Excluir", icon: <DeleteOutlineIcon fontSize="small" />, danger: true, onClick: () => remove(product) },
                          ]}
                        />
                      </Stack>
                      <Stack direction="row" sx={{ flexWrap: "wrap", gap: 0.5, my: 1 }}>
                        {variants.map((variant) => (
                          <Chip
                            key={variant.id ?? variant.name}
                            size="small"
                            variant="outlined"
                            label={`${variant.name} · ${totals.get(variant.id ?? "") ?? 0}`}
                            icon={<Box sx={{ display: "flex", pl: 0.5 }}><ColorSwatch item={variant} size={12} /></Box>}
                          />
                        ))}
                      </Stack>
                      <InfoRow label="Em estoque" value={`${stockOf(product)} peça(s)`} />
                      <InfoRow label="Custo" value={money(product.unitCost)} />
                      <InfoRow
                        label="Venda direta"
                        value={product.suggestedPrice ? `${money(direct.price)} · lucro ${money(direct.profit)} (${percent(direct.marginPct)})` : "—"}
                      />
                      <InfoRow label="Consignado" value={`repasse ${money(consignment)} · lucro ${money(consignmentProfit)}`} />
                    </CardContent>
                  </Card>
                );
              })}
            </FieldGrid>
          </Box>
        ))}
      </Stack>

      {adjusting && (
        <FormDialog
          title={`Ajustar estoque: ${adjusting.name}`}
          fields={adjustFieldsFor(adjusting, totals)}
          initial={{ variantId: activeVariants(adjusting)[0]?.id ?? "", direction: "in", quantity: "", date: today(), reason: "" }}
          onSubmit={saveAdjustment}
          onClose={() => setAdjusting(null)}
        />
      )}

      {selling && (
        <SaleDialog
          products={items.filter((product) => !product.archived)}
          available={balancesAt(balances, locations.find((location) => location.main)?.id)}
          cardFeePct={Number(settings.platformFeePct) || 0}
          initialProductId={selling.id}
          onClose={() => setSelling(null)}
          onSaved={() => {
            setSelling(null);
            reloadBalances();
          }}
        />
      )}

      {movementsOf && (
        <MovementsDialog product={movementsOf} onClose={() => setMovementsOf(null)} onChanged={reloadBalances} />
      )}

      {editing && (
        <FormDialog
          title={editing.id ? `Editar ${editing.name}` : "Novo produto"}
          fields={fieldsFor(collections)}
          initial={editing}
          onSubmit={save}
          onClose={() => setEditing(null)}
        >
          {(values) => {
            const { direct, consignment, consignmentProfit } = profitsOf(values, settings);
            if (!Number(values.suggestedPrice)) {
              return null;
            }

            return (
              <Alert severity={direct.profit < 0 || consignmentProfit < 0 ? "warning" : "info"} icon={false} sx={{ mt: 2 }}>
                Venda direta: lucro <b>{money(direct.profit)}</b> por peça ({percent(direct.marginPct)} de margem).
                <br />
                Consignado: repasse <b>{money(consignment)}</b>
                {!Number(values.consignmentPrice) && ` (padrão: ${money(defaultConsignmentPrice(values.suggestedPrice))})`}, lucro{" "}
                <b>{money(consignmentProfit)}</b> por peça.
              </Alert>
            );
          }}
        </FormDialog>
      )}
    </>
  );
};
