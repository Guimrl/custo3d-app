import AddIcon from "@mui/icons-material/Add";
import CheckIcon from "@mui/icons-material/Check";
import CloseIcon from "@mui/icons-material/Close";
import {
  Alert,
  Box,
  Button,
  Checkbox,
  Divider,
  FormControlLabel,
  IconButton,
  LinearProgress,
  MenuItem,
  Paper,
  Stack,
  TextField,
  ToggleButton,
  ToggleButtonGroup,
  Typography,
} from "@mui/material";
import { useEffect, useMemo, useState } from "react";
import { useNavigate, useParams } from "react-router-dom";
import { api, errorMessage } from "../api";
import { colorsOf, ColorSwatch } from "../components/ColorSwatch";
import { FieldGrid, Loading, NumberField, Section, TimeField } from "../components/common";
import { useFeedback } from "../components/FeedbackProvider";
import { FilamentRow, LineCost, LineRow } from "../components/FilamentRow";
import { PageHeader } from "../components/PageHeader";
import { PhotoField } from "../components/Photo";
import { PlatesEditor } from "../components/PlatesEditor";
import { PricingPanel } from "../components/PricingPanel";
import { ProductionSection } from "../components/ProductionSection";
import { calculateCost, combinePlates, dominantEnergyPct, platesEnergyPct, spoolPricePerGram, supplyUnitCost } from "../lib/calc";
import { followLotQuantity, isCombo } from "../lib/products";
import { grams, hours, money, percent, toInputDate, today } from "../lib/format";
import type {
  CostSheet,
  EquipmentDoc,
  PrintDoc,
  PrintFilament,
  PrintInput,
  PrintSupply,
  ProductDoc,
  FilamentTypeDoc,
  Settings,
  SpoolDoc,
  SupplyDoc,
} from "../lib/types";

interface LoadedData {
  settings: Settings;
  equipment: EquipmentDoc[];
  filamentTypes: FilamentTypeDoc[];
  spools: SpoolDoc[];
  supplies: SupplyDoc[];
  products: ProductDoc[];
}

type FormState = PrintInput & { status?: PrintDoc["status"] };

const BLANK_FORM: FormState = {
  name: "",
  customer: "",
  printerId: "",
  dryerId: "",
  plateId: "",
  nozzleId: "",
  printHours: 0,
  dryHours: 0,
  laborMinutes: 0,
  quantity: 1,
  extraCost: 0,
  filaments: [{ spoolId: "", grams: 0 }],
  plates: [],
  supplies: [],
  salePrice: "",
  photoUrl: "",
  quotedAt: "",
  soldAt: "",
  deductFilament: true,
  productId: "",
  producedUnits: [],
  notes: "",
};

const findById = <T extends { id: string }>(list: T[], id?: string | null) =>
  list.find((item) => item.id === id);

/** A placa serve nesta impressora? Placa sem impressora serve em todas; sem impressora escolhida, vale qualquer placa. */
const fitsPrinter = (item: EquipmentDoc, printerId?: string | null) => !item.printerId || !printerId || item.printerId === printerId;

/** Placa que vem escolhida: a padrão da impressora, depois a padrão geral, depois a primeira em uso que serve nela. */
const defaultPlate = (equipment: EquipmentDoc[], printerId?: string | null) => {
  const options = equipment.filter((item) => item.type === "plate" && item.active !== false && fitsPrinter(item, printerId));

  return options.find((item) => item.isDefault && item.printerId === printerId) ?? options.find((item) => item.isDefault) ?? options[0];
};

/** Bico que vem escolhido: o marcado como padrão (ou o primeiro em uso). */
const defaultNozzle = (equipment: EquipmentDoc[]) => {
  const options = equipment.filter((item) => item.type === "nozzle" && item.active !== false);

  return options.find((item) => item.isDefault) ?? options[0];
};

/** Consumo (%) de um carretel: o dele, se informado; senão, o do tipo de filamento. */
const spoolEnergyPct = (spool: SpoolDoc | undefined, types: FilamentTypeDoc[]) =>
  spool ? spool.energyPct || types.find((type) => type.name.toLowerCase() === spool.material?.toLowerCase())?.energyPct || null : null;

/** Tempo e filamentos da impressão: a soma das placas ou o que foi informado direto. */
const usedOf = (form: FormState) =>
  form.plates?.length ? combinePlates(form.plates) : { printHours: form.printHours, filaments: form.filaments };

/** Uma linha da seção de máquinas: o equipamento e, ao lado, o tempo dele. */
const MachineRow = ({ children }: { children: React.ReactNode }) => (
  <Box sx={{ display: "grid", gap: 2, gridTemplateColumns: { xs: "1fr", sm: "minmax(0, 1fr) minmax(0, 1fr)" }, alignItems: "start" }}>
    {children}
  </Box>
);

/** O que a conta de custo devolve para o cadastro do produto. */
export interface ProductCostResult {
  name: string;
  /** Custo por peça (lote ÷ peças, com a margem de falha). */
  unitCost: number;
  /** Preço escolhido no painel de preços ('' = não escolheu). */
  salePrice: number | "";
  /** Cores dos carretéis usados, para as cores do produto. */
  colors: string[];
  photoUrl?: string;
  /** Dados e resultado da conta, para guardar no produto. */
  sheet: CostSheet;
}

interface CalculatorProps {
  /**
   * Só a conta, para o cadastro do produto: não grava impressão nem mexe no
   * estoque; "Usar no produto" devolve o resultado.
   */
  costOnly?: {
    initialName?: string;
    /** Ficha guardada no produto: a conta abre com os mesmos dados. */
    initialSheet?: CostSheet | null;
    onUse: (result: ProductCostResult) => void;
    onCancel: () => void;
  };
}

/**
 * Nova impressão / editar impressão (/calcular e /calcular/:id), ou só a
 * conta de custo dentro do cadastro do produto (`costOnly`).
 * O custo é recalculado localmente a cada alteração; salvar envia só ids e quantidades.
 */
export const Calculator = ({ costOnly }: CalculatorProps = {}) => {
  const params = useParams();
  const id = costOnly ? undefined : params.id;
  const navigate = useNavigate();
  const { notify, confirm } = useFeedback();
  const [data, setData] = useState<LoadedData | null>(null);
  const [form, setForm] = useState<FormState>(BLANK_FORM);
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);
  // Se o filamento desta impressão já saiu dos carretéis (para avisar o que muda ao salvar).
  const [filamentDeducted, setFilamentDeducted] = useState(false);
  // Se as peças desta impressão já entraram no estoque da Vitrine.
  const [productionRecorded, setProductionRecorded] = useState(false);

  useEffect(() => {
    const load = async () => {
      try {
        const [settings, equipment, filamentTypes, spools, supplies, products] = await Promise.all([
          api.get<Settings>("/settings"),
          api.get<EquipmentDoc[]>("/equipment"),
          api.get<FilamentTypeDoc[]>("/filament-types"),
          // Com os arquivados: uma impressão antiga pode usar um carretel que já acabou.
          api.get<SpoolDoc[]>("/spools?all=true"),
          api.get<SupplyDoc[]>("/supplies"),
          api.get<ProductDoc[]>("/products"),
        ]);
        setData({ settings, equipment, filamentTypes, spools, supplies, products });

        if (id) {
          const print = await api.get<PrintDoc>(`/prints/${id}`);
          setForm({
            ...BLANK_FORM,
            ...print,
            printerId: print.printerId || "",
            dryerId: print.dryerId || "",
            plateId: print.plateId || "",
            nozzleId: print.nozzleId || "",
            salePrice: print.salePrice || "",
            // Impressões antigas sem data de orçamento usam a data de cadastro.
            quotedAt: toInputDate(print.quotedAt ?? print.createdAt),
            soldAt: toInputDate(print.soldAt),
            productId: print.productId || "",
            producedUnits: print.producedUnits ?? [],
            plates: print.plates ?? [],
          });
          setProductionRecorded(Boolean(print.productionMovementIds?.length));
          setFilamentDeducted(print.stockDeducted && print.deductFilament !== false);
        } else {
          // Impressão nova: já seleciona a primeira impressora ativa; orçamento com a data de hoje.
          const printer = equipment.find((item) => item.type === "printer" && item.active !== false);
          const sheet = costOnly?.initialSheet;
          setForm({
            ...BLANK_FORM,
            name: costOnly?.initialName ?? "",
            printerId: printer?.id || "",
            plateId: defaultPlate(equipment, printer?.id)?.id || "",
            nozzleId: defaultNozzle(equipment)?.id || "",
            quotedAt: today(),
            ...(sheet && {
              quantity: sheet.quantity,
              printerId: sheet.printerId ?? "",
              dryerId: sheet.dryerId ?? "",
              // Ficha antiga, sem placa ou bico: fica com o padrão.
              plateId: sheet.plateId ?? defaultPlate(equipment, sheet.printerId)?.id ?? "",
              nozzleId: sheet.nozzleId ?? defaultNozzle(equipment)?.id ?? "",
              printHours: sheet.printHours,
              dryHours: sheet.dryHours,
              laborMinutes: sheet.laborMinutes,
              extraCost: sheet.extraCost,
              filaments: sheet.filaments.map((filament) => ({ spoolId: filament.spoolId ?? "", label: filament.label, grams: filament.grams, pricePerGram: filament.pricePerGram })),
              plates: (sheet.plates ?? []).map((item) => ({ ...item, filaments: item.filaments.map((filament) => ({ ...filament, spoolId: filament.spoolId ?? "" })) })),
              supplies: sheet.supplies.map((usedSupply) => ({ supplyId: usedSupply.supplyId ?? "", label: usedSupply.label, qty: usedSupply.qty, unit: usedSupply.unit, unitCost: usedSupply.unitCost })),
            }),
          });
        }
        setError("");
      } catch (caught) {
        setError(errorMessage(caught));
      }
    };

    load();
    // costOnly.initialName só vale na abertura.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id]);

  const result = useMemo(() => {
    if (!data) {
      return null;
    }

    const { printHours, filaments } = usedOf(form);
    const energyPctOf = (rows: PrintFilament[]) => dominantEnergyPct(
      rows.map((filament) => ({ grams: filament.grams, energyPct: spoolEnergyPct(findById(data.spools, filament.spoolId), data.filamentTypes) })),
    );

    return calculateCost({
      settings: data.settings,
      printer: findById(data.equipment, form.printerId),
      dryer: findById(data.equipment, form.dryerId),
      plate: findById(data.equipment, form.plateId),
      nozzle: findById(data.equipment, form.nozzleId),
      energyPct: form.plates?.length
        ? platesEnergyPct(form.plates.map((item) => ({ hours: item.hours, energyPct: energyPctOf(item.filaments) })))
        : energyPctOf(filaments),
      printHours,
      dryHours: form.dryerId ? form.dryHours : 0,
      laborMinutes: form.laborMinutes,
      quantity: form.quantity,
      extraCost: form.extraCost,
      // Carretel ainda existe: preço atual; senão, a "foto" salva na impressão.
      filaments: filaments.map((filament) => {
        const spool = findById(data.spools, filament.spoolId);

        return { grams: filament.grams, pricePerGram: spool ? spoolPricePerGram(spool) : filament.pricePerGram };
      }),
      supplies: form.supplies.map((usedSupply) => {
        const supply = findById(data.supplies, usedSupply.supplyId);

        return { qty: usedSupply.qty, unitCost: supply ? supplyUnitCost(supply) : usedSupply.unitCost };
      }),
    });
  }, [data, form]);

  if (!data || !result) {
    return error ? <Alert severity="error">{error}</Alert> : <Loading />;
  }

  const setField = <Key extends keyof FormState>(key: Key, value: FormState[Key]) =>
    setForm((current) => ({ ...current, [key]: value }));

  // Com produto de uma cor só, as peças da cor acompanham o tamanho do lote.
  const changeLotQuantity = (quantity: number) =>
    setForm((current) => ({
      ...current,
      quantity,
      producedUnits: followLotQuantity(
        data.products.find((product) => product.id === current.productId),
        current.producedUnits ?? [],
        Number(current.quantity) || 1,
        quantity,
      ),
    }));

  const updateFilament = (position: number, patch: Partial<PrintFilament>) =>
    setField("filaments", form.filaments.map((filament, index) => (index === position ? { ...filament, ...patch } : filament)));

  const updateSupply = (position: number, patch: Partial<PrintSupply>) =>
    setField("supplies", form.supplies.map((usedSupply, index) => (index === position ? { ...usedSupply, ...patch } : usedSupply)));

  const plates = form.plates ?? [];
  const byPlates = plates.length > 0;
  const used = usedOf(form);

  /** Troca entre "por cores" e "por placas" levando junto o que já foi preenchido. */
  const changeMode = async (toPlates: boolean) => {
    if (toPlates === byPlates) {
      return;
    }
    if (toPlates) {
      setField("plates", [{ name: "", hours: form.printHours, filaments: form.filaments }]);

      return;
    }
    const confirmed = plates.length < 2 || await confirm({
      title: "Juntar as placas?",
      message: "O tempo e os gramas viram um total só, e a divisão por placas se perde.",
      confirmLabel: "Juntar",
    });
    if (confirmed) {
      setForm((current) => ({ ...current, ...usedOf(current), plates: [] }));
    }
  };

  const printers = data.equipment.filter((equipment) => equipment.type === "printer");
  const dryers = data.equipment.filter((equipment) => equipment.type === "dryer");
  // Placas em uso que servem na impressora (e a desta impressão, mesmo que tenha saído de uso).
  const bedPlates = data.equipment.filter((equipment) => equipment.type === "plate"
    && ((equipment.active !== false && fitsPrinter(equipment, form.printerId)) || equipment.id === form.plateId));

  /** Troca a impressora e, se a placa atual não serve nela, já escolhe a padrão da nova. */
  const changePrinter = (printerId: string) =>
    setForm((current) => {
      const currentPlate = findById(data.equipment, current.plateId);
      const keep = currentPlate && fitsPrinter(currentPlate, printerId);

      return { ...current, printerId, plateId: keep ? currentPlate.id : defaultPlate(data.equipment, printerId)?.id ?? "" };
    });
  const plate = findById(data.equipment, form.plateId);
  const nozzles = data.equipment.filter((equipment) => equipment.type === "nozzle" && (equipment.active !== false || equipment.id === form.nozzleId));
  const nozzle = findById(data.equipment, form.nozzleId);
  /** Material que manda no consumo (o de mais gramas), para explicar a conta. */
  const mainSpool = [...used.filaments]
    .filter((filament) => spoolEnergyPct(findById(data.spools, filament.spoolId), data.filamentTypes))
    .sort((a, b) => (Number(b.grams) || 0) - (Number(a.grams) || 0))
    .map((filament) => findById(data.spools, filament.spoolId))[0];
  // Por placas, o material conta na proporção do tempo: tira o tipo de placa do consumo final.
  const materialPct = byPlates
    ? Math.round((result.energyPct ?? 100) / ((plate?.energyPct || 100) / 100))
    : spoolEnergyPct(mainSpool, data.filamentTypes) ?? 100;
  const isDone = form.status === "concluida";

  const deductFilament = form.deductFilament !== false;
  /** Carretéis em que falta filamento para esta impressão (somando todas as placas). */
  const overStock = costOnly || !deductFilament || filamentDeducted ? [] : data.spools.filter((spool) =>
    used.filaments.reduce((sum, filament) => sum + (filament.spoolId === spool.id ? Number(filament.grams) || 0 : 0), 0) > spool.remainingGrams);

  const stockMessage = (complete: boolean) => {
    if (!complete) {
      return "Salvo.";
    }

    return deductFilament ? "Salvo e estoque atualizado." : "Salvo. Materiais descontados; filamento não.";
  };

  /** "12 peça(s) no estoque da Matriz." quando a impressão acabou de colocar peças no estoque. */
  const productionMessage = (saved: PrintDoc) => {
    if (!saved.productionMovementIds?.length) {
      return "";
    }
    const pieces = (saved.producedUnits ?? []).reduce((sum, unit) => sum + unit.quantity, 0);

    return `${pieces} peça(s) no estoque da Matriz.`;
  };

  /** @param complete true = "Imprimi!" (dá baixa no estoque) */
  const save = async (complete: boolean) => {
    if (!form.name.trim()) {
      setError("Dê um nome para a peça.");

      return;
    }

    setSaving(true);
    try {
      const body = {
        ...form,
        ...used,
        status: complete || isDone ? "concluida" : "orcamento",
        // Data de venda vazia = ainda não vendido (null limpa uma venda marcada antes).
        soldAt: form.soldAt || null,
        productId: form.productId || null,
      };
      const saved = id
        ? await api.put<PrintDoc>(`/prints/${id}`, body)
        : await api.post<PrintDoc>("/prints", body);

      setError("");
      setForm((current) => ({ ...current, status: saved.status }));
      setFilamentDeducted(saved.stockDeducted && saved.deductFilament !== false);
      setProductionRecorded(Boolean(saved.productionMovementIds?.length));
      notify(
        [stockMessage(complete), productionMessage(saved), ...(saved.warnings ?? [])].filter(Boolean).join(" "),
        saved.warnings?.length ? "warning" : "success",
      );

      // Recarrega carretéis/materiais para o "resta X g" refletir a baixa.
      const [spools, supplies] = await Promise.all([
        api.get<SpoolDoc[]>("/spools?all=true"),
        api.get<SupplyDoc[]>("/supplies"),
      ]);
      setData((current) => current && { ...current, spools, supplies });

      // Impressão nova: muda a URL para o próximo salvar editar em vez de duplicar.
      if (!id) {
        navigate(`/calcular/${saved.id}`, { replace: true });
      }
    } catch (caught) {
      setError(errorMessage(caught));
    } finally {
      setSaving(false);
    }
  };

  const costLines = result.breakdown.filter((line) => line.value > 0);

  /** Devolve a conta para o produto: custo por peça, preço, cores dos carretéis e foto. */
  const applyToProduct = () => {
    if (!costOnly) {
      return;
    }
    const colors = [...new Set(used.filaments.flatMap((filament) => {
      const spool = findById(data.spools, filament.spoolId);

      return spool && Number(filament.grams) > 0 ? [colorsOf(spool)[0]] : [];
    }))];
    const printer = findById(data.equipment, form.printerId);
    const dryer = form.dryerId ? findById(data.equipment, form.dryerId) : undefined;
    const usedPlate = findById(data.equipment, form.plateId);
    const sheetFilaments = (rows: PrintFilament[]) => rows
      .filter((filament) => Number(filament.grams) > 0)
      .map((filament) => {
        const spool = findById(data.spools, filament.spoolId);

        return {
          spoolId: spool?.id ?? filament.spoolId ?? undefined,
          label: spool ? [spool.material, spool.materialType, spool.color, spool.brand].filter(Boolean).join(" ") : filament.label || "Carretel removido",
          colors: spool ? colorsOf(spool) : undefined,
          grams: Number(filament.grams),
          pricePerGram: spool ? spoolPricePerGram(spool) : filament.pricePerGram || 0,
        };
      });
    const sheet: CostSheet = {
      calculatedAt: new Date().toISOString(),
      quantity: Number(form.quantity) || 1,
      printerId: printer?.id,
      printerName: printer?.name,
      dryerId: dryer?.id,
      dryerName: dryer?.name,
      plateId: usedPlate?.id,
      plateName: usedPlate?.name,
      plateFinish: usedPlate?.finish,
      nozzleId: nozzle?.id,
      nozzleName: nozzle?.name,
      energyPct: result.energyPct,
      printHours: Number(used.printHours) || 0,
      dryHours: dryer ? Number(form.dryHours) || 0 : 0,
      laborMinutes: Number(form.laborMinutes) || 0,
      extraCost: Number(form.extraCost) || 0,
      filaments: sheetFilaments(used.filaments),
      plates: plates.map((item) => ({ name: item.name, hours: Number(item.hours) || 0, filaments: sheetFilaments(item.filaments) })),
      supplies: form.supplies
        .filter((usedSupply) => Number(usedSupply.qty) > 0)
        .map((usedSupply) => {
          const supply = findById(data.supplies, usedSupply.supplyId);

          return {
            supplyId: supply?.id ?? usedSupply.supplyId ?? undefined,
            label: supply?.name ?? usedSupply.label ?? "Material removido",
            qty: Number(usedSupply.qty),
            unit: supply?.unit ?? usedSupply.unit ?? "un",
            unitCost: supply ? supplyUnitCost(supply) : usedSupply.unitCost || 0,
          };
        }),
      breakdown: result.breakdown.filter((line) => line.value > 0),
      totalCost: result.totalCost,
      unitCost: result.unitCost,
      filamentGrams: result.filamentGrams,
      energyKwh: result.energyKwh,
      failureRatePct: Number(data.settings.failureRatePct) || 0,
    };
    costOnly.onUse({
      name: form.name,
      unitCost: result.unitCost,
      salePrice: form.salePrice ?? "",
      colors,
      photoUrl: form.photoUrl,
      sheet,
    });
  };

  return (
    <>
      <PageHeader
        title={costOnly ? "Calcular custo do produto" : id ? form.name || "Impressão" : "Nova impressão"}
        subtitle={
          costOnly
            ? "Preencha como uma impressão do lote. Nada é gravado e o estoque não muda: o custo por peça e o preço voltam para o produto."
            : isDone
              ? deductFilament
                ? "Impressa: estoque já descontado (editar recalcula a baixa)."
                : "Impressa: materiais descontados; o filamento não saiu dos carretéis."
              : "Preencha os dados; o custo é calculado na hora."
        }
        actions={
          costOnly ? (
            <>
              <Button onClick={costOnly.onCancel}>Cancelar</Button>
              <Button variant="contained" startIcon={<CheckIcon />} onClick={applyToProduct} disabled={!result.unitCost}>
                Usar no produto
              </Button>
            </>
          ) : (
            <>
              <Button variant="outlined" disabled={saving} onClick={() => save(false)}>
                {isDone ? "Salvar alterações" : "Salvar orçamento"}
              </Button>
              {!isDone && (
                <Button variant="contained" startIcon={<CheckIcon />} disabled={saving} onClick={() => save(true)}>
                Imprimi! Dar baixa
                </Button>
              )}
            </>
          )
        }
      />
      {error && <Alert severity="error" sx={{ mb: 2 }}>{error}</Alert>}

      <Box
        sx={{
          display: "grid",
          gap: 2,
          gridTemplateColumns: { xs: "1fr", lg: "minmax(0, 1fr) 340px" },
          alignItems: "start",
        }}
      >
        <Box>
          <Section title="Peça">
            <FieldGrid>
              <TextField
                label="Nome da peça"
                value={form.name}
                onChange={(event) => setField("name", event.target.value)}
                placeholder="Ex.: Chaveiro logo"
                required
              />
              {!costOnly && (
                <TextField
                  label="Cliente (opcional)"
                  value={form.customer ?? ""}
                  onChange={(event) => setField("customer", event.target.value)}
                />
              )}
              <NumberField
                label="Peças neste lote"
                step={1}
                min={1}
                value={form.quantity}
                onChange={(value) => changeLotQuantity(Number(value) || 0)}
                helperText={byPlates ? "Peças prontas somando todas as placas" : "Quantas peças saem desta impressão"}
              />
              {!costOnly && (
                <>
                  <TextField
                    type="date"
                    label="Data do orçamento"
                    value={form.quotedAt ?? ""}
                    onChange={(event) => setField("quotedAt", event.target.value)}
                    slotProps={{ inputLabel: { shrink: true } }}
                  />
                  <TextField
                    type="date"
                    label="Data da venda"
                    value={form.soldAt ?? ""}
                    onChange={(event) => setField("soldAt", event.target.value)}
                    helperText="Deixe vazio enquanto não vender"
                    slotProps={{ inputLabel: { shrink: true } }}
                  />
                </>
              )}
            </FieldGrid>
          </Section>

          {!costOnly && (
            <ProductionSection
              products={data.products.filter((product) => !isCombo(product))}
              productId={form.productId}
              producedUnits={form.producedUnits ?? []}
              lotQuantity={Number(form.quantity) || 1}
              totalCost={result.totalCost}
              isDone={isDone}
              recorded={productionRecorded}
              onChange={(productId, producedUnits) => setForm((current) => ({ ...current, productId, producedUnits }))}
            />
          )}

          <Section title="Como quer informar o tempo e o filamento?">
            <ToggleButtonGroup
              exclusive
              size="small"
              color="primary"
              aria-label="Forma do orçamento"
              value={byPlates ? "plates" : "colors"}
              onChange={(_, mode: "plates" | "colors" | null) => mode && changeMode(mode === "plates")}
            >
              <ToggleButton value="colors">Por cores</ToggleButton>
              <ToggleButton value="plates">Por placas</ToggleButton>
            </ToggleButtonGroup>
            <Typography variant="caption" sx={{ display: "block", mt: 1, color: "text.secondary" }}>
              {byPlates
                ? "Cada placa tem o próprio tempo e filamento; o total é somado no final. Pode repetir a mesma cor em várias placas."
                : "Um tempo só para tudo e todas as cores numa lista."}
            </Typography>
          </Section>

          <Section title="Máquina e tempo">
            {!printers.length && (
              <Alert severity="warning" sx={{ mb: 2 }}>
                Cadastre uma impressora em Equipamentos para incluir energia e desgaste.
              </Alert>
            )}
            <Stack spacing={2}>
              <MachineRow>
                <TextField
                  select
                  label="Impressora"
                  value={form.printerId ?? ""}
                  onChange={(event) => changePrinter(event.target.value)}
                >
                  <MenuItem value="">Nenhuma</MenuItem>
                  {printers.map((printer) => (
                    <MenuItem key={printer.id} value={printer.id}>{printer.name}</MenuItem>
                  ))}
                </TextField>
                {byPlates ? (
                  <Typography variant="body2" sx={{ color: "text.secondary", alignSelf: "center" }}>
                    Tempo de impressão: <b>{hours(used.printHours)}</b> (soma das placas, logo abaixo)
                  </Typography>
                ) : (
                  <TimeField label="Impressão" value={form.printHours} onChange={(value) => setField("printHours", value)} />
                )}
              </MachineRow>
              <MachineRow>
                <TextField
                  select
                  label="Tipo de placa"
                  value={form.plateId ?? ""}
                  onChange={(event) => setField("plateId", event.target.value)}
                  helperText={bedPlates.length ? undefined : "Nenhuma placa para esta impressora. Cadastre em Equipamentos."}
                >
                  <MenuItem value="">Sem placa</MenuItem>
                  {bedPlates.map((item) => (
                    <MenuItem key={item.id} value={item.id}>
                      {item.name}
                      {item.finish ? ` · ${item.finish}` : ""}
                    </MenuItem>
                  ))}
                </TextField>
                <Typography variant="body2" sx={{ color: "text.secondary", alignSelf: "center" }}>
                  Consumo da impressora: <b>{materialPct}%</b>
                  {byPlates ? " (média das placas)" : mainSpool ? ` (${mainSpool.energyPct ? "carretel" : mainSpool.material})` : " (padrão)"}
                  {plate ? <> × <b>{plate.energyPct ?? 100}%</b> (placa)</> : null} = <b>{result.energyPct ?? 100}%</b>
                </Typography>
              </MachineRow>
              <MachineRow>
                <TextField
                  select
                  label="Bico"
                  value={form.nozzleId ?? ""}
                  onChange={(event) => setField("nozzleId", event.target.value)}
                  helperText={nozzles.length ? undefined : "Cadastre seus bicos em Equipamentos."}
                >
                  <MenuItem value="">Sem bico</MenuItem>
                  {nozzles.map((item) => (
                    <MenuItem key={item.id} value={item.id}>
                      {[item.name, item.nozzleSize && `${item.nozzleSize} mm`, item.nozzleMaterial].filter(Boolean).join(" · ")}
                    </MenuItem>
                  ))}
                </TextField>
                {nozzle ? (
                  <Typography variant="body2" sx={{ color: "text.secondary", alignSelf: "center" }}>
                    Desgaste do bico neste lote: <b>{money(result.breakdown.find((line) => line.key === "nozzleWear")?.value)}</b>
                  </Typography>
                ) : <Box />}
              </MachineRow>
              <MachineRow>
                <TextField
                  select
                  label="Secadora de filamento"
                  value={form.dryerId ?? ""}
                  onChange={(event) => setField("dryerId", event.target.value)}
                >
                  <MenuItem value="">Não usei</MenuItem>
                  {dryers.map((dryer) => (
                    <MenuItem key={dryer.id} value={dryer.id}>{dryer.name}</MenuItem>
                  ))}
                </TextField>
                {form.dryerId ? (
                  <TimeField label="Secagem" value={form.dryHours} onChange={(value) => setField("dryHours", value)} />
                ) : <Box />}
              </MachineRow>
              <MachineRow>
                <NumberField
                  label="Trabalho manual"
                  suffix="min"
                  value={form.laborMinutes}
                  onChange={(value) => setField("laborMinutes", Number(value) || 0)}
                  helperText="Pós-processo, montagem, pintura"
                />
                <NumberField
                  label="Outros custos"
                  suffix="R$"
                  value={form.extraCost}
                  onChange={(value) => setField("extraCost", Number(value) || 0)}
                  helperText="Frete, avulsos…"
                />
              </MachineRow>
            </Stack>
          </Section>

          <Section
            title={byPlates ? "Placas" : "Filamento usado"}
            subtitle={byPlates
              ? "O fatiador mostra o tempo e os gramas de cada placa."
              : "O fatiador (Bambu Studio, Orca, Cura) mostra os gramas por cor. Some purga/torre na cor correspondente."}
            action={byPlates ? undefined : (
              <Button size="small" startIcon={<AddIcon />} onClick={() => setField("filaments", [...form.filaments, { spoolId: "", grams: 0 }])}>
                Carretel
              </Button>
            )}
          >
            {!data.spools.length && <Alert severity="warning" sx={{ mb: 2 }}>Nenhum carretel cadastrado.</Alert>}
            {byPlates ? (
              <PlatesEditor plates={plates} spools={data.spools} onChange={(next) => setField("plates", next)} />
            ) : (
              form.filaments.map((filament, index) => (
                <FilamentRow
                  key={index}
                  filament={filament}
                  spools={data.spools}
                  onChange={(patch) => updateFilament(index, patch)}
                  onRemove={() => setField("filaments", form.filaments.filter((_, position) => position !== index))}
                />
              ))
            )}
            {byPlates && (
              <Paper variant="outlined" sx={{ p: 2, mt: 2 }}>
                <Typography variant="body2" sx={{ fontWeight: 600, mb: used.filaments.length ? 1 : 0 }}>
                  Total: {hours(used.printHours)} · {grams(result.filamentGrams)} em {plates.length} {plates.length === 1 ? "placa" : "placas"}
                </Typography>
                {used.filaments.filter((filament) => filament.spoolId || filament.label).map((filament, index) => {
                  const spool = findById(data.spools, filament.spoolId);

                  return (
                    <Stack key={index} direction="row" spacing={1} sx={{ alignItems: "center" }}>
                      <ColorSwatch item={spool ?? filament} size={12} />
                      <Typography variant="body2" sx={{ color: "text.secondary" }}>
                        {spool ? [spool.material, spool.color, spool.brand].filter(Boolean).join(" ") : filament.label}: {grams(filament.grams)}
                      </Typography>
                    </Stack>
                  );
                })}
              </Paper>
            )}
            {overStock.map((spool) => (
              <Typography key={spool.id} variant="caption" sx={{ color: "warning.main", display: "block", mt: 1 }}>
                Só restam {grams(spool.remainingGrams)} no carretel {[spool.material, spool.color].filter(Boolean).join(" ")}.
              </Typography>
            ))}
            {!costOnly && (
              <>
                <FormControlLabel
                  control={<Checkbox checked={deductFilament} onChange={(event) => setField("deductFilament", event.target.checked)} />}
                  label="Descontar filamento dos carretéis ao dar baixa"
                />
                <Typography variant="caption" sx={{ display: "block", color: isDone && deductFilament !== filamentDeducted ? "warning.main" : "text.secondary" }}>
                  {isDone && filamentDeducted && !deductFilament
                    ? "Esta impressão já descontou o filamento: ao salvar, os gramas voltam para os carretéis."
                    : isDone && !filamentDeducted && deductFilament
                      ? "Ao salvar, os gramas serão descontados dos carretéis."
                      : deductFilament
                        ? "Desmarque se você já pesou os carretéis depois desta impressão."
                        : "Os gramas entram no custo, mas não saem dos carretéis. Os outros materiais continuam sendo descontados."}
                </Typography>
              </>
            )}
          </Section>

          <Section
            title="Outros materiais"
            action={
              <Button
                size="small"
                startIcon={<AddIcon />}
                disabled={!data.supplies.length}
                onClick={() => setField("supplies", [...form.supplies, { supplyId: "", qty: 1 }])}
              >
                Material
              </Button>
            }
          >
            {!data.supplies.length && (
              <Typography variant="body2" sx={{ color: "text.secondary" }}>
                Cadastre argolas, ímãs, embalagens… em Outros materiais para usá-los aqui.
              </Typography>
            )}
            {form.supplies.map((usedSupply, index) => {
              const supply = findById(data.supplies, usedSupply.supplyId);
              const unitCost = supply ? supplyUnitCost(supply) : usedSupply.unitCost || 0;

              return (
                <LineRow key={index}>
                  <TextField
                    select
                    label="Material"
                    value={usedSupply.supplyId ?? ""}
                    onChange={(event) => updateSupply(index, { supplyId: event.target.value })}
                  >
                    <MenuItem value="">{usedSupply.label ? `${usedSupply.label} (removido)` : "Escolha…"}</MenuItem>
                    {data.supplies.map((option) => (
                      <MenuItem key={option.id} value={option.id}>
                        {option.name} — {money(supplyUnitCost(option))}/{option.unit} · resta {option.quantityRemaining}
                      </MenuItem>
                    ))}
                  </TextField>
                  <NumberField
                    label="Qtd"
                    suffix={supply?.unit || usedSupply.unit || "un"}
                    value={usedSupply.qty || ""}
                    onChange={(value) => updateSupply(index, { qty: Number(value) || 0 })}
                  />
                  <LineCost value={(Number(usedSupply.qty) || 0) * unitCost} />
                  <IconButton
                    size="small"
                    aria-label="Remover"
                    onClick={() => setField("supplies", form.supplies.filter((_, position) => position !== index))}
                  >
                    <CloseIcon fontSize="small" />
                  </IconButton>
                </LineRow>
              );
            })}
          </Section>

          <Section title="Foto da peça">
            <PhotoField value={form.photoUrl} onChange={(url) => setField("photoUrl", url)} />
          </Section>

          {!costOnly && (
            <Section title="Observações">
              <TextField
                multiline
                minRows={3}
                value={form.notes ?? ""}
                onChange={(event) => setField("notes", event.target.value)}
              />
            </Section>
          )}
        </Box>

        <Paper sx={{ p: 2.5, position: { lg: "sticky" }, top: { lg: 88 } }}>
          <Typography variant="h6" sx={{ mb: 2 }}>
            Custo
          </Typography>
          <Stack spacing={1.5}>
            {costLines.map((line) => (
              <Box key={line.key}>
                <Stack direction="row" sx={{ justifyContent: "space-between" }}>
                  <Typography variant="body2">{line.label}</Typography>
                  <Typography variant="body2" sx={{ fontWeight: 500 }}>{money(line.value)}</Typography>
                </Stack>
                <LinearProgress
                  variant="determinate"
                  value={result.totalCost ? (line.value / result.totalCost) * 100 : 0}
                  sx={{ height: 4, borderRadius: 99, mt: 0.5 }}
                />
              </Box>
            ))}
          </Stack>
          <Divider sx={{ my: 2 }} />
          <Stack direction="row" sx={{ justifyContent: "space-between", mb: 1 }}>
            <Typography variant="body2">Total do lote</Typography>
            <Typography variant="body2" sx={{ fontWeight: 600 }}>{money(result.totalCost)}</Typography>
          </Stack>
          <Stack direction="row" sx={{ justifyContent: "space-between", alignItems: "baseline" }}>
            <Typography variant="body2">Custo por peça</Typography>
            <Typography variant="h5" sx={{ color: "primary.main" }}>{money(result.unitCost)}</Typography>
          </Stack>
          <Typography variant="caption" sx={{ color: "text.secondary", display: "block", mt: 1.5 }}>
            {grams(result.filamentGrams)} de filamento · {result.energyKwh} kWh · falha {percent(data.settings.failureRatePct)}
          </Typography>
        </Paper>
      </Box>

      <Box sx={{ mt: 2 }}>
        <PricingPanel
          unitCost={result.unitCost}
          settings={data.settings}
          salePrice={form.salePrice}
          onSalePriceChange={(value) => setField("salePrice", value)}
        />
      </Box>
    </>
  );
};
