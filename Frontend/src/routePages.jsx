import { Suspense, lazy } from "react";
import LoadingScreen from "./components/LoadingScreen";

const Landing = lazy(() => import("./pages/Landing"));
const Login = lazy(() => import("./features/auth/pages/Login"));
const Register = lazy(() => import("./features/auth/pages/Register"));
const ProfilePage = lazy(() => import("./features/auth/pages/Profile"));
const Home = lazy(() => import("./features/interview/pages/Home"));
const Interview = lazy(() => import("./features/interview/pages/interview"));
const History = lazy(() => import("./features/interview/pages/History"));
const AdminDashboard = lazy(() => import("./features/admin/pages/AdminDashboard"));
const NotFound = lazy(() => import("./pages/NotFound"));

function withRouteFallback(Component) {
  return (
    <Suspense fallback={<LoadingScreen message="Preparing page" />}>
      <Component />
    </Suspense>
  );
}

export function LandingRoute() {
  return withRouteFallback(Landing);
}

export function LoginRoute() {
  return withRouteFallback(Login);
}

export function RegisterRoute() {
  return withRouteFallback(Register);
}

export function ProfileRoute() {
  return withRouteFallback(ProfilePage);
}

export function HomeRoute() {
  return withRouteFallback(Home);
}

export function InterviewRoute() {
  return withRouteFallback(Interview);
}

export function HistoryRoute() {
  return withRouteFallback(History);
}

export function AdminRoutePage() {
  return withRouteFallback(AdminDashboard);
}

export function NotFoundRoute() {
  return withRouteFallback(NotFound);
}
