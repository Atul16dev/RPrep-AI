import { createBrowserRouter } from "react-router";
import Protected from "./features/auth/components/Protected";
import AdminRoute from "./features/auth/components/AdminRoute";
import {
  LandingRoute,
  LoginRoute,
  RegisterRoute,
  ProfileRoute,
  HomeRoute,
  InterviewRoute,
  HistoryRoute,
  AdminRoutePage,
  NotFoundRoute,
} from "./routePages.jsx";

export const router = createBrowserRouter([
  {
    path: "/",
    element: <LandingRoute />,
  },
  {
    path: "/login",
    element: <LoginRoute />,
  },
  {
    path: "/register",
    element: <RegisterRoute />,
  },
  {
    path: "/dashboard",
    element: (
      <Protected>
        <HomeRoute />
      </Protected>
    ),
  },
  {
    path: "/profile",
    element: (
      <Protected>
        <ProfileRoute />
      </Protected>
    ),
  },
  {
    path: "/history",
    element: (
      <Protected>
        <HistoryRoute />
      </Protected>
    ),
  },
  {
    path: "/interview/:id",
    element: (
      <Protected>
        <InterviewRoute />
      </Protected>
    ),
  },
  {
    path: "/admin",
    element: (
      <Protected>
        <AdminRoute>
          <AdminRoutePage />
        </AdminRoute>
      </Protected>
    ),
  },
  {
    path: "*",
    element: <NotFoundRoute />,
  },
]);
