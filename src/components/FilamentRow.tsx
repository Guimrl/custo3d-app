import CloseIcon from "@mui/icons-material/Close";
import { Box, IconButton, MenuItem, Stack, TextField, Typography } from "@mui/material";
import type { ReactNode } from "react";
import { spoolPricePerGram } from "../lib/calc";
import { grams, money } from "../lib/format";
import type { PrintFilament, SpoolDoc } from "../lib/types";
import { ColorSwatch } from "./ColorSwatch";
import { NumberField } from "./common";

/** Uma linha de filamento/material: seletor, quantidade, custo e remover. */
export const LineRow = ({ children }: { children: ReactNode }) => (
  <Box
    sx={{
      display: "grid",
      gridTemplateColumns: { xs: "minmax(0, 1fr) 110px auto", sm: "minmax(0, 1fr) 120px 90px auto" },
      gap: 1,
      alignItems: "center",
      mb: 1.5,
    }}
  >
    {children}
  </Box>
);

export const LineCost = ({ value }: { value: number }) => (
  <Typography variant="body2" sx={{ textAlign: "right", fontWeight: 500, display: { xs: "none", sm: "block" } }}>
    {money(value)}
  </Typography>
);

/** Carretel + gramas. Usado na lista de cores e dentro de cada placa. */
export const FilamentRow = ({
  filament,
  spools,
  onChange,
  onRemove,
}: {
  filament: PrintFilament;
  spools: SpoolDoc[];
  onChange: (patch: Partial<PrintFilament>) => void;
  onRemove: () => void;
}) => {
  const spool = spools.find((item) => item.id === filament.spoolId);
  const pricePerGram = spool ? spoolPricePerGram(spool) : filament.pricePerGram || 0;

  return (
    <LineRow>
      <TextField
        select
        label="Carretel"
        value={filament.spoolId ?? ""}
        onChange={(event) => onChange({ spoolId: event.target.value })}
      >
        <MenuItem value="">
          {filament.label ? `${filament.label} (carretel removido)` : "Escolha o carretel…"}
        </MenuItem>
        {/* Carretel arquivado (acabou) só aparece na linha que já usa ele. */}
        {spools.filter((option) => !option.archived || option.id === filament.spoolId).map((option) => (
          <MenuItem key={option.id} value={option.id}>
            <Stack direction="row" spacing={1} sx={{ alignItems: "center", minWidth: 0 }}>
              <ColorSwatch item={option} />
              <Typography variant="body2" noWrap>
                {option.material} {option.color} {option.brand ? `· ${option.brand}` : ""}{option.archived ? " (arquivado)" : ""} — resta{" "}
                {grams(option.remainingGrams)} · {money(spoolPricePerGram(option) * 1000)}/kg
              </Typography>
            </Stack>
          </MenuItem>
        ))}
      </TextField>
      <NumberField
        label="Gramas"
        suffix="g"
        value={filament.grams || ""}
        onChange={(value) => onChange({ grams: Number(value) || 0 })}
      />
      <LineCost value={(Number(filament.grams) || 0) * pricePerGram} />
      <IconButton size="small" aria-label="Remover" onClick={onRemove}>
        <CloseIcon fontSize="small" />
      </IconButton>
    </LineRow>
  );
};
