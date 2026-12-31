import AddIcon from "@mui/icons-material/Add";
import DeleteOutlineIcon from "@mui/icons-material/DeleteOutlined";
import EditOutlinedIcon from "@mui/icons-material/EditOutlined";
import {
  Alert,
  Box,
  Button,
  Chip,
  Stack,
  Table,
  TableBody,
  TableCell,
  TableContainer,
  TableHead,
  TableRow,
  Typography,
} from "@mui/material";
import { useMemo, useState } from "react";
import { api } from "../api";
import { EmptyState, Section } from "../components/common";
import { useFeedback } from "../components/FeedbackProvider";
import { FilterBar } from "../components/FilterBar";
import { FormDialog, type FieldDef, type FormValues } from "../components/FormDialog";
import { PaidOffChip, PaybackBar } from "../components/Payback";
import { PageHeader } from "../components/PageHeader";
import { Photo, PhotoField } from "../components/Photo";
import { RowActions } from "../components/RowActions";
import { matches, uniqueSorted, useFilters } from "../hooks/useFilters";
import { useResource } from "../hooks/useResource";
import { equipmentHourlyCost } from "../lib/calc";
import { date, decimal, money, today } from "../lib/format";
import type { EquipmentDoc, EquipmentType } from "../lib/types";

const PLACEHOLDERS: Record<EquipmentType, string> = {
  printer: "Ex.: Bambu Lab A1",
  dryer: "Ex.: Sunlu S2",
  plate: "Ex.: PEI texturizada",
  nozzle: "Ex.: Bico 0.4 aço endurecido",
};

const NOZZLE_MATERIALS = ["Aço inoxidável", "Aço endurecido", "Latão", "Carbeto de tungstênio"];

const NOZZLE_SIZES = [
  { value: "0.2", label: "0.2 mm" },
  { value: "0.4", label: "0.4 mm" },
];

/** Só impressora tem "manutenção por hora"; placa tem acabamento e ajuste de consumo em vez de watts. */
const fieldsFor = (type: EquipmentType, printers: EquipmentDoc[]): FieldDef[] => [
  {
    name: "name",
    label: "Nome / modelo",
    required: true,
    full: true,
    placeholder: PLACEHOLDERS[type],
  },
  { name: "brand", label: "Marca" },
  ...(type === "plate"
    ? [
      {
        name: "printerId",
        label: "Impressora",
        type: "select",
        options: [{ value: "", label: "Todas" }, ...printers.map((printer) => ({ value: printer.id, label: printer.name }))],
        help: "No orçamento, a placa só aparece para esta impressora.",
      },
      { name: "finish", label: "Acabamento na peça", placeholder: "Ex.: estrelas, fibra de carbono, texturizada" },
    ] satisfies FieldDef[]
    : []),
  ...(type === "nozzle"
    ? [
      { name: "nozzleSize", label: "Diâmetro", type: "select", options: NOZZLE_SIZES, required: true },
      { name: "nozzleMaterial", label: "Material", type: "select", options: NOZZLE_MATERIALS },
      { name: "nozzleFit", label: "Encaixe" },
    ] satisfies FieldDef[]
    : []),
  { name: "price", label: "Valor pago", type: "number", suffix: "R$", required: true },
  {
    name: "lifespanHours",
    label: "Vida útil estimada",
    type: "number",
    suffix: "h",
    help: type === "plate"
      ? "Horas de impressão até precisar trocar (PEI: 1.000–3.000 h)."
      : type === "nozzle"
        ? "Horas de impressão até trocar. 1.000 h é só um ponto de partida: ajuste pelo seu uso."
        : "Horas de uso até precisar trocar. Impressoras: 3.000–8.000 h.",
  },
  ...(type === "plate"
    ? [{
      name: "energyPct",
      label: "Consumo da impressora com ela",
      type: "number",
      suffix: "%",
      help: "100% = normal. Placa fria (mesa mais fria) gasta menos: uns 70%.",
    } satisfies FieldDef]
    : type === "nozzle" ? [] : [{
      name: "powerWatts",
      label: "Consumo médio",
      type: "number",
      suffix: "W",
      help: "Média real durante o uso, não a potência da fonte.",
    } satisfies FieldDef]),
  ...(type === "printer"
    ? [{ name: "maintenancePerHour", label: "Manutenção", type: "number", suffix: "R$/h", help: "Correias, lubrificação… por hora. Bico e placa não: têm cadastro próprio." } satisfies FieldDef]
    : []),
  { name: "purchaseDate", label: "Data da compra", type: "date" },
  {
    name: "hoursBeforeApp",
    label: type === "dryer" ? "Horas de secagem antes do app" : "Horas de impressão antes do app",
    type: "number",
    suffix: "h",
    help: "Uso de antes de registrar as impressões aqui. Entra no quanto já se pagou.",
  },
  { name: "active", label: "Em uso", type: "switch" },
  ...(type === "plate" || type === "nozzle"
    ? [{ name: "isDefault", label: type === "plate" ? "Placa padrão desta impressora (vem escolhida ao calcular)" : "Bico padrão (vem escolhido ao calcular)", type: "switch" } satisfies FieldDef]
    : []),
  { name: "paidOff", label: "Marcar como pago à mão", type: "switch", help: "A etiqueta liga sozinha quando o desgaste cobrado nas peças cobre o valor." },
  {
    name: "photoUrl",
    label: "Foto",
    full: true,
    render: (values, setValue) => (
      <PhotoField value={values.photoUrl} onChange={(url) => setValue("photoUrl", url)} />
    ),
  },
  { name: "notes", label: "Observações", type: "textarea", full: true },
];

const LIFESPAN: Record<EquipmentType, number> = { printer: 5000, dryer: 3000, plate: 1500, nozzle: 1000 };

const blankFor = (type: EquipmentType): FormValues => ({
  type,
  name: "",
  price: "",
  lifespanHours: LIFESPAN[type],
  powerWatts: type === "printer" ? 120 : type === "dryer" ? 50 : 0,
  energyPct: 100,
  ...(type === "nozzle" && { nozzleSize: "0.4", nozzleMaterial: NOZZLE_MATERIALS[0], nozzleFit: "Bambu Lab A1" }),
  maintenancePerHour: 0,
  hoursBeforeApp: 0,
  purchaseDate: today(),
  active: true,
  isDefault: false,
  paidOff: false,
});

const TYPE_OPTIONS = [
  { value: "printer", label: "Impressoras" },
  { value: "plate", label: "Placas" },
  { value: "nozzle", label: "Bicos" },
  { value: "dryer", label: "Secadoras" },
];

const TYPE_NAMES: Record<EquipmentType, string> = { printer: "impressora", dryer: "secadora", plate: "placa", nozzle: "bico" };

const STATUS_OPTIONS = [
  { value: "active", label: "Em uso" },
  { value: "inactive", label: "Inativos" },
];

const SECTIONS: { type: EquipmentType; title: string; subtitle: string }[] = [
  { type: "printer", title: "Impressoras", subtitle: "Depreciação + energia + manutenção por hora de impressão." },
  {
    type: "plate",
    title: "Placas de impressão",
    subtitle: "Desgaste por hora de impressão. O consumo da placa ajusta a energia da impressora (placa fria gasta menos).",
  },
  {
    type: "nozzle",
    title: "Bicos",
    subtitle: "Cada orçamento cobra uma pequena parte do valor por hora de impressão, até o bico se pagar.",
  },
  { type: "dryer", title: "Secadoras de filamento", subtitle: "Depreciação + energia por hora de secagem." },
];

export const Equipment = () => {
  const { items, loading, error, reload } = useResource<EquipmentDoc>("/equipment");
  const { confirm } = useFeedback();
  const [editing, setEditing] = useState<FormValues | null>(null);
  const [filters, setFilters] = useFilters(
    { search: "", type: "", brand: "", status: "" },
    "filtros-equipamentos",
  );

  const printers = items.filter((item) => item.type === "printer");

  const visible = useMemo(
    () =>
      items.filter(
        (equipment) =>
          matches([equipment.name, equipment.brand, equipment.notes].join(" "), filters.search) &&
          (!filters.type || equipment.type === filters.type) &&
          (!filters.brand || equipment.brand === filters.brand) &&
          (!filters.status || (filters.status === "active") === (equipment.active !== false)),
      ),
    [items, filters],
  );

  const save = async (values: FormValues) => {
    if (values.id) {
      await api.put(`/equipment/${values.id}`, values);
    } else {
      await api.post("/equipment", values);
    }
    await reload();
  };

  const remove = async (equipment: EquipmentDoc) => {
    const confirmed = await confirm({
      title: `Excluir "${equipment.name}"?`,
      confirmLabel: "Excluir",
      danger: true,
    });

    if (confirmed) {
      await api.delete(`/equipment/${equipment.id}`);
      await reload();
    }
  };

  return (
    <>
      <PageHeader
        title="Equipamentos"
        subtitle="O valor de cada equipamento é diluído pelas horas de uso e somado ao custo de cada peça."
      />
      <FilterBar
        search={filters.search}
        onSearch={(search) => setFilters({ search })}
        placeholder="Buscar equipamento…"
        selects={[
          { key: "type", label: "Tipo", value: filters.type, options: TYPE_OPTIONS },
          { key: "brand", label: "Marca", value: filters.brand, options: uniqueSorted(items.map((equipment) => equipment.brand)) },
          { key: "status", label: "Situação", value: filters.status, options: STATUS_OPTIONS },
        ]}
        onSelect={(key, value) => setFilters({ [key]: value })}
        onClear={() => setFilters(null)}
        count={visible.length}
        total={items.length}
      />
      {error && <Alert severity="error" sx={{ mb: 2 }}>{error}</Alert>}

      {SECTIONS.filter((section) => !filters.type || filters.type === section.type).map((section) => {
        const list = visible.filter((equipment) => equipment.type === section.type);

        return (
          <Section
            key={section.type}
            title={section.title}
            subtitle={section.subtitle}
            action={
              <Button size="small" startIcon={<AddIcon />} onClick={() => setEditing(blankFor(section.type))}>
                Adicionar
              </Button>
            }
          >
            {!loading && !list.length && (
              <EmptyState>
                {items.some((equipment) => equipment.type === section.type) ? "Nenhum com esses filtros." : "Nada cadastrado."}
              </EmptyState>
            )}
            {list.length > 0 && (
              <TableContainer>
                <Table size="small">
                  <TableHead>
                    <TableRow>
                      <TableCell>Equipamento</TableCell>
                      <TableCell align="right">Valor</TableCell>
                      <TableCell align="right">Vida útil</TableCell>
                      <TableCell align="right">Consumo</TableCell>
                      <TableCell align="right">Custo/h</TableCell>
                      <TableCell title="Desgaste já cobrado nas peças das impressões concluídas">Já se pagou</TableCell>
                      <TableCell />
                    </TableRow>
                  </TableHead>
                  <TableBody>
                    {list.map((equipment) => {
                      const hourlyCost = equipmentHourlyCost(equipment);

                      return (
                        <TableRow key={equipment.id} sx={{ opacity: equipment.active === false ? 0.55 : 1 }}>
                          <TableCell>
                            <Stack direction="row" spacing={1.5} sx={{ alignItems: "center" }}>
                              <Photo url={equipment.photoUrl} alt={equipment.name} />
                              <Box>
                                <Typography variant="body2" sx={{ fontWeight: 500 }}>
                                  {equipment.name}
                                </Typography>
                                <Typography variant="caption" sx={{ color: "text.secondary" }}>
                                  {[equipment.type === "plate" && (printers.find((printer) => printer.id === equipment.printerId)?.name ?? "Todas as impressoras"), equipment.nozzleSize && `${equipment.nozzleSize} mm`, equipment.nozzleMaterial, equipment.nozzleFit && `Encaixe ${equipment.nozzleFit}`, equipment.finish && `Acabamento: ${equipment.finish}`, equipment.brand, equipment.purchaseDate && `${equipment.type === "nozzle" ? "Comprado" : "Comprada"} em ${date(equipment.purchaseDate)}`]
                                    .filter(Boolean)
                                    .join(" · ")}
                                </Typography>
                              </Box>
                              {equipment.active === false && <Chip label="inativo" size="small" />}
                              {equipment.isDefault && <Chip label="padrão" size="small" color="primary" variant="outlined" />}
                              <PaidOffChip item={equipment} />
                            </Stack>
                          </TableCell>
                          <TableCell align="right">{money(equipment.price)}</TableCell>
                          <TableCell align="right">{equipment.lifespanHours} h</TableCell>
                          <TableCell align="right">
                            {equipment.type === "nozzle" ? "—" : equipment.type === "plate" ? `${equipment.energyPct ?? 100}%` : `${equipment.powerWatts} W`}
                          </TableCell>
                          <TableCell align="right">{money(hourlyCost.depreciation + hourlyCost.maintenance)}</TableCell>
                          <TableCell>
                            <PaybackBar
                              payback={equipment.payback}
                              usedLabel={(hours) => `${decimal(hours)} de ${decimal(equipment.lifespanHours)} h de uso`}
                            />
                          </TableCell>
                          <TableCell align="right">
                            <RowActions
                              actions={[
                                { label: "Editar", icon: <EditOutlinedIcon fontSize="small" />, onClick: () => setEditing(equipment) },
                                { label: "Excluir", icon: <DeleteOutlineIcon fontSize="small" />, danger: true, onClick: () => remove(equipment) },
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
          </Section>
        );
      })}

      {editing && (
        <FormDialog
          title={`${editing.id ? "Editar" : editing.type === "nozzle" ? "Novo" : "Nova"} ${TYPE_NAMES[editing.type as EquipmentType]}`}
          fields={fieldsFor(editing.type, printers)}
          initial={editing}
          onSubmit={save}
          onClose={() => setEditing(null)}
        >
          {(values) => {
            const hourlyCost = equipmentHourlyCost(values);

            return values.price > 0 && values.lifespanHours > 0 ? (
              <Alert severity="info" icon={false} sx={{ mt: 2 }}>
                Depreciação: <b>{money(hourlyCost.depreciation)}/h</b>
                {values.type === "nozzle" ? null : values.type === "plate" ? (
                  <> · Energia da impressora: <b>{Number(values.energyPct) || 100}%</b></>
                ) : (
                  <> · Energia: <b>{hourlyCost.energyKwh.toFixed(3)} kWh/h</b></>
                )}
              </Alert>
            ) : null;
          }}
        </FormDialog>
      )}
    </>
  );
};
