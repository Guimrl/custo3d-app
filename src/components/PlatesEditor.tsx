import AddIcon from "@mui/icons-material/Add";
import ContentCopyIcon from "@mui/icons-material/ContentCopy";
import DeleteOutlineIcon from "@mui/icons-material/DeleteOutlined";
import { Box, Button, IconButton, Paper, Stack, TextField, Tooltip } from "@mui/material";
import type { PrintFilament, PrintPlate, SpoolDoc } from "../lib/types";
import { TimeField } from "./common";
import { FilamentRow } from "./FilamentRow";

const BLANK_FILAMENT: PrintFilament = { spoolId: "", grams: 0 };

/** Lista de placas da impressão: cada uma com o tempo e os filamentos dela. */
export const PlatesEditor = ({
  plates,
  spools,
  onChange,
}: {
  plates: PrintPlate[];
  spools: SpoolDoc[];
  onChange: (plates: PrintPlate[]) => void;
}) => {
  const updatePlate = (position: number, patch: Partial<PrintPlate>) =>
    onChange(plates.map((plate, index) => (index === position ? { ...plate, ...patch } : plate)));

  /** Copia a placa logo abaixo dela (mesma cor, tempo e gramas), para só ajustar o que muda. */
  const duplicate = (position: number) =>
    onChange(plates.flatMap((plate, index) =>
      index === position ? [plate, { ...plate, name: "", filaments: plate.filaments.map((filament) => ({ ...filament })) }] : [plate],
    ));

  return (
    <Stack spacing={2}>
      {plates.map((plate, index) => (
        <Paper key={index} variant="outlined" role="group" aria-label={`Placa ${index + 1}`} sx={{ p: 2 }}>
          <Box
            sx={{
              display: "grid",
              gap: 2,
              gridTemplateColumns: { xs: "minmax(0, 1fr) auto", sm: "minmax(0, 1fr) minmax(0, 1fr) auto" },
              alignItems: "center",
              mb: 2,
            }}
          >
            <TextField
              label={`Placa ${index + 1}`}
              placeholder="Nome (opcional)"
              value={plate.name ?? ""}
              onChange={(event) => updatePlate(index, { name: event.target.value })}
              slotProps={{ inputLabel: { shrink: true } }}
            />
            <Box sx={{ gridColumn: { xs: "1 / -1", sm: "auto" }, gridRow: { xs: 2, sm: "auto" } }}>
              <TimeField label="Impressão" value={plate.hours} onChange={(hours) => updatePlate(index, { hours })} />
            </Box>
            <Stack direction="row">
              <Tooltip title="Duplicar placa">
                <IconButton size="small" aria-label={`Duplicar placa ${index + 1}`} onClick={() => duplicate(index)}>
                  <ContentCopyIcon fontSize="small" />
                </IconButton>
              </Tooltip>
              <IconButton
                size="small"
                aria-label={`Remover placa ${index + 1}`}
                disabled={plates.length === 1}
                onClick={() => onChange(plates.filter((_, position) => position !== index))}
              >
                <DeleteOutlineIcon fontSize="small" />
              </IconButton>
            </Stack>
          </Box>
          {plate.filaments.map((filament, position) => (
            <FilamentRow
              key={position}
              filament={filament}
              spools={spools}
              onChange={(patch) =>
                updatePlate(index, { filaments: plate.filaments.map((item, itemPosition) => (itemPosition === position ? { ...item, ...patch } : item)) })}
              onRemove={() => updatePlate(index, { filaments: plate.filaments.filter((_, itemPosition) => itemPosition !== position) })}
            />
          ))}
          <Button size="small" startIcon={<AddIcon />} onClick={() => updatePlate(index, { filaments: [...plate.filaments, { ...BLANK_FILAMENT }] })}>
            Cor nesta placa
          </Button>
        </Paper>
      ))}
      <Button
        variant="outlined"
        startIcon={<AddIcon />}
        sx={{ alignSelf: "flex-start" }}
        onClick={() => onChange([...plates, { name: "", hours: 0, filaments: [{ ...BLANK_FILAMENT }] }])}
      >
        Adicionar placa
      </Button>
    </Stack>
  );
};
