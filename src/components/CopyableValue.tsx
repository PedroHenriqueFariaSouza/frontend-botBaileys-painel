import { useState } from "react";
import { Box, IconButton, Tooltip, Typography } from "@mui/material";
import ContentCopyIcon from "@mui/icons-material/ContentCopy";

interface CopyableValueProps {
  value: string | number | null | undefined;
}

/** Exibe um identificador monoespaçado com atalho para copiar. */
export default function CopyableValue({ value }: CopyableValueProps) {
  const [copied, setCopied] = useState(false);
  const text = value == null || value === "" ? "—" : String(value);
  if (text === "—") return <Typography component="span" color="text.disabled">—</Typography>;

  return (
    <Box sx={{ display: "inline-flex", alignItems: "center", gap: 0.25, fontFamily: "monospace", fontSize: 13 }}>
      <span>{text}</span>
      <Tooltip title={copied ? "Copiado" : "Copiar"}>
        <IconButton size="small" aria-label={`Copiar ${text}`} onClick={() => {
          void navigator.clipboard.writeText(text).then(() => {
            setCopied(true);
            window.setTimeout(() => setCopied(false), 1400);
          });
        }}>
          <ContentCopyIcon sx={{ fontSize: 14 }} />
        </IconButton>
      </Tooltip>
    </Box>
  );
}
