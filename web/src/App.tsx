import { Navigate, Outlet, RouterProvider, ScrollRestoration, createHashRouter, useLocation } from "react-router-dom";
import { AuthProvider, useAuth } from "./data/auth";
import { DataProvider } from "./data/store";
import { Layout } from "./components/Layout";
import { UsageAnalytics } from "./components/analytics";
import { GuestFeature } from "./components/guest";
import { Logo } from "./components/Icon";
import { Spinner, ToastProvider } from "./components/ui";
import { AuthPage } from "./pages/AuthPage";
import { HomePage } from "./pages/HomePage";
import { WelcomePage } from "./pages/WelcomePage";
import { ExplorePage } from "./pages/ExplorePage";
import { PoseDetailPage } from "./pages/PoseDetailPage";
import { SequencesPage } from "./pages/sequences/SequencesPage";
import { SequenceEditorPage } from "./pages/sequences/SequenceEditorPage";
import { GuidedBuilderPage } from "./pages/sequences/GuidedBuilderPage";
import { PracticePage } from "./pages/practice/PracticePage";
import { TemplatesPage } from "./pages/templates/TemplatesPage";
import { TemplateDetailPage } from "./pages/templates/TemplateDetailPage";
import { TemplateEditorPage } from "./pages/templates/TemplateEditorPage";
import { CommunityPage } from "./pages/community/CommunityPage";
import { SharedSequencePage } from "./pages/community/SharedSequencePage";
import { PostPage } from "./pages/community/PostPage";
import { ProfilePage } from "./pages/ProfilePage";
import { PremiumPage } from "./pages/PremiumPage";
import { WatchPage } from "./pages/WatchPage";

function Splash() {
  return (
    <div className="splash">
      <Logo size={56} />
      <Spinner />
    </div>
  );
}

/** Anyone can look around: guests get the pose library, and screens that need an account explain themselves */
function Visitor() {
  const { user, loading } = useAuth();
  if (loading) return <Splash />;
  return (
    <DataProvider key={user?.uid ?? "guest"}>
      <Outlet />
    </DataProvider>
  );
}

/** Screens with nothing to show a guest; they're sent to sign in and brought back */
function SignedIn() {
  const { user } = useAuth();
  const location = useLocation();
  if (!user) return <Navigate to={`/signin?next=${encodeURIComponent(location.pathname + location.search)}`} replace />;
  return <Outlet />;
}

/** A feature that needs an account; guests see what it does and how to get it */
function AccountFeature({ feature }: { feature: "sequences" | "community" }) {
  const { user } = useAuth();
  return user ? <Outlet /> : <GuestFeature feature={feature} />;
}

function Home() {
  const { user } = useAuth();
  return user ? <HomePage /> : <WelcomePage />;
}

function SignedOut({ mode }: { mode: "signin" | "signup" | "reset" }) {
  const { user, loading } = useAuth();
  const location = useLocation();
  if (loading) return <Splash />;
  if (user && mode !== "reset") {
    const next = new URLSearchParams(location.search).get("next");
    return <Navigate to={next && next.startsWith("/") ? next : "/"} replace />;
  }
  return <AuthPage mode={mode} />;
}

function Root() {
  return (
    <>
      <ScrollRestoration />
      <Outlet />
      <UsageAnalytics />
    </>
  );
}

const router = createHashRouter([
  // The 3D demo alone, for the iPhone app: no menus, and no analytics choice to make
  { element: <Visitor />, children: [{ path: "/watch", element: <WatchPage /> }] },
  {
    element: <Root />,
    children: [
      { path: "/signin", element: <SignedOut mode="signin" /> },
      { path: "/signup", element: <SignedOut mode="signup" /> },
      { path: "/reset", element: <SignedOut mode="reset" /> },
      {
        element: <Visitor />,
        children: [
          {
            element: <Layout />,
            children: [
              { path: "/", element: <Home /> },
              { path: "/explore", element: <ExplorePage /> },
              { path: "/poses/:poseId", element: <PoseDetailPage /> },
              { path: "/templates", element: <TemplatesPage /> },
              { path: "/templates/:templateId", element: <TemplateDetailPage /> },
              { path: "/premium", element: <PremiumPage /> },
              {
                element: <AccountFeature feature="sequences" />,
                children: [
                  { path: "/sequences", element: <SequencesPage /> },
                  { path: "/sequences/new", element: <SequenceEditorPage /> },
                  { path: "/sequences/guided", element: <GuidedBuilderPage /> },
                  { path: "/sequences/:sequenceId", element: <SequenceEditorPage /> },
                ],
              },
              {
                element: <AccountFeature feature="community" />,
                children: [
                  { path: "/community", element: <CommunityPage /> },
                  { path: "/community/sequences/:sharedId", element: <SharedSequencePage /> },
                  { path: "/community/posts/:postId", element: <PostPage /> },
                ],
              },
              {
                element: <SignedIn />,
                children: [
                  { path: "/profile", element: <ProfilePage /> },
                  { path: "/templates/new", element: <TemplateEditorPage /> },
                  { path: "/templates/:templateId/edit", element: <TemplateEditorPage /> },
                ],
              },
            ],
          },
          {
            element: <SignedIn />,
            children: [
              { path: "/practice/shared/:sequenceId", element: <PracticePage shared /> },
              { path: "/practice/template/:sequenceId", element: <PracticePage template /> },
              { path: "/practice/:sequenceId", element: <PracticePage /> },
            ],
          },
        ],
      },
      { path: "*", element: <Navigate to="/" replace /> },
    ],
  },
]);

export function App() {
  return (
    <AuthProvider>
      <ToastProvider>
        <RouterProvider router={router} />
      </ToastProvider>
    </AuthProvider>
  );
}
