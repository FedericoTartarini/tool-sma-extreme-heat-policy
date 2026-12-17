import "@mantine/core/styles.css";
import "maplibre-gl/dist/maplibre-gl.css";
import "@/app/mantineOverrides.css";

import { MantineProvider } from "@mantine/core";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { NuqsAdapter } from "nuqs/adapters/react-router/v7";
import { lazy, useEffect } from "react";
import { I18nextProvider, useTranslation } from "react-i18next";
import {
  createBrowserRouter,
  Navigate,
  RouterProvider,
} from "react-router-dom";
import { SiteShell } from "@/app/layout/SiteShell";
import { appTheme } from "@/config/mantineTheme";
import { i18n } from "@/i18n/i18n";
import { resolveSupportedLanguage } from "@/i18n/language";

// Each page is its own chunk, downloaded the first time it is shown, so the
// first visit does not load the dashboard's or the About page's code. The
// Suspense boundary in SiteShell shows a loader while a chunk downloads.
const HomePage = lazy(() =>
  import("@/pages/HomePage").then((m) => ({ default: m.HomePage })),
);
const AboutPage = lazy(() =>
  import("@/pages/AboutPage").then((m) => ({ default: m.AboutPage })),
);
const DashboardPage = lazy(() =>
  import("@/pages/DashboardPage").then((m) => ({ default: m.DashboardPage })),
);
const DetailedRecommendationsPage = lazy(() =>
  import("@/pages/DetailedRecommendationsPage").then((m) => ({
    default: m.DetailedRecommendationsPage,
  })),
);

const routerBasename =
  import.meta.env.BASE_URL === "/"
    ? "/"
    : import.meta.env.BASE_URL.replace(/\/$/, "");

const router = createBrowserRouter(
  [
    {
      path: "/",
      element: <SiteShell />,
      children: [
        {
          index: true,
          element: <HomePage />,
        },
        {
          path: "about",
          element: <AboutPage />,
        },
        {
          path: "dashboard",
          element: <DashboardPage />,
        },
        {
          path: "detailed-recommendations",
          element: <DetailedRecommendationsPage />,
        },
        {
          path: "*",
          element: <Navigate to="/" replace />,
        },
      ],
    },
  ],
  {
    basename: routerBasename,
  },
);

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      retry: false,
      refetchOnWindowFocus: false,
    },
    mutations: {
      retry: false,
    },
  },
});

function AppContent() {
  const { i18n, t } = useTranslation();

  useEffect(() => {
    document.title = t("app.title");
    document.documentElement.lang = resolveSupportedLanguage(
      i18n.resolvedLanguage,
    );
  }, [i18n.resolvedLanguage, t]);

  return (
    <NuqsAdapter>
      <RouterProvider router={router} />
    </NuqsAdapter>
  );
}

function App() {
  return (
    <QueryClientProvider client={queryClient}>
      <MantineProvider theme={appTheme} forceColorScheme="light">
        <I18nextProvider i18n={i18n}>
          <AppContent />
        </I18nextProvider>
      </MantineProvider>
    </QueryClientProvider>
  );
}

export default App;
