export type BotState =
  | "connected"
  | "connecting"
  | "pairing"
  | "ready"
  | "awaiting_pairing"
  | "disconnected"
  | "needs_pairing"
  | "paused"
  | "unknown";

// Mantém rótulos e cores do mesmo estado iguais nas tabelas e nos gráficos.
export const BOT_STATE_PRESENTATION: Record<BotState, { label: string; color: "success" | "info" | "warning" | "error" | "default"; chartColor: string }> = {
  connected: { label: "Conectado", color: "success", chartColor: "#2e7d32" },
  connecting: { label: "Conectando", color: "info", chartColor: "#0288d1" },
  pairing: { label: "Pareando", color: "warning", chartColor: "#ed6c02" },
  ready: { label: "Pronto", color: "info", chartColor: "#0288d1" },
  awaiting_pairing: { label: "Aguardando pareamento", color: "default", chartColor: "#757575" },
  disconnected: { label: "Desconectado", color: "error", chartColor: "#d32f2f" },
  needs_pairing: { label: "Precisa parear", color: "error", chartColor: "#b71c1c" },
  paused: { label: "Pausado", color: "default", chartColor: "#616161" },
  unknown: { label: "Estado desconhecido", color: "default", chartColor: "#9e9e9e" },
};

/** Uma única regra para mostrar o estado efetivo em todas as telas do painel. */
export function getBotState(isActive: boolean | null | undefined, status: string | null | undefined): BotState {
  if (isActive === false || status === "paused") return "paused";

  switch ((status ?? "").toLowerCase()) {
    case "active":
    case "open":
      return "connected";
    case "connecting":
      return "connecting";
    case "pairing":
      return "pairing";
    case "ready":
      return "ready";
    case "inactive":
      return "awaiting_pairing";
    case "disconnected":
      return "disconnected";
    case "logged_out":
      return "needs_pairing";
    default:
      return "unknown";
  }
}
