import AddIcon from "@mui/icons-material/Add";
import {
  Alert,
  Box,
  Button,
  Link,
  Stack,
  TextField,
  Typography,
} from "@mui/material";
import { useEffect, useState, type ReactNode } from "react";
import { Link as RouterLink } from "react-router-dom";
import { api, errorMessage } from "../api";
import { colorsOf, ColorSwatch } from "../components/ColorSwatch";
import { EmptyState, FieldGrid, Kpi, Loading, Section, StockBar } from "../components/common";
import { PageHeader } from "../components/PageHeader";
import { decimal, grams, money } from "../lib/format";
import { currentMonth, monthLabel } from "../lib/sales";
import type { Summary } from "../lib/types";

const LowStockItem = ({
  leading,
  title,
  subtitle,
  value,
  bar,
}: {
  leading?: ReactNode;
  title: string;
  subtitle?: string;
  value: string;
  bar: ReactNode;
}) => (
  <Stack
    direction="row"
    spacing={1.5}
    sx={{ alignItems: "center", py: 1, borderBottom: 1, borderColor: "divider" }}
  >
    {leading}
    <Box sx={{ flex: 1, minWidth: 0 }}>
      <Typography variant="body2" sx={{ fontWeight: 500 }} noWrap>
        {title}{" "}
        {subtitle && (
          <Typography component="span" variant="caption" sx={{ color: "text.secondary" }}>
            {subtitle}
          </Typography>
        )}
      </Typography>
      {bar}
    </Box>
    <Typography variant="body2" sx={{ fontWeight: 500 }}>
      {value}
    </Typography>
  </Stack>
);

export const Dashboard = () => {
  const [summary, setSummary] = useState<Summary | null>(null);
  const [error, setError] = useState("");
  const [month, setMonth] = useState(currentMonth());

  useEffect(() => {
    api
      .get<Summary>(`/summary?month=${month}`)
      .then(setSummary)
      .catch((caught) => setError(errorMessage(caught)));
  }, [month]);

  if (error) {
    return (
      <Section title="Não consegui falar com a API">
        <Alert severity="error" sx={{ mb: 2 }}>{error}</Alert>
        <Typography variant="body2" sx={{ color: "text.secondary" }}>
          Confira se a custo3d-api está rodando (npm run dev) e se o DB_CONNECTION do .env dela está certo (npm run db:check).
        </Typography>
      </Section>
    );
  }

  if (!summary) {
    return <Loading />;
  }

  return (
    <>
      <PageHeader
        title="Painel"
        subtitle="Resumo do mês e do estoque."
        actions={
          <Button variant="contained" startIcon={<AddIcon />} component={RouterLink} to="/calcular">
            Nova impressão
          </Button>
        }
      />

      <Stack direction="row" spacing={2} sx={{ mb: 2, alignItems: "center", flexWrap: "wrap", rowGap: 1 }}>
        <TextField
          label="Mês"
          type="month"
          size="small"
          value={month}
          onChange={(event) => setMonth(event.target.value || currentMonth())}
          slotProps={{ inputLabel: { shrink: true } }}
        />
        <Typography variant="body2" sx={{ color: "text.secondary" }}>
          {monthLabel(summary.month)}
        </Typography>
        <Link component={RouterLink} to={`/vendas?mes=${summary.month}`} variant="body2">
          Ver as vendas do mês
        </Link>
      </Stack>

      <Box sx={{ mb: 2 }}>
        <FieldGrid minWidth={220}>
          <Kpi
            label="Faturamento"
            value={money(summary.revenue)}
            detail={`pronta entrega ${money(summary.sales.revenue)} · encomendas ${money(summary.orders.revenue)}`}
          />
          <Kpi
            label="Lucro"
            value={money(summary.profit)}
            detail={`pronta entrega ${money(summary.sales.profit)} · encomendas ${money(summary.orders.profit)}`}
            color={summary.profit < 0 ? "error.main" : "success.main"}
          />
          <Kpi
            label="Peças vendidas"
            value={String(summary.piecesSold)}
            detail={`${summary.sales.count} venda(s) de pronta entrega · ${summary.orders.count} encomenda(s)`}
          />
          <Kpi
            label="Estoque pronto"
            value={`${summary.readyStock.pieces} peça(s)`}
            detail={`${money(summary.readyStock.value)} em custo`}
          />
        </FieldGrid>
      </Box>

      <Box sx={{ mb: 3 }}>
        <FieldGrid minWidth={220}>
          <Kpi
            label="Filamento em estoque"
            value={grams(summary.filamentGrams)}
            detail={`${summary.spoolCount} carretéis · ${money(summary.filamentValue)}`}
          />
          <Kpi label="Outros materiais" value={money(summary.suppliesValue)} detail="valor em estoque" />
          <Kpi
            label="Impressões concluídas"
            value={String(summary.printsDone)}
            detail={`${decimal(summary.printHours, 1)} h · ${grams(summary.gramsUsed)}`}
          />
        </FieldGrid>
      </Box>

      <FieldGrid minWidth={340}>
        <Section
          title="Carretéis acabando"
          action={<Link component={RouterLink} to="/carreteis" variant="body2">Ver todos</Link>}
        >
          {!summary.lowSpools.length && <EmptyState>Nenhum carretel abaixo do limite.</EmptyState>}
          {summary.lowSpools.map((spool) => (
            <LowStockItem
              key={spool.id}
              leading={<ColorSwatch item={spool} />}
              title={`${spool.material} ${spool.color}`}
              subtitle={spool.brand}
              value={grams(spool.remainingGrams)}
              bar={<StockBar value={spool.remainingGrams} max={spool.weightGrams} color={colorsOf(spool)[0]} />}
            />
          ))}
        </Section>
        <Section
          title="Materiais acabando"
          action={<Link component={RouterLink} to="/materiais" variant="body2">Ver todos</Link>}
        >
          {!summary.lowSupplies.length && <EmptyState>Tudo com estoque.</EmptyState>}
          {summary.lowSupplies.map((supply) => (
            <LowStockItem
              key={supply.id}
              title={supply.name}
              value={`${decimal(supply.quantityRemaining)} ${supply.unit}`}
              bar={<StockBar value={supply.quantityRemaining} max={supply.quantityPurchased} />}
            />
          ))}
        </Section>
      </FieldGrid>
    </>
  );
};
