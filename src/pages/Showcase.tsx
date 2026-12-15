import AddIcon from "@mui/icons-material/Add";
import ArchiveOutlinedIcon from "@mui/icons-material/ArchiveOutlined";
import CalculateOutlinedIcon from "@mui/icons-material/CalculateOutlined";
import CloseIcon from "@mui/icons-material/Close";
import DeleteOutlineIcon from "@mui/icons-material/DeleteOutlined";
import EditOutlinedIcon from "@mui/icons-material/EditOutlined";
import UnarchiveOutlinedIcon from "@mui/icons-material/UnarchiveOutlined";
import {
  Alert,
  Box,
  Button,
  Card,
  CardContent,
  Chip,
  Dialog,
  Link,
  FormControlLabel,
  IconButton,
  Paper,
  Stack,
  Switch,
  ToggleButton,
  ToggleButtonGroup,
  TextField,
  Typography,
} from "@mui/material";
import { useEffect, useMemo, useState } from "react";
import { api } from "../api";
import { ColorsField } from "../components/ColorsField";
import { ComboEditor, ComboSummary } from "../components/ComboEditor";
import { CostSheetDialog, costSheetSummary } from "../components/CostSheetView";
import { colorsOf, ColorSwatch } from "../components/ColorSwatch";
import { EmptyState, FieldGrid, NumberField } from "../components/common";
import { useFeedback } from "../components/FeedbackProvider";
import { FilterBar } from "../components/FilterBar";
import { FormDialog, type FieldDef, type FormValues } from "../components/FormDialog";
import { PageHeader } from "../components/PageHeader";
import { Photo, PhotoField } from "../components/Photo";
import { RowActions } from "../components/RowActions";
import { matches, uniqueSorted, useFilters } from "../hooks/useFilters";
import { useResource } from "../hooks/useResource";
import { analyzePrice } from "../lib/calc";
import { money, percent } from "../lib/format";
import { activeVariants, comboAvailable, comboSummary, comboTotals, defaultConsignmentPrice, isCombo, partnerShelfPrice } from "../lib/products";
import { totalsByVariant } from "../lib/stock";
import { Calculator, type ProductCostResult } from "./Calculator";
import { balancesAt } from "../lib/sales";
import type { ColorMode, CostSheet, LocationDoc, ProductDoc, ProductVariant, Settings, StockBalance } from "../lib/types";

const NO_COLLECTION = "Sem coleção";

/** Cor no formulário: a nova pode trazer as peças que já existem dela. */
/**
 * Cor no formulário, com a quantidade no estoque da Matriz: `stockQuantity` é
 * o que você digitou, `stockBefore` o que havia ao abrir (vazio na cor nova).
 */
type VariantRow = ProductVariant & { stockQuantity?: number | ""; stockBefore?: number };

interface VariantsEditorProps {
  value: VariantRow[];
  onChange: (variants: VariantRow[]) => void;
}

/** Uma linha por cor: nome, amostra (uma ou várias cores) e arquivar. */
const VariantsEditor = ({ value, onChange }: VariantsEditorProps) => {
  const update = (position: number, patch: Partial<VariantRow>) =>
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
              <NumberField
                label="Peças no estoque da Matriz"
                size="small"
                step={1}
                suffix="peças"
                value={variant.stockQuantity ?? ""}
                onChange={(stockQuantity) => update(index, { stockQuantity })}
                helperText={
                  variant.id
                    ? `Hoje: ${variant.stockBefore ?? 0}. Mudar grava um ajuste com o motivo "de ${variant.stockBefore ?? 0} para N".`
                    : "Já impressas e guardadas. Entram no estoque da Matriz ao salvar."
                }
              />
              {variant.id && (
                <FormControlLabel
                  label="Arquivada (some das listas de venda)"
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

/**
 * Custo por peça com o botão "Calcular custo": abre a calculadora só para a
 * conta e devolve custo, preço, cores dos carretéis e foto para o formulário.
 */
const CostField = ({ values, setValue }: { values: FormValues; setValue: (name: string, value: unknown) => void }) => {
  const [open, setOpen] = useState(false);
  const [showing, setShowing] = useState(false);
  const sheet = values.costSheet as CostSheet | null | undefined;
  const differs = sheet && Number(values.unitCost) !== sheet.unitCost;

  const apply = (result: ProductCostResult) => {
    setValue("unitCost", result.unitCost);
    setValue("costSheet", result.sheet);
    if (result.salePrice !== "" && Number(result.salePrice) > 0) {
      setValue("suggestedPrice", result.salePrice);
    }
    if (!values.name && result.name) {
      setValue("name", result.name);
    }
    if (!values.photoUrl && result.photoUrl) {
      setValue("photoUrl", result.photoUrl);
    }
    // Produto novo com a cor padrão: as cores dos carretéis viram a cor dele.
    const variants = (values.variants ?? []) as ProductVariant[];
    if (result.colors.length && variants.length === 1 && !variants[0].id) {
      setValue("variants", [{ ...variants[0], colors: result.colors, colorMode: result.colors.length > 1 ? "stripes" : "solid" }]);
    }
    setOpen(false);
  };

  return (
    <>
      <Stack direction="row" spacing={1} sx={{ alignItems: "flex-start" }}>
        <NumberField
          label="Custo por peça"
          suffix="R$"
          placeholder="0,00"
          value={values.unitCost}
          onChange={(value) => setValue("unitCost", value)}
          helperText="Digite ou calcule pela impressão."
        />
        <Button variant="outlined" startIcon={<CalculateOutlinedIcon />} onClick={() => setOpen(true)} sx={{ whiteSpace: "nowrap", flexShrink: 0, height: 40 }}>
          {sheet ? "Recalcular" : "Calcular"}
        </Button>
      </Stack>
      {sheet && (
        <Typography variant="caption" sx={{ display: "block", mt: 0.5, color: differs ? "warning.main" : "text.secondary" }}>
          {differs ? `O custo digitado é diferente da conta (${money(sheet.unitCost)}). ` : ""}
          {costSheetSummary(sheet)}.{" "}
          <Link component="button" type="button" variant="caption" onClick={() => setShowing(true)}>Ver detalhes</Link>
        </Typography>
      )}
      {showing && sheet && <CostSheetDialog title={String(values.name || "produto")} sheet={sheet} onClose={() => setShowing(false)} />}
      {open && (
        <Dialog open fullScreen onClose={() => setOpen(false)}>
          <Box sx={{ p: { xs: 2, sm: 3 }, maxWidth: 1280, mx: "auto", width: "100%" }}>
            <Calculator costOnly={{ initialName: values.name, initialSheet: sheet, onUse: apply, onCancel: () => setOpen(false) }} />
          </Box>
        </Dialog>
      )}
    </>
  );
};

const comboOnly = (values: FormValues) => values.kind !== "combo";
const productOnly = (values: FormValues) => values.kind === "combo";

const fieldsFor = (collections: string[], products: ProductDoc[]): FieldDef[] => [
  {
    name: "kind",
    label: "Tipo",
    full: true,
    hidden: (values) => Boolean(values.id),
    render: (values, setValue) => (
      <ToggleButtonGroup
        exclusive
        size="small"
        value={values.kind ?? "simple"}
        onChange={(_, kind) => kind && setValue("kind", kind)}
      >
        <ToggleButton value="simple">Produto</ToggleButton>
        <ToggleButton value="combo">Combo (vários produtos juntos)</ToggleButton>
      </ToggleButtonGroup>
    ),
  },
  { name: "name", label: "Nome", required: true, full: true, placeholder: "Ex.: Chaveiro Pikachu, Quadro + moldura" },
  { name: "collectionName", label: "Coleção", suggestions: collections, placeholder: "Ex.: Pokémon" },
  { name: "suggestedPrice", label: "Preço de venda direta", type: "number", suffix: "R$", required: true, help: "O que vocês cobram do cliente." },
  {
    name: "components",
    label: "Itens do combo",
    full: true,
    hidden: comboOnly,
    help: "Cor \"Escolher na venda\" deixa o cliente escolher (ex.: moldura preta ou branca).",
    render: (values, setValue) => (
      <ComboEditor value={values.components ?? []} onChange={(components) => setValue("components", components)} products={products} />
    ),
  },
  {
    hidden: productOnly,
    name: "partnerPrice",
    label: "Preço sugerido ao parceiro",
    type: "number",
    suffix: "R$",
    help: "Vazio = o mesmo da venda direta. O parceiro pode cobrar outro; o repasse sai do que ele cobrar.",
  },
  { name: "unitCost", label: "", full: true, hidden: productOnly, render: (values, setValue) => <CostField values={values} setValue={setValue} /> },
  {
    hidden: productOnly,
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
  kind: "simple",
  components: [],
  name: "",
  collectionName: "",
  suggestedPrice: "",
  unitCost: "",
  variants: [{ name: "Padrão", colors: ["#3b82f6"], colorMode: "solid" }],
  photoUrl: "",
  description: "",
});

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

/**
 * Lucro na venda direta (com a taxa da maquininha) e na consignação. O repasse
 * depende do parceiro; aqui usa a parte padrão (30%) só como referência.
 */
const profitsOf = (values: FormValues | ProductDoc, settings: Partial<Settings>) => {
  const cost = Number(values.unitCost) || 0;
  const direct = analyzePrice(cost, Number(values.suggestedPrice) || 0, settings);
  const shelf = partnerShelfPrice(values);
  const consignment = defaultConsignmentPrice(shelf);

  return { direct, shelf, consignment, consignmentProfit: consignment - cost };
};

/** Produtos (/produtos): o catálogo, agrupado por coleção. Quantidades, ajustes e vendas ficam em Estoque. */
export const Showcase = () => {
  const [filters, setFilters] = useFilters({ search: "", collection: "", inStock: false, archived: false }, "filtros-vitrine");
  const { items, loading, error, reload } = useResource<ProductDoc>(`/products${filters.archived ? "?all=true" : ""}`);
  const { confirm, notify } = useFeedback();
  const [settings, setSettings] = useState<Partial<Settings>>({});
  const [editing, setEditing] = useState<FormValues | null>(null);
  const [sheetOf, setSheetOf] = useState<ProductDoc | null>(null);
  const { items: balances, reload: reloadBalances } = useResource<StockBalance>("/stock");
  const { items: locations } = useResource<LocationDoc>("/locations");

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
    // Quantidade mudada (ou informada na cor nova) vira ajuste na Matriz; a API grava junto.
    const rows = (values.variants ?? []) as VariantRow[];
    const changed = rows.filter(
      (variant) => variant.stockQuantity !== "" && variant.stockQuantity !== undefined && Number(variant.stockQuantity) !== (variant.stockBefore ?? 0),
    );
    const body = {
      ...values,
      variants: rows.map((variant) => ({ ...variant, stockQuantity: undefined, stockBefore: undefined })),
      stockTargets: changed.map((variant) => ({ name: variant.name, quantity: Number(variant.stockQuantity) })),
    };
    if (values.id) {
      await api.put(`/products/${values.id}`, body);
    } else {
      await api.post("/products", body);
    }
    await reload();
    reloadBalances();
    if (changed.length) {
      notify(`Estoque da Matriz atualizado: ${changed.map((variant) => `${variant.name} ${variant.stockQuantity}`).join(", ")}.`);
    }
  };


  const toggleArchive = async (product: ProductDoc) => {
    await api.put(`/products/${product.id}`, { archived: !product.archived });
    await reload();
  };

  const remove = async (product: ProductDoc) => {
    const confirmed = await confirm({
      title: `Excluir "${product.name}"?`,
      message: "Para só tirar das listas, use Arquivar.",
      confirmLabel: "Excluir",
      danger: true,
    });

    if (confirmed) {
      await api.delete(`/products/${product.id}`);
      await reload();
    }
  };

  const matrix = useMemo(() => balancesAt(balances, locations.find((location) => location.main)?.id), [balances, locations]);

  const openEdit = (product: ProductDoc) =>
    setEditing({
      ...product,
      variants: product.variants.map((variant) => {
        const stock = matrix.get(variant.id ?? "") ?? 0;

        return { ...variant, colors: colorsOf(variant), stockQuantity: stock, stockBefore: stock };
      }),
    });

  return (
    <>
      <PageHeader
        title="Produtos"
        subtitle={`${visible.length} produtos no catálogo. As quantidades, os ajustes e as vendas ficam em Estoque.`}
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
                if (isCombo(product)) {
                  const { cost, listPrice } = comboTotals(product, items);
                  const profit = (Number(product.suggestedPrice) || 0) - cost;

                  return (
                    <Card key={product.id} sx={{ display: "flex", flexDirection: "column", opacity: product.archived ? 0.55 : 1 }}>
                      <Photo url={product.photoUrl} alt={product.name} cover />
                      <CardContent sx={{ flex: 1 }}>
                        <Stack direction="row" sx={{ alignItems: "flex-start", justifyContent: "space-between", gap: 1 }}>
                          <Box>
                            <Typography variant="subtitle1" sx={{ fontWeight: 600 }}>{product.name}</Typography>
                            <Chip size="small" color="primary" variant="outlined" label="Combo" sx={{ mt: 0.5 }} />
                          </Box>
                          <RowActions
                            actions={[
                              { label: "Editar", icon: <EditOutlinedIcon fontSize="small" />, onClick: () => openEdit(product) },
                              {
                                label: product.archived ? "Reativar" : "Arquivar",
                                icon: product.archived ? <UnarchiveOutlinedIcon fontSize="small" /> : <ArchiveOutlinedIcon fontSize="small" />,
                                onClick: () => toggleArchive(product),
                              },
                              { label: "Excluir", icon: <DeleteOutlineIcon fontSize="small" />, danger: true, onClick: () => remove(product) },
                            ]}
                          />
                        </Stack>
                        <Typography variant="body2" sx={{ color: "text.secondary", my: 1 }}>{comboSummary(product, items)}</Typography>
                        <InfoRow label="Dá para montar" value={`${comboAvailable(product, items, matrix)} combo(s)`} />
                        <InfoRow label="Custo dos itens" value={money(cost)} />
                        <InfoRow label="Avulso sairia" value={money(listPrice)} />
                        <InfoRow
                          label="Combo"
                          value={product.suggestedPrice ? `${money(product.suggestedPrice)} · lucro ${money(profit)} (${percent(product.suggestedPrice ? (profit / Number(product.suggestedPrice)) * 100 : 0)})` : "—"}
                        />
                      </CardContent>
                    </Card>
                  );
                }
                const { direct, shelf, consignment, consignmentProfit } = profitsOf(product, settings);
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
                            ...(product.costSheet
                              ? [{ label: "Ver custo", icon: <CalculateOutlinedIcon fontSize="small" />, onClick: () => setSheetOf(product) }]
                              : []),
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
                      {product.costSheet && (
                        <Typography variant="caption" sx={{ display: "block", color: "text.secondary", textAlign: "right" }}>
                          {costSheetSummary(product.costSheet)}{" "}
                          <Link component="button" type="button" variant="caption" onClick={() => setSheetOf(product)}>detalhes</Link>
                        </Typography>
                      )}
                      <InfoRow
                        label="Venda direta"
                        value={product.suggestedPrice ? `${money(direct.price)} · lucro ${money(direct.profit)} (${percent(direct.marginPct)})` : "—"}
                      />
                      <InfoRow label="No parceiro (30%)" value={`${money(shelf)} · repasse ${money(consignment)} · lucro ${money(consignmentProfit)}`} />
                    </CardContent>
                  </Card>
                );
              })}
            </FieldGrid>
          </Box>
        ))}
      </Stack>

      {sheetOf?.costSheet && (
        <CostSheetDialog
          title={sheetOf.name}
          sheet={sheetOf.costSheet}
          onClose={() => setSheetOf(null)}
          onRecalculate={() => {
            openEdit(sheetOf);
            setSheetOf(null);
          }}
        />
      )}

      {editing && (
        <FormDialog
          title={editing.id ? `Editar ${editing.name}` : "Novo produto"}
          fields={fieldsFor(collections, items)}
          initial={editing}
          onSubmit={save}
          onClose={() => setEditing(null)}
        >
          {(values) => {
            if (values.kind === "combo") {
              return <ComboSummary components={values.components ?? []} price={Number(values.suggestedPrice) || 0} products={items} />;
            }
            const { direct, shelf, consignment, consignmentProfit } = profitsOf(values, settings);
            if (!Number(values.suggestedPrice)) {
              return null;
            }

            return (
              <Alert severity={direct.profit < 0 || consignmentProfit < 0 ? "warning" : "info"} icon={false} sx={{ mt: 2 }}>
                Venda direta: lucro <b>{money(direct.profit)}</b> por peça ({percent(direct.marginPct)} de margem).
                <br />
                No parceiro, vendendo a {money(shelf)} e ficando com 30%: repasse <b>{money(consignment)}</b>, lucro{" "}
                <b>{money(consignmentProfit)}</b> por peça. A parte de cada parceiro é definida em Parceiros.
              </Alert>
            );
          }}
        </FormDialog>
      )}
    </>
  );
};
