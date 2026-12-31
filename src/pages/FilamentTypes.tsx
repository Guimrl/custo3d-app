import AddIcon from "@mui/icons-material/Add";
import DeleteOutlineIcon from "@mui/icons-material/DeleteOutlined";
import EditOutlinedIcon from "@mui/icons-material/EditOutlined";
import {
  Alert,
  Button,
  Paper,
  Table,
  TableBody,
  TableCell,
  TableContainer,
  TableHead,
  TableRow,
  Typography,
} from "@mui/material";
import { useState } from "react";
import { api, errorMessage } from "../api";
import { EmptyState, Loading } from "../components/common";
import { useFeedback } from "../components/FeedbackProvider";
import { FormDialog, type FieldDef, type FormValues } from "../components/FormDialog";
import { PageHeader } from "../components/PageHeader";
import { RowActions } from "../components/RowActions";
import { useResource } from "../hooks/useResource";
import type { FilamentTypeDoc } from "../lib/types";

const FIELDS: FieldDef[] = [
  { name: "name", label: "Material", required: true, placeholder: "Ex.: PETG" },
  {
    name: "energyPct",
    label: "Consumo da impressora",
    type: "number",
    suffix: "%",
    required: true,
    help: "Em relação ao consumo cadastrado na impressora. PLA = 100%; mesa e bico mais quentes gastam mais.",
  },
  { name: "nozzleTemp", label: "Temperatura do bico", type: "number", suffix: "°C" },
  { name: "bedTemp", label: "Temperatura da mesa", type: "number", suffix: "°C" },
  { name: "notes", label: "Observações", type: "textarea", full: true },
];

const temp = (value?: number | null) => (value ? `${value} °C` : "—");

/**
 * Tipos de filamento (/tipos-de-filamento): o consumo da impressora com cada
 * material, em %. O carretel pode ter um valor próprio; na conta vale o do
 * filamento com mais gramas.
 */
export const FilamentTypes = () => {
  const { items, loading, error, reload } = useResource<FilamentTypeDoc>("/filament-types");
  const { confirm, notify } = useFeedback();
  const [editing, setEditing] = useState<FormValues | null>(null);

  const save = async (values: FormValues) => {
    const body = { name: values.name, energyPct: values.energyPct, nozzleTemp: values.nozzleTemp, bedTemp: values.bedTemp, notes: values.notes };
    if (values.id) {
      await api.put(`/filament-types/${values.id}`, body);
    } else {
      await api.post("/filament-types", body);
    }
    reload();
  };

  const remove = async (type: FilamentTypeDoc) => {
    const confirmed = await confirm({
      title: `Excluir ${type.name}?`,
      message: "Carretéis desse material passam a contar 100% de consumo, a não ser que tenham um valor próprio.",
      confirmLabel: "Excluir",
      danger: true,
    });
    if (!confirmed) {
      return;
    }
    try {
      await api.delete(`/filament-types/${type.id}`);
      reload();
    } catch (caught) {
      notify(errorMessage(caught), "error");
    }
  };

  return (
    <>
      <PageHeader
        title="Tipos de filamento"
        subtitle="Quanto a impressora consome com cada material. Os valores iniciais são estimativas: ajuste com uma tomada medidora."
        actions={
          <Button variant="contained" startIcon={<AddIcon />} onClick={() => setEditing({ name: "", energyPct: 100, nozzleTemp: "", bedTemp: "", notes: "" })}>
            Novo tipo
          </Button>
        }
      />
      {error && <Alert severity="error" sx={{ mb: 2 }}>{error}</Alert>}
      {loading && <Loading />}
      {!loading && !items.length && <EmptyState>Nenhum tipo cadastrado.</EmptyState>}
      {items.length > 0 && (
        <TableContainer component={Paper}>
          <Table size="small">
            <TableHead>
              <TableRow>
                <TableCell>Material</TableCell>
                <TableCell align="right">Consumo</TableCell>
                <TableCell align="right">Bico</TableCell>
                <TableCell align="right">Mesa</TableCell>
                <TableCell />
              </TableRow>
            </TableHead>
            <TableBody>
              {items.map((type) => (
                <TableRow key={type.id}>
                  <TableCell>
                    <Typography variant="body2" sx={{ fontWeight: 500 }}>{type.name}</Typography>
                    {type.notes && <Typography variant="caption" sx={{ color: "text.secondary" }}>{type.notes}</Typography>}
                  </TableCell>
                  <TableCell align="right">{type.energyPct}%</TableCell>
                  <TableCell align="right">{temp(type.nozzleTemp)}</TableCell>
                  <TableCell align="right">{temp(type.bedTemp)}</TableCell>
                  <TableCell align="right">
                    <RowActions
                      actions={[
                        {
                          label: "Editar",
                          icon: <EditOutlinedIcon fontSize="small" />,
                          onClick: () => setEditing({ ...type, nozzleTemp: type.nozzleTemp ?? "", bedTemp: type.bedTemp ?? "", notes: type.notes ?? "" }),
                        },
                        { label: "Excluir", icon: <DeleteOutlineIcon fontSize="small" />, danger: true, onClick: () => remove(type) },
                      ]}
                    />
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </TableContainer>
      )}
      {editing && (
        <FormDialog
          title={editing.id ? `Editar ${editing.name}` : "Novo tipo de filamento"}
          fields={FIELDS}
          initial={editing}
          onSubmit={save}
          onClose={() => setEditing(null)}
        />
      )}
    </>
  );
};
