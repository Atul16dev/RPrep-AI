import { Navigate } from "react-router";
import { useAuth } from "../hooks/useAuth";
import LoadingScreen from "../../../components/LoadingScreen";

export default function AdminRoute({ children }) {
  const { initializing, user } = useAuth();

  if (initializing) {
    return <LoadingScreen message="Verifying administrator access" />;
  }

  if (!user) {
    return <Navigate to="/login" replace />;
  }

  if (user.role !== "admin") {
    return <Navigate to="/dashboard" replace />;
  }

  return children;
}
