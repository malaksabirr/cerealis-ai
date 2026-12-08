import { lazy } from "react";
import { AppShell } from "./components/layout/AppShell";

const Overview = lazy(() => import("./pages/Overview"));
const MapPage = lazy(() => import("./pages/MapPage"));
const Forecast = lazy(() => import("./pages/Forecast"));
const Climate = lazy(() => import("./pages/Climate"));
const Scenarios = lazy(() => import("./pages/Scenarios"));
const Performance = lazy(() => import("./pages/Performance"));
const Mlops = lazy(() => import("./pages/Mlops"));
const DataExplorer = lazy(() => import("./pages/DataExplorer"));
const SettingsPage = lazy(() => import("./pages/Settings"));
const NotFound = lazy(() => import("./pages/NotFound"));

export const routes = [
  {
    path: "/",
    element: <AppShell />,
    children: [
      { index: true, element: <Overview /> },
      { path: "map", element: <MapPage /> },
      { path: "forecast", element: <Forecast /> },
      { path: "climate", element: <Climate /> },
      { path: "scenarios", element: <Scenarios /> },
      { path: "performance", element: <Performance /> },
      { path: "mlops", element: <Mlops /> },
      { path: "data", element: <DataExplorer /> },
      { path: "settings", element: <SettingsPage /> },
      { path: "*", element: <NotFound /> },
    ],
  },
];
