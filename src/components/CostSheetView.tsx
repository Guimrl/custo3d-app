import {
  Box,
  Button,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  Divider,
  LinearProgress,
  Stack,
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableRow,
  Typography,
} from "@mui/material";
import { date, decimal, grams, hours, money, percent } from "../lib/format";
import type { CostSheet } from "../lib/types";
import { ColorSwatch } from "./ColorSwatch";

const Line = ({ label, value }: { label: string; value: string }) => (
  <Stack direction="row" sx={{ justifyContent: "space-between", gap: 2 }}>
    <Typography variant="body2" sx={{ color: "text.secondary" }}>{label}</Typography>
    <Typography variant="body2" sx={{ fontWeight: 500, textAlign: "right" }}>{value}</Typography>
  </Stack>
);

/** "15 g · 46min · 4 min de trabalho · 1 argola" */
export const costSheetSummary = (sheet: CostSheet) =>
  [
    sheet.filamentGrams ? grams(sheet.filamentGrams) : "",
    sheet.printHours ? `${hours(sheet.printHours)} de impressão` : "",
    sheet.laborMinutes ? `${decimal(sheet.laborMinutes, 0)} min de trabalho` : "",
    sheet.plateFinish ? `placa ${sheet.plateFinish}` : "",
    ...sheet.supplies.map((usedSupply) => `${decimal(usedSupply.qty, 2)} ${usedSupply.unit} ${usedSupply.label}`),
    sheet.quantity > 1 ? `lote de ${sheet.quantity}` : "",
  ]
    .filter(Boolean)
    .join(" · ");

/** De onde vem o custo do produto: máquina, tempo, filamentos, materiais e o detalhamento. */
export const CostSheetView = ({ sheet }: { sheet: CostSheet }) => (
  <Stack spacing={2}>
    <Stack spacing={0.75}>
      <Line label="Peças por lote" value={String(sheet.quantity)} />
      <Line label="Impressora" value={sheet.printerName ? `${sheet.printerName} · ${hours(sheet.printHours)}` : "—"} />
      {sheet.plateName && <Line label="Tipo de placa" value={[sheet.plateName, sheet.plateFinish && `acabamento ${sheet.plateFinish}`].filter(Boolean).join(" · ")} />}
      {sheet.nozzleName && <Line label="Bico" value={sheet.nozzleName} />}
      {sheet.dryerName && <Line label="Secadora" value={`${sheet.dryerName} · ${hours(sheet.dryHours)}`} />}
      <Line label="Trabalho manual" value={`${decimal(sheet.laborMinutes, 0)} min`} />
      {sheet.extraCost > 0 && <Line label="Outros custos" value={money(sheet.extraCost)} />}
    </Stack>

    {Boolean(sheet.plates?.length) && (
      <Box>
        <Typography variant="subtitle2" sx={{ mb: 0.5 }}>Placas</Typography>
        <Stack spacing={0.75}>
          {sheet.plates?.map((plate, position) => (
            <Line
              key={position}
              label={[`Placa ${position + 1}`, plate.name].filter(Boolean).join(" · ")}
              value={[hours(plate.hours), ...plate.filaments.map((filament) => `${filament.label} ${grams(filament.grams)}`)].join(" · ")}
            />
          ))}
        </Stack>
      </Box>
    )}

    {sheet.filaments.length > 0 && (
      <Box>
        <Typography variant="subtitle2" sx={{ mb: 0.5 }}>Filamento</Typography>
        <Table size="small">
          <TableHead>
            <TableRow>
              <TableCell>Carretel</TableCell>
              <TableCell align="right">Gramas</TableCell>
              <TableCell align="right">R$/kg</TableCell>
              <TableCell align="right">Custo</TableCell>
            </TableRow>
          </TableHead>
          <TableBody>
            {sheet.filaments.map((filament, position) => (
              <TableRow key={position}>
                <TableCell>
                  <Box sx={{ display: "inline-flex", alignItems: "center", gap: 1 }}>
                    {filament.colors && <ColorSwatch item={{ colors: filament.colors }} size={12} />}
                    {filament.label}
                  </Box>
                </TableCell>
                <TableCell align="right">{grams(filament.grams)}</TableCell>
                <TableCell align="right">{money(filament.pricePerGram * 1000)}</TableCell>
                <TableCell align="right">{money(filament.grams * filament.pricePerGram)}</TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </Box>
    )}

    {sheet.supplies.length > 0 && (
      <Box>
        <Typography variant="subtitle2" sx={{ mb: 0.5 }}>Outros materiais</Typography>
        <Table size="small">
          <TableHead>
            <TableRow>
              <TableCell>Material</TableCell>
              <TableCell align="right">Qtd.</TableCell>
              <TableCell align="right">Unitário</TableCell>
              <TableCell align="right">Custo</TableCell>
            </TableRow>
          </TableHead>
          <TableBody>
            {sheet.supplies.map((usedSupply, position) => (
              <TableRow key={position}>
                <TableCell>{usedSupply.label}</TableCell>
                <TableCell align="right">{decimal(usedSupply.qty, 2)} {usedSupply.unit}</TableCell>
                <TableCell align="right">{money(usedSupply.unitCost)}</TableCell>
                <TableCell align="right">{money(usedSupply.qty * usedSupply.unitCost)}</TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </Box>
    )}

    <Box>
      <Typography variant="subtitle2" sx={{ mb: 1 }}>De onde vem o custo do lote</Typography>
      <Stack spacing={1}>
        {sheet.breakdown.map((line) => (
          <Box key={line.key}>
            <Line label={line.label} value={money(line.value)} />
            <LinearProgress
              variant="determinate"
              value={sheet.totalCost ? (line.value / sheet.totalCost) * 100 : 0}
              sx={{ height: 4, borderRadius: 99, mt: 0.5 }}
            />
          </Box>
        ))}
      </Stack>
    </Box>

    <Divider />
    <Stack spacing={0.75}>
      <Line label="Total do lote" value={money(sheet.totalCost)} />
      <Stack direction="row" sx={{ justifyContent: "space-between", alignItems: "baseline" }}>
        <Typography variant="body2">Custo por peça</Typography>
        <Typography variant="h6" sx={{ color: "primary.main" }}>{money(sheet.unitCost)}</Typography>
      </Stack>
      <Typography variant="caption" sx={{ color: "text.secondary" }}>
        {grams(sheet.filamentGrams)} de filamento · {sheet.energyKwh} kWh{sheet.energyPct && sheet.energyPct !== 100 ? ` (consumo ${sheet.energyPct}%)` : ""} · falha {percent(sheet.failureRatePct)} · calculado em {date(sheet.calculatedAt)}.
        Preços dos carretéis e materiais desse dia.
      </Typography>
    </Stack>
  </Stack>
);

/** A ficha num diálogo, aberto pelo card do produto. */
export const CostSheetDialog = ({
  title,
  sheet,
  onClose,
  onRecalculate,
}: {
  title: string;
  sheet: CostSheet;
  onClose: () => void;
  onRecalculate?: () => void;
}) => (
  <Dialog open onClose={onClose} maxWidth="sm" fullWidth>
    <DialogTitle>Custo: {title}</DialogTitle>
    <DialogContent>
      <CostSheetView sheet={sheet} />
    </DialogContent>
    <DialogActions sx={{ px: 3, pb: 2 }}>
      {onRecalculate && <Button onClick={onRecalculate}>Recalcular</Button>}
      <Button variant="contained" onClick={onClose}>Fechar</Button>
    </DialogActions>
  </Dialog>
);
