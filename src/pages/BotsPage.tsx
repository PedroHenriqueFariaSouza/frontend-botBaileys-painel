import { useCallback, useEffect, useState } from "react";
import {
  Alert,
  Box,
  Button,
  Chip,
  CircularProgress,
  Dialog,
  DialogActions,
  DialogContent,
  DialogContentText,
  DialogTitle,
  Divider,
  Drawer,
  IconButton,
  List,
  ListItem,
  ListItemText,
  Paper,
  Snackbar,
  Table,
  TableBody,
  TableCell,
  TableContainer,
  TableHead,
  TableRow,
  TextField,
  Tooltip,
  Typography,
  TablePagination,
} from "@mui/material";
import AddIcon from "@mui/icons-material/Add";
import DeleteIcon from "@mui/icons-material/Delete";
import PauseCircleIcon from "@mui/icons-material/PauseCircle";
import PeopleIcon from "@mui/icons-material/People";
import PlayCircleIcon from "@mui/icons-material/PlayCircle";
import QrCode2Icon from "@mui/icons-material/QrCode2";
import HealthAndSafetyIcon from "@mui/icons-material/HealthAndSafety";
import CopyableValue from "../components/CopyableValue";
import SortableHeader from "../components/SortableHeader";
import { useTableView } from "../lib/tableView";
import { supabase } from "../lib/supabase";
import { BOT_STATE_PRESENTATION, getBotState } from "../lib/botState";
import { formatUiErrorMessage } from "../lib/uiError.ts";
import type { Bot, User } from "../types/database";

interface BotsPageProps {
  onPairBot: (botId: string) => void;
}

type BotHealthResult = {
  checked_at: string;
  database: "ok";
  bot: {
    id: string;
    is_active: boolean;
    database_status: string | null;
    runtime_status: string | null;
    reconnect_count: number;
  };
  messages: {
    sessionOpenedAt: string | null;
    lastInboundAt: string | null;
    lastDecryptedInboundAt: string | null;
    lastDecryptFailureAt: string | null;
    decryptFailureCount: number;
    lastPingReceivedAt: string | null;
    lastPingResponseAt: string | null;
  } | null;
  diagnosis:
    | "needs_pairing"
    | "paused"
    | "not_connected"
    | "decrypt_attention"
    | "message_received"
    | "awaiting_message_test";
};

function botApiBaseUrl(): string {
  const configured = import.meta.env.VITE_PAIR_API_URL as string | undefined;
  if (configured) return configured.replace(/\/$/, "");

  const wsUrl = import.meta.env.VITE_PAIR_WS_URL as string | undefined;
  const websocket = new URL(wsUrl || `${window.location.protocol === "https:" ? "wss:" : "ws:"}//localhost:3000/pair/ws`);
  return `${websocket.protocol === "wss:" ? "https:" : "http:"}//${websocket.host}`;
}

// Mostra o estado efetivo combinando a ativação e o lifecycle do back-end.
function statusChip(bot: Pick<Bot, "is_active" | "status">) {
  const presentation = BOT_STATE_PRESENTATION[getBotState(bot.is_active, bot.status)];
  return <Chip label={presentation.label} color={presentation.color} size="small" />;
}

function formatDate(iso: string | null) {
  if (!iso) return "—";
  return new Date(iso).toLocaleString("pt-BR");
}

export default function BotsPage({ onPairBot }: BotsPageProps) {
  const [bots, setBots] = useState<Bot[]>([]);
  const table = useTableView(bots);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // Add dialog
  const [addOpen, setAddOpen] = useState(false);
  const [newBotId, setNewBotId] = useState("");
  const [addSaving, setAddSaving] = useState(false);

  // Delete dialog
  const [deleteTarget, setDeleteTarget] = useState<Bot | null>(null);
  const [deleting, setDeleting] = useState(false);

  // Guarda o bot selecionado para pausar/reativar; null = dialog fechado
  const [toggleTarget, setToggleTarget] = useState<Bot | null>(null);
  // Indica que a requisição de toggle está em andamento (desabilita botões)
  const [toggling, setToggling] = useState(false);
  const [healthTarget, setHealthTarget] = useState<Bot | null>(null);
  const [healthResult, setHealthResult] = useState<BotHealthResult | null>(null);
  const [healthError, setHealthError] = useState<string | null>(null);
  const [healthLoading, setHealthLoading] = useState(false);
  const [healthTestStartedAt, setHealthTestStartedAt] = useState<string | null>(null);

  // Estado do Drawer lateral que exibe os usuários vinculados ao bot escolhido
  const [usersDrawer, setUsersDrawer] = useState<{
    open: boolean;
    botId: string | null;   // bot_id exibido no cabeçalho do Drawer
    users: User[];          // lista carregada do Supabase
    loading: boolean;       // spinner enquanto a query está em voo
  }>({ open: false, botId: null, users: [], loading: false });

  const [snackbar, setSnackbar] = useState<{
    open: boolean;
    message: string;
    severity: "success" | "error";
  }>({ open: false, message: "", severity: "success" });

  const fetchBots = useCallback(async (silent = false) => {
    if (!silent) setLoading(true);
    const { data, error } = await supabase
      .from("bots")
      .select("*")
      .order("created_at", { ascending: false });
    if (!silent) setLoading(false);
    if (error) {
      setError(formatUiErrorMessage("carregar os bots", error.message));
      return;
    }
    setBots((data as Bot[]) ?? []);
  }, []);

  useEffect(() => {
    void fetchBots();
  }, [fetchBots]);

  useEffect(() => {
    if (!healthTarget) return;
    let active = true;
    let inFlight = false;

    const refreshHealth = async () => {
      if (inFlight) return;
      inFlight = true;
      setHealthLoading(true);
      setHealthError(null);
      try {
        const { data: { session } } = await supabase.auth.getSession();
        if (!session?.access_token) throw new Error("Sua sessão expirou. Entre novamente no painel.");
        const response = await fetch(
          `${botApiBaseUrl()}/bots/${encodeURIComponent(healthTarget.id)}/health`,
          { headers: { Authorization: `Bearer ${session.access_token}` } },
        );
        const payload = await response.json();
        if (!response.ok) throw new Error(payload.error || "Não foi possível consultar o bot.");
        if (active) setHealthResult(payload as BotHealthResult);
      } catch (error) {
        if (active) setHealthError(error instanceof Error ? error.message : "Falha ao consultar o diagnóstico.");
      } finally {
        inFlight = false;
        if (active) setHealthLoading(false);
      }
    };

    void refreshHealth();
    const timer = setInterval(() => void refreshHealth(), 4000);
    return () => {
      active = false;
      clearInterval(timer);
    };
  }, [healthTarget]);

  function openHealthCheck(bot: Bot) {
    if (bot.is_active === false || bot.status === "paused") return;
    setHealthResult(null);
    setHealthError(null);
    setHealthTestStartedAt(new Date().toISOString());
    setHealthTarget(bot);
  }

  useEffect(() => {
    const channel = supabase
      .channel("bots-table-realtime")
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "bots" },
        () => {
          void fetchBots(true);
        }
      )
      .subscribe();

    // O Realtime atualiza imediatamente quando a tabela está na publicação;
    // esta consulta periódica cobre casos em que a inscrição não entrega o evento.
    const refreshTimer = window.setInterval(() => {
      if (document.visibilityState === "visible") {
        void fetchBots(true);
      }
    }, 5000);

    return () => {
      window.clearInterval(refreshTimer);
      void supabase.removeChannel(channel);
    };
  }, [fetchBots]);

  async function handleAdd() {
    const id = newBotId.trim();
    if (!id) return;
    setAddSaving(true);
    // Grava o bot no Supabase; o núcleo encontra a nova linha pela sincronização periódica.
    const { error } = await supabase.from("bots").insert({
      id,
      name: id,
      status: "inactive",
      is_active: true,
    });
    setAddSaving(false);
    if (error) {
      setSnackbar({ open: true, message: formatUiErrorMessage("criar o bot", error.message), severity: "error" });
      return;
    }
    setSnackbar({ open: true, message: `Bot "${id}" criado com sucesso.`, severity: "success" });
    setAddOpen(false);
    setNewBotId("");
    void fetchBots();
  }

  async function handleDelete() {
    if (!deleteTarget) return;
    setDeleting(true);
    const { error } = await supabase
      .from("bots")
      .delete()
      .eq("id", deleteTarget.id);
    setDeleting(false);
    if (error) {
      setSnackbar({ open: true, message: formatUiErrorMessage("remover o bot", error.message), severity: "error" });
      setDeleteTarget(null);
      return;
    }
    setSnackbar({
      open: true,
      message: `Bot "${deleteTarget.id}" removido.`,
      severity: "success",
    });
    setDeleteTarget(null);
    void fetchBots();
  }

  async function handleToggleActive() {
    if (!toggleTarget) return;
    setToggling(true);

    // Inverte o valor atual: se is_active for null/undefined tratamos como true (ativo)
    const newActive = !(toggleTarget.is_active ?? true);

    // Persiste a mudança no campo is_active da tabela bots
    // O BotManager do núcleo lê esse campo para decidir se sobe ou encerra o socket
    const { error } = await supabase
      .from("bots")
      .update({ is_active: newActive })
      .eq("id", toggleTarget.id);
    setToggling(false);
    if (error) {
      setSnackbar({ open: true, message: formatUiErrorMessage("alterar o status do bot", error.message), severity: "error" });
    } else {
      setBots((currentBots) =>
        currentBots.map((bot) =>
          bot.id === toggleTarget.id ? { ...bot, is_active: newActive } : bot
        )
      );
      setSnackbar({
        open: true,
        message: `Bot "${toggleTarget.id}" ${newActive ? "reativado" : "pausado"}. O runtime aplicará a mudança em instantes.`,
        severity: "success",
      });
    }
    setToggleTarget(null);
    // Recarrega a lista para refletir o novo valor na coluna "Ativo"
    void fetchBots();
  }

  async function handleViewUsers(botId: string) {
    // Abre o Drawer imediatamente com spinner enquanto a query vai ao Supabase
    setUsersDrawer({ open: true, botId, users: [], loading: true });

    // Busca apenas os usuários (consumers) escopados ao bot selecionado
    // Isso garante o isolamento visual por bot_id (roadmap 5.1)
    const { data, error } = await supabase
      .from("users")
      .select("*")
      .eq("bot_id", botId)
      .order("first_seen_at", { ascending: false });
    if (error) {
      setUsersDrawer((prev) => ({ ...prev, loading: false }));
      setSnackbar({ open: true, message: formatUiErrorMessage("carregar os usuários do bot", error.message), severity: "error" });
      return;
    }
    // Substitui o spinner pela lista de usuários retornada
    setUsersDrawer((prev) => ({ ...prev, users: (data as User[]) ?? [], loading: false }));
  }

  return (
    <Box>
      <Box sx={{ display: "flex", alignItems: "center", justifyContent: "space-between", mb: 3 }}>
        <Box>
          <Typography variant="h4" fontWeight={700} mb={0.5}>
            Gerenciar Bots
          </Typography>
          <Typography variant="body2" color="text.secondary">
            Instâncias cadastradas no sistema. Cada bot opera de forma isolada com suas próprias credenciais.
          </Typography>
        </Box>
        <Button
          variant="contained"
          startIcon={<AddIcon />}
          onClick={() => setAddOpen(true)}
        >
          Adicionar Bot
        </Button>
      </Box>

      {error && (
        <Alert severity="error" sx={{ mb: 2 }}>
          {error}
        </Alert>
      )}

      {loading ? (
        <Box sx={{ display: "flex", justifyContent: "center", mt: 6 }}>
          <CircularProgress />
        </Box>
      ) : (
        <TableContainer
          component={Paper}
          elevation={0}
          sx={{ border: (t) => `1px solid ${t.palette.divider}`, borderRadius: 2 }}
        >
          <Table>
            <TableHead>
              <TableRow>
                <TableCell><strong>Ações</strong></TableCell>
                <SortableHeader label="Bot ID" active={table.sortKey === "id"} direction={table.sortOrder} onClick={() => table.requestSort("id")} />
                <SortableHeader label="Estado" active={table.sortKey === "status"} direction={table.sortOrder} onClick={() => table.requestSort("status")} />
                <SortableHeader label="Criado em" active={table.sortKey === "created_at"} direction={table.sortOrder} onClick={() => table.requestSort("created_at")} />
                <SortableHeader label="Atualizado em" active={table.sortKey === "updated_at"} direction={table.sortOrder} onClick={() => table.requestSort("updated_at")} />
              </TableRow>
            </TableHead>
            <TableBody>
              {table.count === 0 ? (
                <TableRow>
                  <TableCell colSpan={5} align="center" sx={{ py: 4, color: "text.disabled" }}>
                    Nenhum bot cadastrado. Clique em "Adicionar Bot" para começar.
                  </TableCell>
                </TableRow>
              ) : (
                table.rows.map((bot) => (
                  <TableRow key={bot.id} hover>
                    <TableCell>
                      <Box sx={{ display: "flex", alignItems: "center", gap: 0.5 }}>
                        {/* Abre o Drawer lateral com os consumers (users) deste bot */}
                        <Tooltip title="Ver usuários vinculados">
                          <IconButton
                            size="small"
                            color="info"
                            onClick={() => void handleViewUsers(bot.id)}
                          >
                            <PeopleIcon fontSize="small" />
                          </IconButton>
                        </Tooltip>
                        <Box sx={{ width: "1px", height: 24, bgcolor: "divider" }} />
                        <Tooltip title="Iniciar pareamento para este bot">
                          <IconButton
                            size="small"
                            color="primary"
                            onClick={() => onPairBot(bot.id)}
                          >
                            <QrCode2Icon fontSize="small" />
                          </IconButton>
                        </Tooltip>
                        <Box sx={{ width: "1px", height: 24, bgcolor: "divider" }} />
                        <Tooltip title={bot.is_active === false || bot.status === "paused"
                          ? "Reative o bot para executar o diagnóstico"
                          : "Testar saúde e recebimento de mensagens"}>
                          <span style={{ display: "inline-flex" }}>
                            <IconButton
                              size="small"
                              color="info"
                              disabled={bot.is_active === false || bot.status === "paused"}
                              onClick={() => openHealthCheck(bot)}
                            >
                              <HealthAndSafetyIcon fontSize="small" />
                            </IconButton>
                          </span>
                        </Tooltip>
                        <Box sx={{ width: "1px", height: 24, bgcolor: "divider" }} />
                        {/* Pausa (is_active=false) ou reativa (is_active=true) o bot sem deletá-lo */}
                        <Tooltip title={bot.is_active === false ? "Reativar bot" : "Pausar bot"}>
                          <IconButton
                            size="small"
                            color={bot.is_active === false ? "success" : "warning"}
                            onClick={() => setToggleTarget(bot)}
                          >
                            {bot.is_active === false ? (
                              <PlayCircleIcon fontSize="small" />
                            ) : (
                              <PauseCircleIcon fontSize="small" />
                            )}
                          </IconButton>
                        </Tooltip>
                        <Box sx={{ width: "1px", height: 24, bgcolor: "divider" }} />
                        <Tooltip title="Remover bot">
                          <IconButton
                            size="small"
                            color="error"
                            onClick={() => setDeleteTarget(bot)}
                          >
                            <DeleteIcon fontSize="small" />
                          </IconButton>
                        </Tooltip>
                      </Box>
                    </TableCell>
                    <TableCell sx={{ fontFamily: "monospace", fontWeight: 600 }}>
                      <CopyableValue value={bot.id} />
                    </TableCell>
                    <TableCell>
                      {statusChip(bot)}
                    </TableCell>
                    <TableCell>{formatDate(bot.created_at)}</TableCell>
                    <TableCell>{formatDate(bot.updated_at)}</TableCell>
                  </TableRow>
                ))
              )}
            </TableBody>
          </Table>
        </TableContainer>
      )}
      {!loading && <TablePagination component="div" count={table.count} page={table.page} rowsPerPage={table.rowsPerPage} rowsPerPageOptions={[10, 25, 50]} onPageChange={(_, page) => table.setPage(page)} onRowsPerPageChange={(event) => table.setRowsPerPage(Number(event.target.value))} labelRowsPerPage="Linhas por página:" labelDisplayedRows={({ from, to, count }) => `${from}–${to} de ${count}`} />}

      {/* Dialog: Adicionar Bot */}
      <Dialog open={addOpen} onClose={() => setAddOpen(false)} maxWidth="xs" fullWidth>
        <DialogTitle>Adicionar Bot</DialogTitle>
        <DialogContent>
          <DialogContentText sx={{ mb: 2 }}>
            Informe um identificador único para o novo bot. O <code>bot_id</code> é
            imutável após a criação e deve ter de 3 a 64 caracteres (letras, números,
            ponto, hífen ou sublinhado).
          </DialogContentText>
          <TextField
            label="Bot ID"
            value={newBotId}
            onChange={(e) => setNewBotId(e.target.value)}
            fullWidth
            size="small"
            placeholder="ex: clienteA, bot-principal"
            autoFocus
            onKeyDown={(e) => {
              if (e.key === "Enter" && newBotId.trim()) void handleAdd();
            }}
          />
        </DialogContent>
        <DialogActions>
          <Button onClick={() => { setAddOpen(false); setNewBotId(""); }} disabled={addSaving}>
            Cancelar
          </Button>
          <Button
            variant="contained"
            onClick={() => void handleAdd()}
            disabled={!newBotId.trim() || addSaving}
          >
            {addSaving ? <CircularProgress size={18} /> : "Criar"}
          </Button>
        </DialogActions>
      </Dialog>

      {/* Dialog: Confirmar remoção */}
      <Dialog open={!!deleteTarget} onClose={() => setDeleteTarget(null)} maxWidth="xs" fullWidth>
        <DialogTitle>Remover Bot</DialogTitle>
        <DialogContent>
          <DialogContentText>
            Tem certeza que deseja remover o bot{" "}
            <strong>{deleteTarget?.id}</strong>? Todas as credenciais e chaves de
            sessão associadas serão deletadas via <code>ON DELETE CASCADE</code>.
            Essa ação não pode ser desfeita.
          </DialogContentText>
        </DialogContent>
        <DialogActions>
          <Button onClick={() => setDeleteTarget(null)} disabled={deleting}>
            Cancelar
          </Button>
          <Button
            variant="contained"
            color="error"
            onClick={() => void handleDelete()}
            disabled={deleting}
          >
            {deleting ? <CircularProgress size={18} /> : "Remover"}
          </Button>
        </DialogActions>
      </Dialog>

      {/* Dialog de confirmação antes de alterar is_active — evita cliques acidentais */}
      <Dialog open={!!toggleTarget} onClose={() => setToggleTarget(null)} maxWidth="xs" fullWidth>
        <DialogTitle>
          {toggleTarget?.is_active === false ? "Reativar Bot" : "Pausar Bot"}
        </DialogTitle>
        <DialogContent>
          <DialogContentText>
            {toggleTarget?.is_active === false
              ? `Reativar o bot "${toggleTarget?.id}"? O BotManager poderá carregar suas credenciais e subir o socket novamente.`
              : `Pausar o bot "${toggleTarget?.id}"? O bot deixará de aceitar novos sockets até ser reativado. As credenciais serão mantidas.`}
          </DialogContentText>
        </DialogContent>
        <DialogActions>
          <Button onClick={() => setToggleTarget(null)} disabled={toggling}>
            Cancelar
          </Button>
          <Button
            variant="contained"
            color={toggleTarget?.is_active === false ? "success" : "warning"}
            onClick={() => void handleToggleActive()}
            disabled={toggling}
          >
            {toggling ? (
              <CircularProgress size={18} />
            ) : toggleTarget?.is_active === false ? (
              "Reativar"
            ) : (
              "Pausar"
            )}
          </Button>
        </DialogActions>
      </Dialog>

      <Dialog open={!!healthTarget} onClose={() => setHealthTarget(null)} maxWidth="sm" fullWidth>
        <DialogTitle>Diagnóstico do bot</DialogTitle>
        <DialogContent>
          <DialogContentText sx={{ mb: 2 }}>
            Bot: <strong>{healthTarget?.id}</strong>. Mesmo que o status apareça como conectado, isso confirma apenas a conexão com o WhatsApp — não garante que o bot esteja recebendo e lendo mensagens.
            Por isso, este teste verifica o caminho completo: peça a uma pessoa autorizada a enviar <code>.ping</code> pelo WhatsApp e confira se o bot responde. O painel acompanha o resultado automaticamente.
          </DialogContentText>

          {healthError && <Alert severity="error" sx={{ mb: 2 }}>{healthError}</Alert>}
          {!healthResult && healthLoading && (
            <Box sx={{ display: "flex", alignItems: "center", gap: 1, py: 2 }}>
              <CircularProgress size={18} />
              <Typography variant="body2">Consultando back-end e Supabase…</Typography>
            </Box>
          )}

          {healthResult && (() => {
            const answeredAfterTest = Boolean(
              healthTestStartedAt &&
              healthResult.messages?.lastPingResponseAt &&
              healthResult.messages.lastPingResponseAt >= healthTestStartedAt,
            );
            const diagnosisSeverity =
              healthResult.diagnosis === "needs_pairing" ? "error" :
              healthResult.diagnosis === "decrypt_attention" || healthResult.diagnosis === "not_connected" ? "warning" :
              healthResult.diagnosis === "message_received" ? "success" : "info";
            const diagnosisText: Record<BotHealthResult["diagnosis"], string> = {
              needs_pairing: "O WhatsApp marcou a sessão como desconectada. É necessário parear novamente pelo QR.",
              paused: "O bot está pausado no painel.",
              not_connected: "O bot não está conectado ao WhatsApp. O sistema pode estar tentando reconectar; aguarde um pouco.",
              decrypt_attention: "O bot recebeu uma mensagem que não conseguiu ler depois da última mensagem válida. Faça um novo teste; se isso continuar, o suporte pode recomendar um novo pareamento.",
              message_received: "O bot recebeu e leu uma mensagem nesta sessão.",
              awaiting_message_test: "O painel conseguiu consultar o bot, mas ainda não confirmou o recebimento de uma mensagem nova.",
            };
            const runtimeLabel: Record<string, string> = {
              open: "conectado",
              connecting: "conectando",
              close: "desconectado",
            };

            return (
              <>
                <Alert severity={diagnosisSeverity} sx={{ mb: 2 }}>{diagnosisText[healthResult.diagnosis]}</Alert>
                {healthTestStartedAt && (
                  <Alert severity={answeredAfterTest ? "success" : "info"} sx={{ mb: 2 }}>
                    {answeredAfterTest
                      ? "Teste concluído: o bot recebeu e respondeu ao .ping."
                      : "Aguardando um .ping de uma pessoa autorizada. O resultado atualiza quando o bot responder."}
                  </Alert>
                )}
                <Typography variant="body2" sx={{ mb: 0.75 }}>
                  <strong>Banco:</strong> conectado · <strong>WhatsApp:</strong> {runtimeLabel[healthResult.bot.runtime_status ?? ""] ?? "sem conexão"} · <strong>Tentativas de reconexão:</strong> {healthResult.bot.reconnect_count}
                </Typography>
                <Typography variant="body2" sx={{ mb: 0.75 }}>
                  <strong>Última mensagem recebida:</strong> {formatDate(healthResult.messages?.lastInboundAt ?? null)}
                </Typography>
                <Typography variant="body2" sx={{ mb: 0.75 }}>
                  <strong>Última mensagem lida pelo bot:</strong> {formatDate(healthResult.messages?.lastDecryptedInboundAt ?? null)}
                </Typography>
                <Typography variant="body2" sx={{ mb: 0.75 }}>
                  <strong>Mensagens que o bot não conseguiu ler nesta sessão:</strong> {healthResult.messages?.decryptFailureCount ?? 0}
                  {healthResult.messages?.lastDecryptFailureAt && ` · última: ${formatDate(healthResult.messages.lastDecryptFailureAt)}`}
                </Typography>
                {healthLoading && <Typography variant="caption" color="text.secondary">Atualizando diagnóstico…</Typography>}
              </>
            );
          })()}
        </DialogContent>
        <DialogActions>
          <Button onClick={() => setHealthTarget(null)}>Fechar</Button>
        </DialogActions>
      </Dialog>

      {/* Drawer lateral: lista os consumers (tabela users) escopados ao bot selecionado */}
      <Drawer
        anchor="right"
        open={usersDrawer.open}
        onClose={() => setUsersDrawer((prev) => ({ ...prev, open: false }))}
        PaperProps={{ sx: { width: 420, p: 3 } }}
      >
        <Typography variant="h6" fontWeight={700} mb={0.5}>
          Usuários vinculados
        </Typography>
        <Typography variant="body2" color="text.secondary" mb={2}>
          Bot: <strong>{usersDrawer.botId}</strong>
        </Typography>
        <Divider sx={{ mb: 2 }} />
        {usersDrawer.loading ? (
          <Box sx={{ display: "flex", justifyContent: "center", mt: 4 }}>
            <CircularProgress />
          </Box>
        ) : usersDrawer.users.length === 0 ? (
          <Typography color="text.disabled" align="center" sx={{ mt: 4 }}>
            Nenhum usuário vinculado a este bot.
          </Typography>
        ) : (
          <List disablePadding>
            {usersDrawer.users.map((u, idx) => (
              <Box key={u.lid}>
                <ListItem disablePadding sx={{ py: 1 }}>
                  <ListItemText
                    primary={
                      <Box sx={{ display: "flex", alignItems: "center", gap: 1 }}>
                        <Typography variant="body2" fontWeight={600}>
                          {u.push_name ?? u.lid}
                        </Typography>
                        {u.is_admin && (
                          <Chip label="Admin" color="primary" size="small" />
                        )}
                        {u.is_banned && (
                          <Chip label="Banido" color="error" size="small" />
                        )}
                      </Box>
                    }
                    secondary={
                      <Typography variant="caption" color="text.secondary" sx={{ fontFamily: "monospace" }}>
                        {u.lid}
                        {u.phone_jid ? ` • ${u.phone_jid}` : ""}
                        {` • ${u.command_count} cmds`}
                      </Typography>
                    }
                  />
                </ListItem>
                {/* Separador entre itens, omitido no último para não deixar linha final solta */}
                {idx < usersDrawer.users.length - 1 && <Divider />}
              </Box>
            ))}
          </List>
        )}
      </Drawer>

      <Snackbar
        open={snackbar.open}
        autoHideDuration={4000}
        onClose={() => setSnackbar((s) => ({ ...s, open: false }))}
      >
        <Alert severity={snackbar.severity} onClose={() => setSnackbar((s) => ({ ...s, open: false }))}>
          {snackbar.message}
        </Alert>
      </Snackbar>
    </Box>
  );
}
