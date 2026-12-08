import { useEffect, useState } from "react";
import {
  Box,
  Typography,
  Table,
  TableBody,
  TableCell,
  TableContainer,
  TableHead,
  TableRow,
  Paper,
  CircularProgress,
  Alert,
  TextField,
  InputAdornment,
  IconButton,
  Snackbar,
  Dialog,
  DialogTitle,
  DialogContent,
  DialogContentText,
  DialogActions,
  Button,
  FormControl,
  InputLabel,
  MenuItem,
  Select,
  Tooltip,
  TablePagination,
} from "@mui/material";
import SearchIcon from "@mui/icons-material/Search";
import DeleteIcon from "@mui/icons-material/Delete";
import AddIcon from "@mui/icons-material/Add";
import HelpOutlineIcon from "@mui/icons-material/HelpOutline";
import CopyableValue from "../components/CopyableValue";
import SortableHeader from "../components/SortableHeader";
import { useTableView } from "../lib/tableView";
import { supabase } from "../lib/supabase";
import { formatUiErrorMessage } from "../lib/uiError.ts";
import type { Bot, User, UserAllowedGroup } from "../types/database";

type GroupRow = UserAllowedGroup & {
  resolved_lid?: string | null;
  resolved_user_name?: string | null;
};

export default function GroupsPage() {
  const [groups, setGroups] = useState<GroupRow[]>([]);
  const [users, setUsers] = useState<User[]>([]);
  // Lista de bots usada para popular o dropdown de filtro
  const [bots, setBots] = useState<Bot[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [search, setSearch] = useState("");
  // bot_id selecionado no dropdown; string vazia = sem filtro (todos os bots)
  const [botFilter, setBotFilter] = useState("");

  // Add dialog
  const [addOpen, setAddOpen] = useState(false);
  const [newBotId, setNewBotId] = useState("");
  const [newUserId, setNewUserId] = useState("");
  const [newGroupId, setNewGroupId] = useState("");
  const [addSaving, setAddSaving] = useState(false);

  // Delete dialog
  const [deleteTarget, setDeleteTarget] = useState<GroupRow | null>(null);

  const [snackbar, setSnackbar] = useState<{ open: boolean; message: string; severity: "success" | "error" }>({
    open: false,
    message: "",
    severity: "success",
  });

  async function fetchGroups() {
    setLoading(true);
    // Busca grupos e bots em paralelo para não fazer duas roundtrips sequenciais
    const [groupsRes, botsRes, usersRes] = await Promise.all([
      supabase.from("user_allowed_groups").select("*").order("created_at", { ascending: false }),
      // Só o campo id é necessário para popular o dropdown de filtro
      supabase.from("bots").select("id").order("id"),
      supabase.from("users").select("id, bot_id, lid, push_name"),
    ]);

    if (groupsRes.error) {
      setError(formatUiErrorMessage("carregar os grupos permitidos", groupsRes.error.message));
    } else {
      const usersByBotAndId = new Map<string, { lid: string; name: string | null }>();
      if (!usersRes.error && usersRes.data) {
        for (const user of usersRes.data as Array<{ id: number; bot_id: string; lid: string; push_name: string | null }>) {
          usersByBotAndId.set(`${user.bot_id}:${user.id}`, { lid: user.lid, name: user.push_name ?? null });
        }
        setUsers(usersRes.data as User[]);
      }

      const mapped = ((groupsRes.data ?? []) as UserAllowedGroup[]).map((group) => ({
        ...group,
        resolved_lid: (
          group.bot_id && group.user_id !== undefined
            ? usersByBotAndId.get(`${group.bot_id}:${group.user_id}`)?.lid
            : undefined
        ) ?? group.lid ?? null,
        resolved_user_name: (
          group.bot_id && group.user_id !== undefined
            ? usersByBotAndId.get(`${group.bot_id}:${group.user_id}`)?.name
            : undefined
        ) ?? null,
      }));
      setGroups(mapped);
    }
    if (!botsRes.error && botsRes.data) {
      setBots(botsRes.data as Bot[]);
    }
    setLoading(false);
  }

  useEffect(() => {
    fetchGroups();
  }, []);

  const usersForSelectedBot = users
    .filter((u) => u.bot_id === newBotId && typeof u.id === "number")
    .sort((a, b) => (a.push_name ?? a.lid).localeCompare(b.push_name ?? b.lid));

  function getUserLabel(user: User) {
    const name = user.push_name?.trim();
    return name ? `${name} (${user.lid})` : `Sem nome (${user.lid})`;
  }

  async function handleAdd() {
    if (!newBotId || !newUserId || !newGroupId.trim()) return;
    setAddSaving(true);

    const selectedUser = usersForSelectedBot.find((u) => String(u.id) === newUserId);
    if (!selectedUser?.id) {
      setAddSaving(false);
      setSnackbar({
        open: true,
        message: "Selecione um usuário válido do bot para vincular o grupo.",
        severity: "error",
      });
      return;
    }

    const normalizedLid = selectedUser.lid;
    const normalizedGroupId = newGroupId.trim();

    let insertError: { message: string } | null = null;
    const basePayload = {
      bot_id: newBotId,
      user_id: selectedUser.id,
      group_id: normalizedGroupId,
    };

    const firstAttempt = await supabase.from("user_allowed_groups").insert(basePayload);
    if (firstAttempt.error) {
      const lower = firstAttempt.error.message.toLowerCase();
      const needsLegacyLid =
        lower.includes("null value in column \"lid\"") &&
        lower.includes("not-null constraint");

      if (needsLegacyLid) {
        const secondAttempt = await supabase
          .from("user_allowed_groups")
          .insert({ ...basePayload, lid: normalizedLid });
        insertError = secondAttempt.error;
      } else {
        insertError = firstAttempt.error;
      }
    }

    setAddSaving(false);

    if (insertError) {
      setSnackbar({ open: true, message: formatUiErrorMessage("adicionar o grupo permitido", insertError.message), severity: "error" });
    } else {
      setSnackbar({ open: true, message: "Grupo adicionado com sucesso!", severity: "success" });
      setAddOpen(false);
      setNewBotId("");
      setNewUserId("");
      setNewGroupId("");
      fetchGroups();
    }
  }

  async function handleDelete() {
    if (!deleteTarget) return;
    const { error } = await supabase.from("user_allowed_groups").delete().eq("id", deleteTarget.id);
    setDeleteTarget(null);

    if (error) {
      setSnackbar({ open: true, message: formatUiErrorMessage("remover o vínculo de grupo", error.message), severity: "error" });
    } else {
      setSnackbar({ open: true, message: "Vínculo removido!", severity: "success" });
      fetchGroups();
    }
  }

  // Filtragem local: escopo de bot primeiro, depois busca por texto
  const filtered = groups.filter(
    (g) =>
      (botFilter === "" || g.bot_id === botFilter) &&
      ((g.resolved_lid ?? g.lid ?? "").includes(search) || g.group_id.includes(search))
  );
  const table = useTableView(filtered);

  if (loading) {
    return (
      <Box sx={{ display: "flex", justifyContent: "center", mt: 8 }}>
        <CircularProgress />
      </Box>
    );
  }

  if (error) {
    return (
      <Alert severity="error">{error}</Alert>
    );
  }

  return (
    <Box>
      <Box sx={{ display: "flex", alignItems: "center", justifyContent: "space-between", mb: 2 }}>
        <Typography variant="h5">
          Grupos Permitidos ({filtered.length})
        </Typography>
        <Button variant="contained" startIcon={<AddIcon />} onClick={() => setAddOpen(true)}>
          Adicionar
        </Button>
      </Box>

      <Box sx={{ display: "flex", gap: 2, mb: 2, alignItems: "center", flexWrap: "wrap" }}>
        <TextField
          size="small"
          placeholder="Buscar por LID ou ID do grupo..."
          value={search}
          onChange={(e) => { setSearch(e.target.value); table.setPage(0); }}
          sx={{ width: 320 }}
          slotProps={{
            input: {
              startAdornment: (
                <InputAdornment position="start">
                  <SearchIcon />
                </InputAdornment>
              ),
            },
          }}
        />
        {/* Dropdown de filtro por bot_id — isolamento visual por instância (roadmap 5.1) */}
        <FormControl size="small" sx={{ minWidth: 200 }}>
          <InputLabel>Bot</InputLabel>
          <Select
            value={botFilter}
            label="Bot"
            onChange={(e) => { setBotFilter(e.target.value); table.setPage(0); }}
          >
            {/* Opção padrão: exibe registros de todos os bots */}
            <MenuItem value="">Todos os bots</MenuItem>
            {bots.map((b) => (
              <MenuItem key={b.id} value={b.id}>
                {b.id}
              </MenuItem>
            ))}
          </Select>
        </FormControl>
      </Box>

      <TableContainer component={Paper} variant="outlined">
        <Table size="small">
          <TableHead>
            <TableRow>
              <TableCell>Ações</TableCell>
              <SortableHeader label="ID" active={table.sortKey === "id"} direction={table.sortOrder} onClick={() => table.requestSort("id")} />
              <SortableHeader label="LID do Usuário" active={table.sortKey === "resolved_lid"} direction={table.sortOrder} onClick={() => table.requestSort("resolved_lid")} />
              <SortableHeader label="Nome do Usuário" active={table.sortKey === "resolved_user_name"} direction={table.sortOrder} onClick={() => table.requestSort("resolved_user_name")} />
              <SortableHeader label="ID do Grupo" active={table.sortKey === "group_id"} direction={table.sortOrder} onClick={() => table.requestSort("group_id")} />
              <SortableHeader label="Criado em" active={table.sortKey === "created_at"} direction={table.sortOrder} onClick={() => table.requestSort("created_at")} />
            </TableRow>
          </TableHead>
          <TableBody>
            {table.rows.map((group) => (
              <TableRow key={group.id} hover>
                <TableCell>
                  <IconButton size="small" onClick={() => setDeleteTarget(group)} title="Deletar" color="error">
                    <DeleteIcon fontSize="small" />
                  </IconButton>
                </TableCell>
                <TableCell>{group.id}</TableCell>
                <TableCell sx={{ fontFamily: "monospace", fontSize: 13 }}>
                  <CopyableValue value={group.resolved_lid ?? group.lid} />
                </TableCell>
                <TableCell>
                  {group.resolved_user_name ?? "—"}
                </TableCell>
                <TableCell sx={{ fontFamily: "monospace", fontSize: 13 }}>
                  <CopyableValue value={group.group_id} />
                </TableCell>
                <TableCell>
                  {new Date(group.created_at).toLocaleString("pt-BR")}
                </TableCell>
              </TableRow>
            ))}
            {table.count === 0 && (
              <TableRow>
                <TableCell colSpan={6} align="center" sx={{ py: 4 }}>
                  Nenhum grupo encontrado.
                </TableCell>
              </TableRow>
            )}
          </TableBody>
        </Table>
      </TableContainer>
      <TablePagination component="div" count={table.count} page={table.page} rowsPerPage={table.rowsPerPage} rowsPerPageOptions={[10, 25, 50, 100]} onPageChange={(_, page) => table.setPage(page)} onRowsPerPageChange={(event) => table.setRowsPerPage(Number(event.target.value))} labelRowsPerPage="Linhas por página:" labelDisplayedRows={({ from, to, count }) => `${from}–${to} de ${count}`} />

      {/* Add dialog */}
      <Dialog open={addOpen} onClose={() => setAddOpen(false)} maxWidth="sm" fullWidth>
        <DialogTitle sx={{ display: "flex", alignItems: "center", gap: 1 }}>
          Adicionar Grupo Permitido
          <Tooltip
            title="Cada permissão vincula um usuário (LID) a um grupo específico. Isso define em quais grupos aquele usuário pode interagir com o bot. Um mesmo usuário pode ter acesso a vários grupos."
            arrow
            placement="right"
          >
            <HelpOutlineIcon sx={{ fontSize: 20, color: "text.secondary", cursor: "help" }} />
          </Tooltip>
        </DialogTitle>
        <DialogContent sx={{ display: "flex", flexDirection: "column", gap: 2, pt: "16px !important" }}>
          <FormControl size="small" fullWidth required>
            <InputLabel>Bot</InputLabel>
            <Select
              value={newBotId}
              label="Bot"
              onChange={(e) => {
                setNewBotId(e.target.value);
                setNewUserId("");
              }}
            >
              <MenuItem value=""><em>Selecione um bot</em></MenuItem>
              {bots.map((b) => (
                <MenuItem key={b.id} value={b.id}>
                  {b.id}
                </MenuItem>
              ))}
            </Select>
          </FormControl>
          <FormControl size="small" fullWidth required disabled={!newBotId}>
            <InputLabel>Usuário do Bot</InputLabel>
            <Select
              value={newUserId}
              label="Usuário do Bot"
              onChange={(e) => setNewUserId(e.target.value)}
              renderValue={(selected) => {
                const selectedUser = usersForSelectedBot.find((u) => String(u.id) === selected);
                return selectedUser ? getUserLabel(selectedUser) : "";
              }}
            >
              <MenuItem value=""><em>{newBotId ? "Selecione um usuário" : "Escolha um bot primeiro"}</em></MenuItem>
              {usersForSelectedBot.map((u) => (
                <MenuItem key={u.id} value={String(u.id)}>
                  {getUserLabel(u)}
                </MenuItem>
              ))}
            </Select>
          </FormControl>
          <TextField
            label="ID do Grupo"
            value={newGroupId}
            onChange={(e) => setNewGroupId(e.target.value)}
            size="small"
            fullWidth
            placeholder="Ex: 120363044025@g.us"
            InputProps={{
              endAdornment: (
                <InputAdornment position="end">
                  <Tooltip title="Adicione o bot ao grupo e envie .meuid nele. O bot responderá com o ID do grupo." arrow>
                    <IconButton size="small" edge="end" aria-label="Como obter o ID do grupo">
                      <HelpOutlineIcon fontSize="small" />
                    </IconButton>
                  </Tooltip>
                </InputAdornment>
              ),
            }}
          />
        </DialogContent>
        <DialogActions>
          <Button onClick={() => setAddOpen(false)}>Cancelar</Button>
          <Button onClick={handleAdd} variant="contained" disabled={addSaving || !newBotId || !newUserId || !newGroupId.trim()}>
            {addSaving ? "Salvando..." : "Adicionar"}
          </Button>
        </DialogActions>
      </Dialog>

      {/* Confirm delete dialog */}
      <Dialog open={!!deleteTarget} onClose={() => setDeleteTarget(null)}>
        <DialogTitle>Confirmar exclusão</DialogTitle>
        <DialogContent>
          <DialogContentText>
            Remover o vínculo do LID <strong>{deleteTarget?.resolved_lid ?? deleteTarget?.lid ?? "—"}</strong> com o grupo <strong>{deleteTarget?.group_id}</strong>?
          </DialogContentText>
        </DialogContent>
        <DialogActions>
          <Button onClick={() => setDeleteTarget(null)}>Cancelar</Button>
          <Button onClick={handleDelete} color="error" variant="contained">Deletar</Button>
        </DialogActions>
      </Dialog>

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
