import {
  Alert,
  Box,
  Chip,
  MenuItem,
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
import { useEffect, useState, type ReactNode } from "react";
import { api, errorMessage } from "../api";
import { EmptyState, FieldGrid, Kpi, Loading, Section } from "../components/common";
import { PageHeader } from "../components/PageHeader";
import { date, money, percent } from "../lib/format";
import { currentMonth, monthLabel } from "../lib/sales";
import { locationLabel, MOVEMENT_LABELS } from "../lib/stock";
import type { Reports as ReportData } from "../lib/types";

const STALLED_OPTIONS = [30, 60, 90, 180];
const TOP_LIMIT = 20;

/** "2026-11" menos `count` meses. */
const monthsAgo = (month: string, count: number) => {
  const [year, monthNumber] = month.split("-").map(Number);
  const shifted = new Date(Date.UTC(year, monthNumber - 1 - count, 1));

  return shifted.toISOString().slice(0, 7);
};

/** Tabela compacta com rolagem lateral no celular. */
const SimpleTable = ({ head, children }: { head: ReactNode; children: ReactNode }) => (
  <TableContainer>
    <Table size="small">
      <TableHead>
        <TableRow>{head}</TableRow>
      </TableHead>
      <TableBody>{children}</TableBody>
    </Table>
  </TableContainer>
);

const profitColor = (value: number) => (value < 0 ? "error.main" : "success.main");

/**
 * Relatórios para decidir o que produzir e onde vender. Tudo vem dos valores
 * gravados (vendas, impressões e movimentos), não do cadastro de hoje.
 */
export const Reports = () => {
  const thisMonth = currentMonth();
  const [from, setFrom] = useState(monthsAgo(thisMonth, 2));
  const [to, setTo] = useState(thisMonth);
  const [stalledDays, setStalledDays] = useState(60);
  const [data, setData] = useState<ReportData | null>(null);
  const [error, setError] = useState("");

  useEffect(() => {
    let active = true;
    api
      .get<ReportData>(`/reports?from=${from}&to=${to}&stalledDays=${stalledDays}`)
      .then((result) => {
        if (active) {
          setData(result);
          setError("");
        }
      })
      .catch((caught) => {
        if (active) {
          setError(errorMessage(caught));
        }
      });

    return () => {
      active = false;
    };
  }, [from, to, stalledDays]);

  const presets = [
    { label: "Este mês", from: thisMonth, to: thisMonth },
    { label: "Últimos 3 meses", from: monthsAgo(thisMonth, 2), to: thisMonth },
    { label: "Últimos 12 meses", from: monthsAgo(thisMonth, 11), to: thisMonth },
    { label: "Este ano", from: `${thisMonth.slice(0, 4)}-01`, to: thisMonth },
  ];

  const totals = data?.monthly.reduce(
    (sum, row) => ({
      revenue: sum.revenue + row.revenue,
      profit: sum.profit + row.profit,
      pieces: sum.pieces + row.salesPieces + row.ordersPieces,
    }),
    { revenue: 0, profit: 0, pieces: 0 },
  );
  const stalledValue = data?.stalled.reduce((sum, row) => sum + row.value, 0) ?? 0;

  return (
    <>
      <PageHeader title="Relatórios" subtitle="O que vende, o que está parado e o que se perdeu, lido dos valores gravados." />

      <Stack direction="row" spacing={1.5} sx={{ mb: 2, alignItems: "center", flexWrap: "wrap", rowGap: 1 }}>
        <TextField label="De" type="month" size="small" value={from} onChange={(event) => event.target.value && setFrom(event.target.value)} slotProps={{ inputLabel: { shrink: true } }} sx={{ width: 210 }} />
        <TextField label="Até" type="month" size="small" value={to} onChange={(event) => event.target.value && setTo(event.target.value)} slotProps={{ inputLabel: { shrink: true } }} sx={{ width: 210 }} />
        {presets.map((preset) => {
          const selected = preset.from === from && preset.to === to;

          return (
            <Chip
              key={preset.label}
              label={preset.label}
              color={selected ? "primary" : "default"}
              variant={selected ? "filled" : "outlined"}
              onClick={() => {
                setFrom(preset.from);
                setTo(preset.to);
              }}
            />
          );
        })}
      </Stack>

      {error && <Alert severity="error" sx={{ mb: 2 }}>{error}</Alert>}
      {!data && !error && <Loading />}

      {data && totals && (
        <>
          <Box sx={{ mb: 2 }}>
            <FieldGrid minWidth={200}>
              <Kpi label="Faturamento no período" value={money(totals.revenue)} detail={`${totals.pieces} peça(s) vendida(s)`} />
              <Kpi label="Lucro no período" value={money(totals.profit)} color={profitColor(totals.profit)} detail="Pronta entrega + encomendas" />
              <Kpi label="Perdas no período" value={money(data.lossesValue)} detail={`${data.losses.length} saída(s) sem venda`} color={data.lossesValue > 0 ? "error.main" : undefined} />
              <Kpi label="Dinheiro parado" value={money(stalledValue)} detail={`${data.stalled.length} cor(es) sem vender há ${stalledDays}+ dias`} />
            </FieldGrid>
          </Box>

          <Section title="Mês a mês" subtitle="Pronta entrega = peças do estoque e dos expositores (página Vendas); encomendas = orçamentos vendidos.">
            <SimpleTable
              head={
                <>
                  <TableCell>Mês</TableCell>
                  <TableCell align="right">Pronta entrega</TableCell>
                  <TableCell align="right">Encomendas</TableCell>
                  <TableCell align="right">Faturamento</TableCell>
                  <TableCell align="right">Lucro</TableCell>
                  <TableCell align="right">Peças</TableCell>
                </>
              }
            >
              {data.monthly.map((row) => (
                <TableRow key={row.month}>
                  <TableCell>{monthLabel(row.month)}</TableCell>
                  <TableCell align="right">{money(row.salesRevenue)}</TableCell>
                  <TableCell align="right">{money(row.ordersRevenue)}</TableCell>
                  <TableCell align="right" sx={{ fontWeight: 500 }}>{money(row.revenue)}</TableCell>
                  <TableCell align="right" sx={{ color: profitColor(row.profit) }}>{money(row.profit)}</TableCell>
                  <TableCell align="right">{row.salesPieces + row.ordersPieces}</TableCell>
                </TableRow>
              ))}
            </SimpleTable>
          </Section>

          <Section title="Mais vendidos" subtitle="Peças de pronta entrega vendidas no período, por cor.">
            {!data.bestSellers.length && <EmptyState>Nenhuma venda de pronta entrega no período.</EmptyState>}
            {data.bestSellers.length > 0 && (
              <SimpleTable
                head={
                  <>
                    <TableCell>#</TableCell>
                    <TableCell>Produto</TableCell>
                    <TableCell align="right">Peças</TableCell>
                    <TableCell align="right">Faturamento</TableCell>
                    <TableCell align="right">Lucro</TableCell>
                    <TableCell align="right">Margem</TableCell>
                  </>
                }
              >
                {data.bestSellers.slice(0, TOP_LIMIT).map((row, position) => (
                  <TableRow key={row.variantId}>
                    <TableCell>{position + 1}</TableCell>
                    <TableCell>{row.productName} <Typography component="span" variant="body2" sx={{ color: "text.secondary" }}>{row.variantName}</Typography></TableCell>
                    <TableCell align="right" sx={{ fontWeight: 500 }}>{row.pieces}</TableCell>
                    <TableCell align="right">{money(row.revenue)}</TableCell>
                    <TableCell align="right" sx={{ color: profitColor(row.profit) }}>{money(row.profit)}</TableCell>
                    <TableCell align="right">{percent(row.marginPct)}</TableCell>
                  </TableRow>
                ))}
              </SimpleTable>
            )}
          </Section>

          {data.combos?.length > 0 && (
            <Section title="Combos mais vendidos" subtitle="Cada combo conta uma vez; o faturamento e o lucro somam os itens dele.">
              <SimpleTable
                head={
                  <>
                    <TableCell>Combo</TableCell>
                    <TableCell align="right">Vendidos</TableCell>
                    <TableCell align="right">Faturamento</TableCell>
                    <TableCell align="right">Lucro</TableCell>
                    <TableCell align="right">Margem</TableCell>
                  </>
                }
              >
                {data.combos.map((row) => (
                  <TableRow key={row.comboId}>
                    <TableCell>{row.name}</TableCell>
                    <TableCell align="right" sx={{ fontWeight: 500 }}>{row.combos}</TableCell>
                    <TableCell align="right">{money(row.revenue)}</TableCell>
                    <TableCell align="right" sx={{ color: profitColor(row.profit) }}>{money(row.profit)}</TableCell>
                    <TableCell align="right">{percent(row.marginPct)}</TableCell>
                  </TableRow>
                ))}
              </SimpleTable>
            </Section>
          )}

          <Section
            title="Produtos parados"
            subtitle="Cores com estoque e sem venda há muito tempo (estoque de hoje). Nunca vendida conta desde a última entrada."
            action={
              <TextField select size="small" label="Sem vender há" value={stalledDays} onChange={(event) => setStalledDays(Number(event.target.value))} sx={{ width: 150 }} fullWidth={false}>
                {STALLED_OPTIONS.map((days) => (
                  <MenuItem key={days} value={days}>{days}+ dias</MenuItem>
                ))}
              </TextField>
            }
          >
            {!data.stalled.length && <EmptyState>Nada parado há {stalledDays} dias ou mais.</EmptyState>}
            {data.stalled.length > 0 && (
              <SimpleTable
                head={
                  <>
                    <TableCell>Produto</TableCell>
                    <TableCell align="right">Peças</TableCell>
                    <TableCell align="right">Valor parado</TableCell>
                    <TableCell align="right">Sem vender há</TableCell>
                  </>
                }
              >
                {data.stalled.map((row) => (
                  <TableRow key={row.variantId}>
                    <TableCell>
                      {row.productName} <Typography component="span" variant="body2" sx={{ color: "text.secondary" }}>{row.variantName}</Typography>
                      {row.neverSold && <Chip size="small" variant="outlined" label="Nunca vendida" sx={{ ml: 1 }} />}
                    </TableCell>
                    <TableCell align="right">{row.pieces}</TableCell>
                    <TableCell align="right" sx={{ fontWeight: 500 }}>{money(row.value)}</TableCell>
                    <TableCell align="right">{row.daysStill === null ? "—" : `${row.daysStill} dias`}</TableCell>
                  </TableRow>
                ))}
              </SimpleTable>
            )}
          </Section>

          <FieldGrid minWidth={340}>
            <Section title="Valor parado por local" subtitle="Estoque de hoje, pelo custo médio de cada cor.">
              {!data.stockByLocation.length && <EmptyState>Nenhuma peça pronta em estoque.</EmptyState>}
              {data.stockByLocation.length > 0 && (
                <SimpleTable
                  head={
                    <>
                      <TableCell>Local</TableCell>
                      <TableCell align="right">Peças</TableCell>
                      <TableCell align="right">Valor</TableCell>
                    </>
                  }
                >
                  {data.stockByLocation.map((row) => (
                    <TableRow key={row.locationId}>
                      <TableCell>{locationLabel(row)}</TableCell>
                      <TableCell align="right">{row.pieces}</TableCell>
                      <TableCell align="right" sx={{ fontWeight: 500 }}>{money(row.value)}</TableCell>
                    </TableRow>
                  ))}
                </SimpleTable>
              )}
            </Section>

            <Section title="Perdas e ajustes de saída" subtitle="Peças que saíram sem venda no período, pelo custo gravado.">
              {!data.losses.length && <EmptyState>Nenhuma perda no período.</EmptyState>}
              {data.losses.length > 0 && (
                <SimpleTable
                  head={
                    <>
                      <TableCell>Data</TableCell>
                      <TableCell>Item</TableCell>
                      <TableCell align="right">Qtd.</TableCell>
                      <TableCell align="right">Valor</TableCell>
                    </>
                  }
                >
                  {data.losses.map((row) => (
                    <TableRow key={row.id}>
                      <TableCell>{date(row.date)}</TableCell>
                      <TableCell>
                        {row.productName} {row.variantName}
                        <Typography variant="caption" sx={{ display: "block", color: "text.secondary" }}>
                          {MOVEMENT_LABELS[row.type]}: {row.reason}
                        </Typography>
                      </TableCell>
                      <TableCell align="right">{row.quantity}</TableCell>
                      <TableCell align="right" sx={{ color: "error.main" }}>{money(row.value)}</TableCell>
                    </TableRow>
                  ))}
                </SimpleTable>
              )}
            </Section>
          </FieldGrid>

          <Typography variant="caption" sx={{ color: "text.secondary" }}>
            Consignação (expositores) e marketplace entram nestes relatórios quando essas fases forem entregues.
          </Typography>
        </>
      )}
    </>
  );
};
