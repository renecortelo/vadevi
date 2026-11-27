import { lazy, type ReactNode, Suspense } from "react";
import { useTranslation } from "react-i18next";
import { Navigate, Route, Routes } from "react-router";

import type { FirebaseUser } from "./auth/firebase";
import { AppShell } from "./components/AppShell";
import { ErrorBoundary, ErrorFallback } from "./components/ErrorBoundary";
import { HomePage } from "./pages/HomePage";
import { AboutPage } from "./pages/AboutPage";
import { InfoPage } from "./pages/InfoPage";
import { InvitationAcceptPage } from "./pages/InvitationPage";
import { NewSpacePage } from "./pages/NewSpacePage";
import { SpaceSettingsPage } from "./pages/SpaceSettingsPage";
import { SessionBoundary } from "./session/SessionProvider";
import { OfflineSyncProvider } from "./offline/OfflineSyncProvider";

const DeepTastingPage = lazy(() =>
  import("./pages/DeepTastingPage").then((module) => ({ default: module.DeepTastingPage })),
);
const IdentifyPage = lazy(() =>
  import("./pages/IdentifyPage").then((module) => ({ default: module.IdentifyPage })),
);
const SourcesPage = lazy(() =>
  import("./pages/SourcesPage").then((module) => ({ default: module.SourcesPage })),
);
const DataRightsPage = lazy(() =>
  import("./pages/DataRightsPage").then((module) => ({ default: module.DataRightsPage })),
);
const CellarPage = lazy(() =>
  import("./pages/CellarPage").then((module) => ({ default: module.CellarPage })),
);
const AssistantPage = lazy(() =>
  import("./pages/AssistantPage").then((module) => ({ default: module.AssistantPage })),
);
const NewSessionPage = lazy(() =>
  import("./pages/NewSessionPage").then((module) => ({ default: module.NewSessionPage })),
);
const QuickLogPage = lazy(() =>
  import("./pages/QuickLogPage").then((module) => ({ default: module.QuickLogPage })),
);
const SessionDetailPage = lazy(() =>
  import("./pages/SessionDetailPage").then((module) => ({ default: module.SessionDetailPage })),
);
const SessionsPage = lazy(() =>
  import("./pages/SessionsPage").then((module) => ({ default: module.SessionsPage })),
);
const WineMemoryPage = lazy(() =>
  import("./pages/WineMemoryPage").then((module) => ({ default: module.WineMemoryPage })),
);
const AccessPage = lazy(() =>
  import("./pages/AccessPage").then((module) => ({ default: module.AccessPage })),
);
const TastingNotePage = lazy(() =>
  import("./pages/TastingNotePage").then((module) => ({ default: module.TastingNotePage })),
);
const WineEvidencePage = lazy(() =>
  import("./pages/WineEvidencePage").then((module) => ({ default: module.WineEvidencePage })),
);
const LibraryGrapePage = lazy(() =>
  import("./pages/LibraryGrapePage").then((module) => ({ default: module.LibraryGrapePage })),
);
const LibraryPage = lazy(() =>
  import("./pages/LibraryPage").then((module) => ({ default: module.LibraryPage })),
);
const ProfilePage = lazy(() =>
  import("./pages/ProfilePage").then((module) => ({ default: module.ProfilePage })),
);
const RegionTidyPage = lazy(() =>
  import("./pages/RegionTidyPage").then((module) => ({ default: module.RegionTidyPage })),
);
const StatsPage = lazy(() =>
  import("./pages/StatsPage").then((module) => ({ default: module.StatsPage })),
);
const LibraryGlassPage = lazy(() =>
  import("./pages/LibraryGlassPage").then((module) => ({ default: module.LibraryGlassPage })),
);
const LibraryTopicPage = lazy(() =>
  import("./pages/LibraryTopicPage").then((module) => ({ default: module.LibraryTopicPage })),
);
const LibraryRegionPage = lazy(() =>
  import("./pages/LibraryRegionPage").then((module) => ({ default: module.LibraryRegionPage })),
);
const ShopPage = lazy(() =>
  import("./pages/ShopPage").then((module) => ({ default: module.ShopPage })),
);
const WishlistPage = lazy(() =>
  import("./pages/WishlistPage").then((module) => ({ default: module.WishlistPage })),
);

/**
 * A screen loaded on demand, and kept to itself: the boundary is inside the
 * shell, so a screen that throws — or a chunk the deploy replaced under the
 * open tab — is replaced by an explanation and a way out, with the navigation
 * still there around it.
 */
function DeferredPage({ children }: { children: ReactNode }) {
  const { t } = useTranslation();
  return (
    <ErrorBoundary fallback={(error, reset) => <ErrorFallback error={error} home reset={reset} />}>
      <Suspense
        fallback={
          <section aria-live="polite" className="empty-state">
            <h1>{t("auth.loadingTitle")}</h1>
            <p>{t("auth.loadingBody")}</p>
          </section>
        }
      >
        {children}
      </Suspense>
    </ErrorBoundary>
  );
}

export function AuthenticatedRoutes() {
  return (
    <>
      <Routes>
        <Route element={<InvitationAcceptPage />} path="invitations/:token" />
        <Route element={<AppShell />}>
          <Route index element={<HomePage />} />
          <Route
            element={
              <DeferredPage>
                <QuickLogPage />
              </DeferredPage>
            }
            path="log/new"
          />
          <Route
            element={
              <DeferredPage>
                <IdentifyPage />
              </DeferredPage>
            }
            path="log/identify"
          />
          <Route
            element={
              <DeferredPage>
                <SessionsPage />
              </DeferredPage>
            }
            path="sessions"
          />
          <Route
            element={
              <DeferredPage>
                <NewSessionPage />
              </DeferredPage>
            }
            path="sessions/new"
          />
          <Route
            element={
              <DeferredPage>
                <SessionDetailPage />
              </DeferredPage>
            }
            path="sessions/:sessionId"
          />
          <Route
            element={
              <DeferredPage>
                <DeepTastingPage />
              </DeferredPage>
            }
            path="wines/:wineId/taste"
          />
          <Route
            element={
              <DeferredPage>
                <WineMemoryPage />
              </DeferredPage>
            }
            path="memory"
          />
          <Route
            element={
              <DeferredPage>
                <CellarPage />
              </DeferredPage>
            }
            path="cellar"
          />
          <Route
            element={
              <DeferredPage>
                <WishlistPage />
              </DeferredPage>
            }
            path="wishlist"
          />
          <Route
            element={
              <DeferredPage>
                <ShopPage />
              </DeferredPage>
            }
            path="shop"
          />
          <Route
            element={
              <DeferredPage>
                <TastingNotePage />
              </DeferredPage>
            }
            path="wines/:wineId/tastings/:noteId"
          />
          <Route
            element={
              <DeferredPage>
                <WineEvidencePage />
              </DeferredPage>
            }
            path="wines/:wineId/evidence"
          />
          <Route
            element={
              <DeferredPage>
                <AssistantPage />
              </DeferredPage>
            }
            path="vicenc"
          />
          <Route
            element={
              <DeferredPage>
                <LibraryGrapePage />
              </DeferredPage>
            }
            path="library/grapes/:grapeId"
          />
          <Route
            element={
              <DeferredPage>
                <LibraryGrapePage />
              </DeferredPage>
            }
            path="library/grape"
          />
          <Route
            // The atlas in figures became a tab of the library's own page.
            element={<Navigate replace to="/library?tab=atlas" />}
            path="library/atlas"
          />
          <Route
            // The wheels became a tab of the library's own page.
            element={<Navigate replace to="/library?tab=wheels" />}
            path="library/wheels"
          />
          <Route
            element={
              <DeferredPage>
                <LibraryRegionPage />
              </DeferredPage>
            }
            path="library/regions/:regionId"
          />
          <Route
            element={
              <DeferredPage>
                <LibraryRegionPage />
              </DeferredPage>
            }
            path="library/region"
          />
          <Route
            element={
              <DeferredPage>
                <LibraryPage />
              </DeferredPage>
            }
            path="library"
          />
          <Route
            element={
              <DeferredPage>
                <StatsPage />
              </DeferredPage>
            }
            path="stats"
          />
          <Route
            element={
              <DeferredPage>
                <ProfilePage />
              </DeferredPage>
            }
            path="profile"
          />
          <Route
            element={
              <DeferredPage>
                <RegionTidyPage />
              </DeferredPage>
            }
            path="regions/tidy"
          />
          <Route
            element={
              <DeferredPage>
                <LibraryTopicPage />
              </DeferredPage>
            }
            path="library/topics/:topicId"
          />
          <Route
            element={
              <DeferredPage>
                <LibraryGlassPage />
              </DeferredPage>
            }
            path="library/glasses/:glassId"
          />
          <Route element={<AboutPage />} path="about" />
          <Route
            element={
              <DeferredPage>
                <SourcesPage />
              </DeferredPage>
            }
            path="about/sources"
          />
          <Route element={<SpaceSettingsPage />} path="spaces" />
          <Route
            element={
              <DeferredPage>
                <DataRightsPage />
              </DeferredPage>
            }
            path="settings/data"
          />
          <Route
            element={
              <DeferredPage>
                <AccessPage />
              </DeferredPage>
            }
            path="settings/access"
          />
          <Route element={<NewSpacePage />} path="spaces/new" />
          <Route
            element={<InfoPage bodyKey="pages.notFoundBody" titleKey="pages.notFoundTitle" />}
            path="*"
          />
        </Route>
      </Routes>
    </>
  );
}

/**
 * The whole authenticated subtree, loaded on demand.
 *
 * Keeping this behind a dynamic import moves the session provider, the offline
 * queue, and Dexie out of the initial route graph. A signed-out visitor loads
 * only the sign-in screen, which is what the §18.4 budget measures.
 */
export function AuthenticatedApp({
  signOut,
  user,
}: {
  signOut: () => Promise<void>;
  user: FirebaseUser;
}) {
  return (
    <SessionBoundary signOut={signOut} user={user}>
      <OfflineSyncProvider>
        <AuthenticatedRoutes />
      </OfflineSyncProvider>
    </SessionBoundary>
  );
}
