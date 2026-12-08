import { useEffect, useState } from "react";
import { Box, Button, CircularProgress } from "@mui/material";
import type { Session } from "@supabase/supabase-js";
import Sidebar from "./components/Sidebar";
import DashboardPage from "./pages/DashboardPage";
import UsersPage from "./pages/UsersPage";
import CommandsPage from "./pages/CommandsPage";
import GroupsPage from "./pages/GroupsPage";
import PairingPage from "./pages/PairingPage";
import BotsPage from "./pages/BotsPage";
import RolesPage from "./pages/RolesPage";
import LoginPage from "./pages/LoginPage.tsx";
import { supabase } from "./lib/supabase";
import type { AppThemeMode } from "./theme";

interface AppProps {
  themeMode: AppThemeMode;
  onToggleThemeMode: () => void;
}

interface AppRoute {
  page: string;
  selectedBotId?: string;
}

const APP_PAGES = new Set(["dashboard", "users", "commands", "groups", "bots", "roles"]);

// Converte a rota da URL em página e mantém o bot selecionado no link de pareamento.
function routeFromHash(hash: string): AppRoute {
  const segments = hash.replace(/^#\/?/, "").split("/").filter(Boolean);

  if (segments[0] === "bots" && segments[2] === "pairing") {
    try {
      const botId = decodeURIComponent(segments[1] ?? "");
      if (botId) return { page: "pairing", selectedBotId: botId };
    } catch {
      return { page: "dashboard" };
    }
  }

  if (segments[0] === "pairing") return { page: "pairing" };
  if (APP_PAGES.has(segments[0] ?? "")) return { page: segments[0] };
  return { page: "dashboard" };
}

// Gera uma URL que pode ser recarregada, compartilhada e navegada pelo histórico do navegador.
function hashForPage(page: string, botId?: string): string {
  if (page === "pairing" && botId) return `#/bots/${encodeURIComponent(botId)}/pairing`;
  return `#/${page}`;
}

function App({ themeMode, onToggleThemeMode }: AppProps) {
  const initialRoute = routeFromHash(window.location.hash);
  const [session, setSession] = useState<Session | null>(null);
  // true enquanto a sessão ainda não foi verificada — evita piscar a tela de login
  const [checkingAuth, setCheckingAuth] = useState(true);
  const [page, setPage] = useState(initialRoute.page);
  const [sidebarOpen, setSidebarOpen] = useState(true);
  const [selectedBotId, setSelectedBotId] = useState<string | undefined>(initialRoute.selectedBotId);

  useEffect(() => {
    const syncRoute = () => {
      const route = routeFromHash(window.location.hash);
      const canonicalHash = hashForPage(route.page, route.selectedBotId);
      if (window.location.hash !== canonicalHash) {
        window.history.replaceState(null, "", `${window.location.pathname}${window.location.search}${canonicalHash}`);
      }
      setPage(route.page);
      setSelectedBotId(route.selectedBotId);
    };
    syncRoute();
    window.addEventListener("hashchange", syncRoute);
    return () => window.removeEventListener("hashchange", syncRoute);
  }, []);

  useEffect(() => {
    // Guard para evitar setState em componente desmontado durante leitura assíncrona
    let mounted = true;

    void supabase.auth.getSession().then(({ data }) => {
      if (!mounted) return;
      setSession(data.session ?? null);
      setCheckingAuth(false);
    });

    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((_event, nextSession) => {
      setSession(nextSession);
      setCheckingAuth(false);
    });

    return () => {
      mounted = false;
      subscription.unsubscribe();
    };
  }, []);

  function handleNavigate(p: string) {
    const nextHash = hashForPage(p);
    if (window.location.hash === nextHash) {
      const route = routeFromHash(nextHash);
      setPage(route.page);
      setSelectedBotId(route.selectedBotId);
      return;
    }
    window.location.hash = nextHash;
  }

  // Chamado por BotsPage ao clicar em "Parear": pré-preenche o bot_id na PairingPage
  function handlePairBot(botId: string) {
    const nextHash = hashForPage("pairing", botId);
    if (window.location.hash === nextHash) return;
    window.location.hash = nextHash;
  }

  function renderPage() {
    switch (page) {
      case "dashboard":
        return <DashboardPage />;
      case "users":
        return <UsersPage />;
      case "commands":
        return <CommandsPage />;
      case "groups":
        return <GroupsPage />;
      case "bots":
        return <BotsPage onPairBot={handlePairBot} />;
      case "roles":
        return <RolesPage />;
      default:
        return <DashboardPage />;
    }
  }

  async function handleLogout() {
    await supabase.auth.signOut();
    setSelectedBotId(undefined);
    setPage("dashboard");
    window.history.replaceState(null, "", `${window.location.pathname}${window.location.search}#/dashboard`);
  }

  if (checkingAuth) {
    return (
      <Box
        sx={{
          minHeight: "100vh",
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
        }}
      >
        <CircularProgress />
      </Box>
    );
  }

  if (!session) {
    return <LoginPage />;
  }

  return (
    <Box sx={{ display: "flex", bgcolor: "background.default", color: "text.primary" }}>
      <Sidebar
        open={sidebarOpen}
        onToggle={() => setSidebarOpen((prev) => !prev)}
        currentPage={page === "pairing" ? "bots" : page}
        onNavigate={handleNavigate}
        themeMode={themeMode}
        onToggleThemeMode={onToggleThemeMode}
      />
      <Box
        component="main"
        sx={{
          flexGrow: 1,
          p: 3,
          transition: "padding 300ms cubic-bezier(0.4, 0, 0.2, 1)",
          minHeight: "100vh",
          bgcolor: "background.default",
        }}
      >
        <Box sx={{ display: "flex", justifyContent: "flex-end", mb: 2 }}>
          <Button variant="outlined" size="small" onClick={() => void handleLogout()}>
            Sair
          </Button>
        </Box>
        {page === "pairing" ? <PairingPage key={selectedBotId ?? "default"} botId={selectedBotId} /> : renderPage()}
      </Box>
    </Box>
  );
}

export default App;
