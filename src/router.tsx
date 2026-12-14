import { Suspense, lazy, type ComponentType } from "react";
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
import NotFound from "./routes/NotFound";
import { Loading } from "./components/ui";
import { RequireRoles } from "./components/RoleGuard";
import { hotelAgentsLoader } from "./lib/optionalRoutes";

// Route-level code splitting: each screen is its own chunk.
const Onboarding = lazy(() => import("./routes/Onboarding"));
const Dashboard = lazy(() => import("./routes/Dashboard"));
const FrontDesk = lazy(() => import("./routes/FrontDesk"));
const Reservations = lazy(() => import("./routes/Reservations"));
const NewReservation = lazy(() => import("./routes/NewReservation"));
const ReservationDetail = lazy(() => import("./routes/ReservationDetail"));
const GuestsList = lazy(() => import("./routes/Guests").then((m) => ({ default: m.GuestsList })));
const GuestDetail = lazy(() => import("./routes/Guests").then((m) => ({ default: m.GuestDetail })));
const Housekeeping = lazy(() => import("./routes/Housekeeping"));
const Rooms = lazy(() => import("./routes/Rooms"));
const Maintenance = lazy(() => import("./routes/Maintenance"));
const Inventory = lazy(() => import("./routes/Inventory"));
const Shifts = lazy(() => import("./routes/Shifts"));
const Reports = lazy(() => import("./routes/Reports"));
const Settings = lazy(() => import("./routes/Settings"));
const Admin = lazy(() => import("./routes/Admin"));
const AgentsConsole = lazy(() => import("./routes/AgentsConsole"));
const HowItWorks = lazy(() => import("./routes/HowItWorks"));
const Resources = lazy(() => import("./routes/Resources"));
// HotelAgents.tsx is delivered by the hotel-agents engineer; the route exists only once the file does.
const HotelAgents = hotelAgentsLoader ? lazy(hotelAgentsLoader) : null;

const page = (C: ComponentType) => (
  <Suspense fallback={<Loading />}>
    <C />
  </Suspense>
);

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
      { path: "/how-it-works", element: page(HowItWorks) },
      { path: "/resources", element: page(Resources) },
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
          { path: "/onboarding", element: page(Onboarding) },
          {
            element: <RequireMembership />,
            children: [
              {
                element: <AppShell />,
                children: [
                  { path: "/dashboard", element: page(Dashboard) },
                  { path: "/rooms", element: page(Rooms) },
                  { path: "/housekeeping", element: page(Housekeeping) },
                  { path: "/maintenance", element: page(Maintenance) },
                  { path: "/inventory", element: page(Inventory) },
                  { path: "/shifts", element: page(Shifts) },
                  // Reports: housekeeping has no access to forecast or analytics (RPC role matrix); UI guard only.
                  {
                    element: <RequireRoles roles={["owner", "manager", "front_desk", "accountant", "viewer"]} />,
                    children: [{ path: "/reports", element: page(Reports) }],
                  },
                  { path: "/settings", element: page(Settings) },
                  // Guest data screens: UI guard only (RLS hides the rows from housekeeping/viewer anyway).
                  {
                    element: <RequireRoles roles={["owner", "manager", "front_desk", "accountant"]} />,
                    children: [
                      { path: "/front-desk", element: page(FrontDesk) },
                      { path: "/reservations", element: page(Reservations) },
                      { path: "/reservations/new", element: page(NewReservation) },
                      { path: "/reservations/:id", element: page(ReservationDetail) },
                      { path: "/guests", element: page(GuestsList) },
                      { path: "/guests/:id", element: page(GuestDetail) },
                    ],
                  },
                  ...(HotelAgents ? [{ path: "/hotel-agents", element: page(HotelAgents) }] : []),
                  {
                    element: <RequireSuperAdmin />,
                    children: [
                      { path: "/admin", element: page(Admin) },
                      { path: "/agents", element: page(AgentsConsole) },
                    ],
                  },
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
