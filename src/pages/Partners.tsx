import AddIcon from "@mui/icons-material/Add";
import ArchiveOutlinedIcon from "@mui/icons-material/ArchiveOutlined";
import DeleteOutlineIcon from "@mui/icons-material/DeleteOutlined";
import EditOutlinedIcon from "@mui/icons-material/EditOutlined";
import UnarchiveOutlinedIcon from "@mui/icons-material/UnarchiveOutlined";
import {
  Alert,
  Button,
  Chip,
  FormControlLabel,
  Paper,
  Switch,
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
import { addressLine } from "../lib/displays";
import type { DisplayDoc, PartnerAddress, PartnerDoc } from "../lib/types";

const ADDRESS_FIELDS: (keyof PartnerAddress)[] = ["zipCode", "street", "number", "complement", "district", "city", "state"];

const FIELDS: FieldDef[] = [
  { name: "name", label: "Nome do parceiro", required: true, full: true, placeholder: "Ex.: Papelaria Central" },
  { name: "contactName", label: "Pessoa de contato" },
  { name: "phone", label: "Telefone / WhatsApp" },
  { name: "email", label: "E-mail" },
  { name: "document", label: "CPF ou CNPJ" },
  {
    name: "storeSharePct",
    label: "Parte do parceiro na consignação",
    type: "number",
    suffix: "%",
    full: true,
    help: "Quanto do preço de venda fica com ele. Ex.: 30% num chaveiro de R$ 8 = repasse de R$ 5,60 por peça. Não vale para a Matriz.",
  },
  { name: "zipCode", label: "CEP" },
  { name: "street", label: "Rua" },
  { name: "number", label: "Número" },
  { name: "complement", label: "Complemento" },
  { name: "district", label: "Bairro" },
  { name: "city", label: "Cidade" },
  { name: "state", label: "UF", placeholder: "RS" },
  { name: "notes", label: "Observações", type: "textarea", full: true },
];

/** O formulário é plano; o endereço vai agrupado para a API. */
const toForm = (partner: PartnerDoc): FormValues => ({ ...partner, ...partner.address });
const fromForm = (values: FormValues) => ({
  name: values.name,
  contactName: values.contactName,
  phone: values.phone,
  email: values.email,
  document: values.document,
  storeSharePct: values.storeSharePct === "" || values.storeSharePct === undefined ? 30 : Number(values.storeSharePct),
  notes: values.notes,
  address: Object.fromEntries(ADDRESS_FIELDS.map((field) => [field, values[field] ?? ""])),
});

const BLANK: FormValues = { name: "", storeSharePct: 30, address: {} };

/** Parceiros (/parceiros): quem cuida dos expositores. A Matriz é a própria loja. */
export const Partners = () => {
  const [showArchived, setShowArchived] = useState(false);
  const { items, loading, error, reload } = useResource<PartnerDoc>(`/partners${showArchived ? "?all=true" : ""}`);
  const { items: displays } = useResource<DisplayDoc>("/displays");
  const { confirm, notify } = useFeedback();
  const [editing, setEditing] = useState<FormValues | null>(null);

  const displaysOf = (partner: PartnerDoc) => displays.filter((display) => display.partnerId === partner.id);

  const save = async (values: FormValues) => {
    if (values.id) {
      await api.put(`/partners/${values.id}`, fromForm(values));
    } else {
      await api.post("/partners", fromForm(values));
    }
    reload();
  };

  const run = async (action: () => Promise<unknown>, message: string) => {
    try {
      await action();
      notify(message);
      reload();
    } catch (caught) {
      notify(errorMessage(caught), "error");
    }
  };

  const remove = async (partner: PartnerDoc) => {
    const confirmed = await confirm({
      title: `Excluir ${partner.name}?`,
      message: "Só dá para excluir parceiro que nunca teve expositor. Com histórico, use Arquivar.",
      confirmLabel: "Excluir",
      danger: true,
    });
    if (confirmed) {
      await run(() => api.delete(`/partners/${partner.id}`), `${partner.name} excluído.`);
    }
  };

  return (
    <>
      <PageHeader
        title="Parceiros"
        subtitle="Quem cuida dos expositores. A Matriz é a própria loja: o que vende nos expositores dela é venda direta."
        actions={
          <>
            <FormControlLabel
              control={<Switch checked={showArchived} onChange={(event) => setShowArchived(event.target.checked)} />}
              label="Mostrar arquivados"
            />
            <Button variant="contained" startIcon={<AddIcon />} onClick={() => setEditing(BLANK)}>
              Novo parceiro
            </Button>
          </>
        }
      />

      {error && <Alert severity="error" sx={{ mb: 2 }}>{error}</Alert>}
      {loading && <Loading />}
      {!loading && !items.length && <EmptyState>Nenhum parceiro cadastrado.</EmptyState>}

      {items.length > 0 && (
        <TableContainer component={Paper}>
          <Table size="small">
            <TableHead>
              <TableRow>
                <TableCell>Parceiro</TableCell>
                <TableCell>Contato</TableCell>
                <TableCell>Endereço</TableCell>
                <TableCell align="right">Parte dele</TableCell>
                <TableCell align="right">Expositores</TableCell>
                <TableCell align="right">Peças</TableCell>
                <TableCell />
              </TableRow>
            </TableHead>
            <TableBody>
              {items.map((partner) => {
                const own = displaysOf(partner);

                return (
                  <TableRow key={partner.id} hover sx={partner.archived ? { opacity: 0.6 } : undefined}>
                    <TableCell sx={{ fontWeight: 500 }}>
                      {partner.name}
                      {partner.own && <Chip size="small" label="Própria" color="primary" variant="outlined" sx={{ ml: 1 }} />}
                      {partner.archived && <Chip size="small" label="Arquivado" sx={{ ml: 1 }} />}
                    </TableCell>
                    <TableCell>
                      {partner.contactName || "—"}
                      {partner.phone && (
                        <Typography variant="caption" sx={{ display: "block", color: "text.secondary" }}>{partner.phone}</Typography>
                      )}
                    </TableCell>
                    <TableCell>{addressLine(partner.address) || "—"}</TableCell>
                    <TableCell align="right">{partner.own ? "—" : `${partner.storeSharePct ?? 30}%`}</TableCell>
                    <TableCell align="right">{own.length ? own.map((display) => display.name).join(", ") : "—"}</TableCell>
                    <TableCell align="right">{own.reduce((sum, display) => sum + display.pieces, 0)}</TableCell>
                    <TableCell align="right">
                      <RowActions
                        actions={[
                          { label: "Editar", icon: <EditOutlinedIcon fontSize="small" />, onClick: () => setEditing(toForm(partner)) },
                          ...(partner.own
                            ? []
                            : [
                              partner.archived
                                ? {
                                  label: "Desarquivar",
                                  icon: <UnarchiveOutlinedIcon fontSize="small" />,
                                  onClick: () => run(() => api.put(`/partners/${partner.id}`, { archived: false }), `${partner.name} voltou para a lista.`),
                                }
                                : {
                                  label: "Arquivar",
                                  icon: <ArchiveOutlinedIcon fontSize="small" />,
                                  onClick: () => run(() => api.put(`/partners/${partner.id}`, { archived: true }), `${partner.name} arquivado.`),
                                },
                              { label: "Excluir", icon: <DeleteOutlineIcon fontSize="small" />, danger: true, onClick: () => remove(partner) },
                            ]),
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

      {editing && (
        <FormDialog
          title={editing.id ? `Editar ${editing.name}` : "Novo parceiro"}
          fields={FIELDS}
          initial={editing}
          onSubmit={save}
          onClose={() => setEditing(null)}
        />
      )}
    </>
  );
};
