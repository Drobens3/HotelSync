import { Outlet, createBrowserRouter, createMemoryRouter, type RouteObject } from "react-router-dom";
import { AuthProvider } from "./lib/auth";
import { AppShell } from "./components/AppShell";
import { PublicOnly, RequireAuth, RequireMembership, RequireSuperAdmin } from "./components/Guards";
import Landing from "./routes/Landing";
import Login from "./routes/Login";
import Signup from "./routes/Signup";
import ResetPassword from "./routes/ResetPassword";
import AuthCallback from "./routes/AuthCallback";
import UpdatePassword from "./routes/UpdatePassword";
import Onboarding from "./routes/Onboarding";
import Dashboard from "./routes/Dashboard";
import Rooms from "./routes/Rooms";
import Settings from "./routes/Settings";
import Admin from "./routes/Admin";
import NotFound from "./routes/NotFound";

/** Route table (docs/ARCHITECTURE.md section 7). Guards are UX only; RLS/Functions authorize. */
export const routes: RouteObject[] = [
  {
    element: (
      <AuthProvider>
        <Outlet />
      </AuthProvider>
    ),
    children: [
      { path: "/", element: <Landing /> },
      { element: <PublicOnly />, children: [
        { path: "/login", element: <Login /> },
        { path: "/signup", element: <Signup /> },
        { path: "/reset-password", element: <ResetPassword /> },
      ] },
      { path: "/auth/callback", element: <AuthCallback /> },
      {
        element: <RequireAuth />,
        children: [
          { path: "/update-password", element: <UpdatePassword /> },
          { path: "/onboarding", element: <Onboarding /> },
          {
            element: <RequireMembership />,
            children: [
              {
                element: <AppShell />,
                children: [
                  { path: "/dashboard", element: <Dashboard /> },
                  { path: "/rooms", element: <Rooms /> },
                  { path: "/settings", element: <Settings /> },
                  { element: <RequireSuperAdmin />, children: [{ path: "/admin", element: <Admin /> }] },
                ],
              },
            ],
          },
        ],
      },
      { path: "*", element: <NotFound /> },
    ],
  },
];

export const createAppRouter = () => createBrowserRouter(routes);
export { createMemoryRouter };
