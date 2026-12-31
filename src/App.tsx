import AssessmentOutlinedIcon from "@mui/icons-material/AssessmentOutlined";
import HandshakeOutlinedIcon from "@mui/icons-material/HandshakeOutlined";
import ViewModuleOutlinedIcon from "@mui/icons-material/ViewModuleOutlined";
import CalculateOutlinedIcon from "@mui/icons-material/CalculateOutlined";
import Inventory2OutlinedIcon from "@mui/icons-material/Inventory2Outlined";
import LogoutIcon from "@mui/icons-material/Logout";
import MenuIcon from "@mui/icons-material/Menu";
import PointOfSaleOutlinedIcon from "@mui/icons-material/PointOfSaleOutlined";
import PrintOutlinedIcon from "@mui/icons-material/PrintOutlined";
import ReceiptLongOutlinedIcon from "@mui/icons-material/ReceiptLongOutlined";
import SellOutlinedIcon from "@mui/icons-material/LocalOfferOutlined";
import SettingsOutlinedIcon from "@mui/icons-material/SettingsOutlined";
import SpaceDashboardOutlinedIcon from "@mui/icons-material/SpaceDashboardOutlined";
import StorefrontOutlinedIcon from "@mui/icons-material/StorefrontOutlined";
import WarehouseOutlinedIcon from "@mui/icons-material/WarehouseOutlined";
import ViewInArOutlinedIcon from "@mui/icons-material/ViewInArOutlined";
import ThermostatOutlinedIcon from "@mui/icons-material/ThermostatOutlined";
import WidgetsOutlinedIcon from "@mui/icons-material/WidgetsOutlined";
import {
  AppBar,
  Box,
  Divider,
  Drawer,
  IconButton,
  List,
  ListItemButton,
  ListItemIcon,
  ListItemText,
  ListSubheader,
  Stack,
  Toolbar,
  Tooltip,
  Typography,
  useMediaQuery,
  useTheme,
} from "@mui/material";
import { useState, type ReactNode } from "react";
import { Navigate, NavLink, Route, Routes, useLocation } from "react-router-dom";
import { useAuth } from "./auth/AuthProvider";
import { Loading } from "./components/common";
import { ErrorBoundary } from "./components/ErrorBoundary";
import { ThemeToggle } from "./components/ThemeToggle";
import { Brands } from "./pages/Brands";
import { FilamentTypes } from "./pages/FilamentTypes";
import { Calculator } from "./pages/Calculator";
import { Dashboard } from "./pages/Dashboard";
import { Displays } from "./pages/Displays";
import { Equipment } from "./pages/Equipment";
import { Login } from "./pages/Login";
import { Partners } from "./pages/Partners";
import { Prints } from "./pages/Prints";
import { Reports } from "./pages/Reports";
import { Sales } from "./pages/Sales";
import { Settings } from "./pages/Settings";
import { Showcase } from "./pages/Showcase";
import { Spools } from "./pages/Spools";
import { Stock } from "./pages/Stock";
import { Supplies } from "./pages/Supplies";

const DRAWER_WIDTH = 248;

interface Page {
  path: string;
  label: string;
  icon: ReactNode;
  element: ReactNode;
}

type MenuGroup = "Vendas" | "Cadastros";

/**
 * Menu, títulos e rotas. Tela nova = arquivo em pages/ + uma linha aqui.
 * `group` agrupa no menu; `bottom` fixa no rodapé; `hidden` tem rota e título, mas não aparece no menu.
 */
const PAGES: (Page & { group?: MenuGroup; bottom?: boolean; hidden?: boolean })[] = [
  { path: "/", label: "Painel", icon: <SpaceDashboardOutlinedIcon />, element: <Dashboard /> },
  { path: "/vendas", label: "Vendas", group: "Vendas", icon: <PointOfSaleOutlinedIcon />, element: <Sales /> },
  { path: "/orcamentos", label: "Orçamentos", group: "Vendas", icon: <ReceiptLongOutlinedIcon />, element: <Prints /> },
  { path: "/estoque", label: "Estoque", group: "Vendas", icon: <WarehouseOutlinedIcon />, element: <Stock /> },
  { path: "/expositores", label: "Expositores", group: "Vendas", icon: <ViewModuleOutlinedIcon />, element: <Displays /> },
  { path: "/produtos", label: "Produtos", group: "Vendas", icon: <StorefrontOutlinedIcon />, element: <Showcase /> },
  { path: "/carreteis", label: "Carretéis", group: "Cadastros", icon: <WidgetsOutlinedIcon />, element: <Spools /> },
  { path: "/marcas", label: "Marcas", group: "Cadastros", icon: <SellOutlinedIcon />, element: <Brands /> },
  { path: "/tipos-de-filamento", label: "Tipos de filamento", group: "Cadastros", icon: <ThermostatOutlinedIcon />, element: <FilamentTypes /> },
  { path: "/materiais", label: "Materiais", group: "Cadastros", icon: <Inventory2OutlinedIcon />, element: <Supplies /> },
  { path: "/equipamentos", label: "Equipamentos", group: "Cadastros", icon: <PrintOutlinedIcon />, element: <Equipment /> },
  { path: "/parceiros", label: "Parceiros", group: "Cadastros", icon: <HandshakeOutlinedIcon />, element: <Partners /> },
  { path: "/relatorios", label: "Relatórios", icon: <AssessmentOutlinedIcon />, element: <Reports /> },
  { path: "/configuracoes", label: "Configurações", bottom: true, icon: <SettingsOutlinedIcon />, element: <Settings /> },
  { path: "/calcular", label: "Impressão", hidden: true, icon: <CalculateOutlinedIcon />, element: <Calculator /> },
];

/** Endereços antigos continuam funcionando. */
const REDIRECTS: Record<string, string> = { "/vitrine": "/produtos", "/impressoes": "/orcamentos" };

const Brand = () => (
  <Stack direction="row" spacing={1.5} sx={{ alignItems: "center", color: "primary.main" }}>
    <ViewInArOutlinedIcon />
    <Typography variant="h6" component="span" sx={{ color: "text.primary" }}>
      Custo 3D
    </Typography>
  </Stack>
);

const MenuLink = ({ page, onNavigate }: { page: Page; onNavigate: () => void }) => (
  <ListItemButton
    component={NavLink}
    to={page.path}
    end={page.path === "/"}
    onClick={onNavigate}
    sx={{
      borderRadius: 2,
      mb: 0.5,
      "&.active": {
        bgcolor: "action.selected",
        color: "primary.main",
        "& .MuiListItemIcon-root": { color: "primary.main" },
      },
    }}
  >
    <ListItemIcon sx={{ minWidth: 40 }}>{page.icon}</ListItemIcon>
    <ListItemText primary={page.label} />
  </ListItemButton>
);

/** Menu na ordem de PAGES; cada grupo ganha um título na primeira página dele. Configurações fica no rodapé. */
const Navigation = ({ onNavigate }: { onNavigate: () => void }) => {
  const menu = PAGES.filter((page) => !page.hidden && !page.bottom);
  const bottom = PAGES.filter((page) => page.bottom);

  return (
    <Box sx={{ display: "flex", flexDirection: "column", height: "100%" }}>
      <Toolbar>
        <Brand />
      </Toolbar>
      <List sx={{ px: 1.5, flex: 1, overflowY: "auto" }}>
        {menu.map((page, position) => {
          const startsGroup = page.group && menu[position - 1]?.group !== page.group;
          const endsGroup = page.group && menu[position + 1]?.group !== page.group;

          return (
            <Box key={page.path}>
              {startsGroup && (
                <ListSubheader disableSticky sx={{ bgcolor: "transparent", lineHeight: 2.5, px: 1.5, mt: 1 }}>
                  {page.group}
                </ListSubheader>
              )}
              <MenuLink page={page} onNavigate={onNavigate} />
              {endsGroup && <Divider sx={{ my: 1 }} />}
            </Box>
          );
        })}
      </List>
      <List sx={{ px: 1.5, borderTop: 1, borderColor: "divider" }}>
        {bottom.map((page) => (
          <MenuLink key={page.path} page={page} onNavigate={onNavigate} />
        ))}
      </List>
    </Box>
  );
};

const AppShell = () => {
  const { user, logout } = useAuth();
  const theme = useTheme();
  const isDesktop = useMediaQuery(theme.breakpoints.up("md"));
  const [mobileOpen, setMobileOpen] = useState(false);
  const location = useLocation();

  const currentPage = PAGES.find((page) =>
    page.path === "/"
      ? location.pathname === "/"
      : location.pathname.startsWith(page.path),
  );

  return (
    <Box sx={{ display: "flex", minHeight: "100vh" }}>
      <Drawer
        variant={isDesktop ? "permanent" : "temporary"}
        open={isDesktop || mobileOpen}
        onClose={() => setMobileOpen(false)}
        sx={{
          width: { md: DRAWER_WIDTH },
          flexShrink: 0,
          "& .MuiDrawer-paper": { width: DRAWER_WIDTH, borderRight: 1, borderColor: "divider" },
        }}
      >
        <Navigation onNavigate={() => setMobileOpen(false)} />
      </Drawer>

      <Box sx={{ flex: 1, minWidth: 0 }}>
        <AppBar
          position="sticky"
          elevation={0}
          color="inherit"
          sx={{ bgcolor: "background.default", borderBottom: 1, borderColor: "divider" }}
        >
          <Toolbar sx={{ gap: 1 }}>
            {!isDesktop && (
              <IconButton edge="start" onClick={() => setMobileOpen(true)} aria-label="Abrir menu">
                <MenuIcon />
              </IconButton>
            )}
            <Typography variant="subtitle1" sx={{ flex: 1, fontWeight: 500 }} noWrap>
              {currentPage?.label ?? "Custo 3D"}
            </Typography>
            <ThemeToggle />
            <Typography variant="body2" sx={{ color: "text.secondary", display: { xs: "none", sm: "block" } }}>
              {user?.name}
            </Typography>
            <Tooltip title="Sair">
              <IconButton onClick={logout}>
                <LogoutIcon />
              </IconButton>
            </Tooltip>
          </Toolbar>
        </AppBar>

        <Box component="main" sx={{ p: { xs: 2, sm: 3 }, maxWidth: 1280, mx: "auto" }}>
          <ErrorBoundary key={location.pathname}>
            <Routes>
              {PAGES.map((page) => (
                <Route key={page.path} path={page.path} element={page.element} />
              ))}
              {Object.entries(REDIRECTS).map(([from, to]) => (
                <Route key={from} path={from} element={<Navigate to={to} replace />} />
              ))}
              {/* Mesma calculadora, carregando uma impressão existente para editar. */}
              <Route path="/calcular/:id" element={<Calculator />} />
            </Routes>
          </ErrorBoundary>
        </Box>
      </Box>
    </Box>
  );
};

/** Sem sessão mostra o login; com sessão, o app. */
export const App = () => {
  const { user, checking } = useAuth();

  if (checking) {
    return <Loading />;
  }

  return user ? <AppShell /> : <Login />;
};
