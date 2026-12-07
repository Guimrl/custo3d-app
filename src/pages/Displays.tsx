import AddIcon from "@mui/icons-material/Add";
import ChecklistOutlinedIcon from "@mui/icons-material/ChecklistOutlined";
import DeleteOutlineIcon from "@mui/icons-material/DeleteOutlined";
import EditOutlinedIcon from "@mui/icons-material/EditOutlined";
import HistoryOutlinedIcon from "@mui/icons-material/HistoryOutlined";
import HandshakeOutlinedIcon from "@mui/icons-material/HandshakeOutlined";
import SwapHorizOutlinedIcon from "@mui/icons-material/SwapHorizOutlined";
import SyncAltOutlinedIcon from "@mui/icons-material/SyncAltOutlined";
import {
  Alert,
  Box,
  Button,
  Chip,
  Paper,
  Stack,
  Typography,
} from "@mui/material";
import { useEffect, useMemo, useState } from "react";
import { api, errorMessage } from "../api";
import { EmptyState, FieldGrid, Kpi, Loading } from "../components/common";
import { AssignDialog, CountDialog, DisplayStockDialog, HistoryDialog, TransferDialog } from "../components/DisplayDialogs";
import { useFeedback } from "../components/FeedbackProvider";
import { FormDialog, type FieldDef, type FormValues } from "../components/FormDialog";
import { PageHeader } from "../components/PageHeader";
import { Photo } from "../components/Photo";
import { RowActions } from "../components/RowActions";
import { useResource } from "../hooks/useResource";
import { date, money } from "../lib/format";
import { isCombo } from "../lib/products";
import { balancesAt } from "../lib/sales";
import type { DisplayDoc, LocationDoc, PartnerDoc, ProductDoc, Settings, StockBalance } from "../lib/types";

type DialogState =
  | { kind: "form"; values: FormValues }
  | { kind: "stock" | "transfer" | "count" | "assign" | "history"; display: DisplayDoc; then?: "assign" };

/** Expositores (/expositores): onde cada um está, o que tem dentro e as operações do dia a dia. */
export const Displays = () => {
  const { items, loading, error, reload } = useResource<DisplayDoc>("/displays");
  const { items: partners } = useResource<PartnerDoc>("/partners");
  const { items: products } = useResource<ProductDoc>("/products");
  const { items: balances, reload: reloadBalances } = useResource<StockBalance>("/stock");
  const { items: locations } = useResource<LocationDoc>("/locations");
  const [settings, setSettings] = useState<Partial<Settings>>({});
  const { confirm, notify } = useFeedback();
  const [dialog, setDialog] = useState<DialogState | null>(null);

  useEffect(() => {
    api.get<Settings>("/settings").then(setSettings).catch(() => setSettings({}));
  }, []);

  const matrix = useMemo(() => balancesAt(balances, locations.find((location) => location.main)?.id), [balances, locations]);
  // Combo não vai ao expositor por enquanto: coloque as peças de cada item.
  const activeProducts = products.filter((product) => !product.archived && !isCombo(product));
  const pieces = items.reduce((sum, display) => sum + display.pieces, 0);
  const saleValue = items.reduce((sum, display) => sum + display.saleValue, 0);
  const costValue = items.reduce((sum, display) => sum + display.costValue, 0);

  const fields: FieldDef[] = [
    { name: "name", label: "Nome do expositor", required: true, full: true, placeholder: "Ex.: Expositor azul" },
    ...(dialog?.kind === "form" && !dialog.values.id
      ? [{
        name: "partnerId",
        label: "Fica com",
        type: "select" as const,
        full: true,
        options: partners.map((partner) => ({ value: partner.id, label: partner.own ? `${partner.name} (própria)` : partner.name })),
        help: "Depois, use \"Mudar de parceiro\" para levar o expositor a outro lugar.",
      }]
      : []),
    { name: "notes", label: "Observações", type: "textarea", full: true },
  ];

  const refresh = () => {
    reload();
    reloadBalances();
  };
  const done = () => {
    setDialog(null);
    refresh();
  };

  const save = async (values: FormValues) => {
    if (values.id) {
      await api.put(`/displays/${values.id}`, { name: values.name, notes: values.notes });
    } else {
      await api.post("/displays", { name: values.name, partnerId: values.partnerId, notes: values.notes });
    }
    refresh();
  };

  const remove = async (display: DisplayDoc) => {
    const confirmed = await confirm({
      title: `Excluir ${display.name}?`,
      message: "Sem histórico, o expositor é excluído. Com histórico, ele é arquivado (só se estiver vazio).",
      confirmLabel: "Excluir",
      danger: true,
    });
    if (!confirmed) {
      return;
    }
    try {
      const result = (await api.delete(`/displays/${display.id}`)) as unknown as { archived?: boolean } | null;
      notify(result?.archived ? `${display.name} arquivado.` : `${display.name} excluído.`);
      refresh();
    } catch (caught) {
      notify(errorMessage(caught), "error");
    }
  };

  /** Depois de contar para mudar de parceiro, volta para a mudança com os dados novos. */
  const afterCount = async (display: DisplayDoc, then?: "assign") => {
    refresh();
    if (then !== "assign") {
      setDialog(null);

      return;
    }
    const fresh = (await api.get<DisplayDoc[]>("/displays")).find((item) => item.id === display.id);
    setDialog(fresh ? { kind: "assign", display: fresh } : null);
  };

  return (
    <>
      <PageHeader
        title="Expositores"
        subtitle="Cada expositor tem o próprio estoque e fica com um parceiro. Na contagem, o que faltou vira venda."
        actions={
          <Button
            variant="contained"
            startIcon={<AddIcon />}
            onClick={() => setDialog({ kind: "form", values: { name: "", partnerId: partners.find((partner) => partner.own)?.id ?? "", notes: "" } })}
          >
            Novo expositor
          </Button>
        }
      />

      {error && <Alert severity="error" sx={{ mb: 2 }}>{error}</Alert>}
      {loading && <Loading />}
      {!loading && !items.length && (
        <EmptyState>Nenhum expositor ainda. Cadastre um, coloque as peças e, depois da feira ou da visita, faça a contagem.</EmptyState>
      )}

      {items.length > 0 && (
        <>
          <Box sx={{ mb: 2 }}>
            <FieldGrid minWidth={200}>
              <Kpi label="Peças nos expositores" value={String(pieces)} detail={`${items.length} expositor(es)`} />
              <Kpi label="Valor a preço de venda" value={money(saleValue)} detail={`Custo ${money(costValue)}`} />
            </FieldGrid>
          </Box>

          <FieldGrid minWidth={320}>
            {items.map((display) => (
              <Paper key={display.id} sx={{ p: 2, display: "flex", flexDirection: "column", gap: 1.5 }}>
                <Stack direction="row" spacing={1.5} sx={{ alignItems: "flex-start" }}>
                  {display.photoUrl && <Photo url={display.photoUrl} alt={display.name} size={56} />}
                  <Box sx={{ flex: 1, minWidth: 0 }}>
                    <Typography variant="h6">{display.name}</Typography>
                    <Stack direction="row" spacing={1} sx={{ mt: 0.5, alignItems: "center", flexWrap: "wrap", rowGap: 0.5 }}>
                      <Chip size="small" label={display.partnerName} color={display.partnerOwn ? "primary" : "default"} variant="outlined" />
                      <Typography variant="caption" sx={{ color: "text.secondary" }}>
                        {display.lastCountAt ? `Contado em ${date(display.lastCountAt)}` : "Nunca contado"}
                      </Typography>
                    </Stack>
                  </Box>
                  <RowActions
                    actions={[
                      { label: "Transferir peças", icon: <SyncAltOutlinedIcon fontSize="small" />, onClick: () => setDialog({ kind: "transfer", display }) },
                      { label: "Mudar de parceiro", icon: <HandshakeOutlinedIcon fontSize="small" />, onClick: () => setDialog({ kind: "assign", display }) },
                      { label: "Histórico", icon: <HistoryOutlinedIcon fontSize="small" />, onClick: () => setDialog({ kind: "history", display }) },
                      { label: "Editar", icon: <EditOutlinedIcon fontSize="small" />, onClick: () => setDialog({ kind: "form", values: { id: display.id, name: display.name, notes: display.notes ?? "" } }) },
                      { label: "Excluir", icon: <DeleteOutlineIcon fontSize="small" />, danger: true, onClick: () => remove(display) },
                    ]}
                  />
                </Stack>

                <Box sx={{ flex: 1 }}>
                  {display.stock.length ? (
                    <Stack spacing={0.5}>
                      {display.stock.map((line) => (
                        <Stack key={line.variantId} direction="row" sx={{ justifyContent: "space-between" }}>
                          <Typography variant="body2" noWrap>
                            {line.productName} <Box component="span" sx={{ color: "text.secondary" }}>{line.variantName}</Box>
                          </Typography>
                          <Typography variant="body2" sx={{ fontWeight: 500, ml: 1 }}>{line.quantity}</Typography>
                        </Stack>
                      ))}
                    </Stack>
                  ) : (
                    <Typography variant="body2" sx={{ color: "text.secondary" }}>Vazio.</Typography>
                  )}
                </Box>

                <Typography variant="caption" sx={{ color: "text.secondary" }}>
                  {display.pieces} peça(s) · {money(display.saleValue)} a preço de venda
                </Typography>
                <Stack direction="row" spacing={1}>
                  <Button size="small" variant="contained" startIcon={<ChecklistOutlinedIcon />} disabled={!display.pieces} onClick={() => setDialog({ kind: "count", display })}>
                    Contar
                  </Button>
                  <Button size="small" variant="outlined" startIcon={<SwapHorizOutlinedIcon />} onClick={() => setDialog({ kind: "stock", display })}>
                    Abastecer / trocar
                  </Button>
                </Stack>
              </Paper>
            ))}
          </FieldGrid>
        </>
      )}

      {dialog?.kind === "form" && (
        <FormDialog
          title={dialog.values.id ? `Editar ${dialog.values.name}` : "Novo expositor"}
          fields={fields}
          initial={dialog.values}
          onSubmit={save}
          onClose={() => setDialog(null)}
        />
      )}
      {dialog?.kind === "stock" && (
        <DisplayStockDialog display={dialog.display} products={activeProducts} matrix={matrix} onClose={() => setDialog(null)} onSaved={done} />
      )}
      {dialog?.kind === "transfer" && (
        <TransferDialog display={dialog.display} displays={items} onClose={() => setDialog(null)} onSaved={done} />
      )}
      {dialog?.kind === "count" && (
        <CountDialog
          display={dialog.display}
          cardFeePct={Number(settings.platformFeePct) || 0}
          onClose={() => setDialog(null)}
          onSaved={() => afterCount(dialog.display, dialog.then)}
        />
      )}
      {dialog?.kind === "assign" && (
        <AssignDialog
          display={dialog.display}
          partners={partners}
          onClose={() => setDialog(null)}
          onSaved={done}
          onCountFirst={() => setDialog({ kind: "count", display: dialog.display, then: "assign" })}
        />
      )}
      {dialog?.kind === "history" && <HistoryDialog display={dialog.display} onClose={() => setDialog(null)} />}
    </>
  );
};
