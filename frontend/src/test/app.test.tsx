import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { createMemoryRouter, RouterProvider } from "react-router";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { OfflineBanner } from "../components/layout/AppShell";
import { colorFor } from "../components/map/ChoroplethMap";
import { ErrorState } from "../components/ui/primitives";
import { ApiError } from "../api/client";
import { cutoffLabel, fmt, fmtSigned } from "../lib/format";
import { routes } from "../routes";
import { AppStateProvider } from "../state/AppState";
import * as fx from "./fixtures";

vi.mock("react-leaflet", () => ({
  MapContainer: ({ children }: { children: React.ReactNode }) => <div data-testid="map">{children}</div>,
  GeoJSON: () => null,
  useMap: () => ({ fitBounds: () => {} }),
}));
vi.mock("virtual:pwa-register", () => ({ registerSW: () => {} }));

const calls: string[] = [];

function mockFetch(overrides: Record<string, unknown> = {}) {
  globalThis.fetch = vi.fn(async (input: RequestInfo | URL) => {
    const url = new URL(String(input));
    calls.push(url.pathname + url.search);
    const path = url.pathname.replace("/api/v1", "");
    const table: Record<string, unknown> = {
      "/campaigns": fx.campaigns, "/metadata": fx.metadata, "/provinces": fx.provinces, "/overview": fx.overview,
      "/geo/units": fx.geo, "/geo/adm2": fx.geo, "/drift": { windows: [] },
      "/data/explorer": { total: 0, offset: 0, limit: 25, rows: [] },
      ...overrides,
    };
    if (path in table) {
      const body = table[path];
      if (body instanceof Response) return body;
      return new Response(JSON.stringify(body), { status: 200, headers: { "Content-Type": "application/json" } });
    }
    return new Response(JSON.stringify({ detail: "not mocked" }), { status: 404 });
  }) as typeof fetch;
}

function renderApp(path = "/") {
  const router = createMemoryRouter(routes, { initialEntries: [path] });
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={qc}>
      <AppStateProvider>
        <RouterProvider router={router} />
      </AppStateProvider>
    </QueryClientProvider>,
  );
}

beforeEach(() => {
  calls.length = 0;
  localStorage.clear();
  mockFetch();
});
afterEach(() => vi.restoreAllMocks());

describe("format", () => {
  it("formats French numbers and signs", () => {
    expect(fmt(12.345)).toBe("12,3");
    expect(fmt(null)).toBe("—");
    expect(fmtSigned(-4.2, 1, " %")).toBe("−4,2 %");
    expect(cutoffLabel("11-30")).toBe("30 nov.");
  });
  it("maps values to legend classes", () => {
    const colors = ["a", "b", "c", "d", "e", "f"];
    expect(colorFor(3, [5, 10, 15, 20, 25], colors)).toBe("a");
    expect(colorFor(12, [5, 10, 15, 20, 25], colors)).toBe("c");
    expect(colorFor(40, [5, 10, 15, 20, 25], colors)).toBe("f");
    expect(colorFor(null, [5], colors)).toBe("#1c2a2c");
  });
});

describe("navigation", () => {
  it("renders the Overview with KPIs from the API and the full sidebar", async () => {
    renderApp("/");
    expect(await screen.findByText("Prévision du Rendement Céréalier par Province")).toBeInTheDocument();
    expect(await screen.findByText(/13,1/)).toBeInTheDocument();
    for (const label of ["Overview", "Agricultural Map", "Yield Forecast", "Climate Intelligence", "Scenario Simulator", "Model Performance", "MLOps Center", "Data Explorer", "Settings"]) {
      expect(screen.getByRole("link", { name: new RegExp(label) })).toBeInTheDocument();
    }
  });

  it("navigates to Data Explorer and applies a filter through the API", async () => {
    renderApp("/");
    await userEvent.click(await screen.findByRole("link", { name: /Data Explorer/ }));
    expect(await screen.findByRole("heading", { name: "Data Explorer" })).toBeInTheDocument();
    await userEvent.selectOptions(screen.getByLabelText("Culture"), "barley");
    await waitFor(() => expect(calls.some((c) => c.includes("/data/explorer") && c.includes("crop=barley"))).toBe(true));
  });

  it("shows a not-found page for unknown routes", async () => {
    renderApp("/nope");
    expect(await screen.findByText("Page introuvable")).toBeInTheDocument();
  });
});

describe("states", () => {
  it("shows an error state with retry when the API fails", async () => {
    mockFetch({ "/overview": new Response(JSON.stringify({ detail: "boom" }), { status: 500 }) });
    renderApp("/");
    expect(await screen.findByText("Impossible de charger les données")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Réessayer/ })).toBeInTheDocument();
  });

  it("explains offline errors", () => {
    render(<ErrorState error={new ApiError(0, "Réseau indisponible")} />);
    expect(screen.getByText(/Hors ligne/)).toBeInTheDocument();
  });

  it("displays the offline banner with the last sync date", async () => {
    localStorage.setItem("cerealis:last-sync", "2026-12-07T10:00:00Z");
    Object.defineProperty(navigator, "onLine", { configurable: true, get: () => false });
    render(<OfflineBanner />);
    expect(screen.getByText(/Hors ligne — données en cache/)).toBeInTheDocument();
    expect(screen.getByText(/dernière synchronisation/)).toBeInTheDocument();
    Object.defineProperty(navigator, "onLine", { configurable: true, get: () => true });
    act(() => window.dispatchEvent(new Event("online")));
  });
});
