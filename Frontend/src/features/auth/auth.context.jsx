import { useEffect, useState } from "react";
import { AuthContext } from "./auth.context.definition";
import { getMe } from "./services/auth.api";
import { registerUnauthorizedHandler } from "../../services/apiClient";

export const AuthProvider = ({ children }) => {
  const [user, setUser] = useState(null);
  const [initializing, setInitializing] = useState(true);
  const [actionLoading, setActionLoading] = useState(false);

  useEffect(() => {
    return registerUnauthorizedHandler(() => {
      setUser(null);
    });
  }, []);

  useEffect(() => {
    let active = true;

    // Restore authentication state once from the HttpOnly cookie.
    const hydrateSession = async () => {
      try {
        const data = await getMe();
        if (active) {
          setUser(data.user);
        }
      } catch (error) {
        if (error.response?.status !== 401) {
          console.error("Unable to restore the current session", error);
        }
      } finally {
        if (active) {
          setInitializing(false);
        }
      }
    };

    hydrateSession();

    return () => {
      active = false;
    };
  }, []);

  return (
    <AuthContext.Provider
      value={{
        user,
        setUser,
        initializing,
        loading: initializing,
        setLoading: setInitializing,
        actionLoading,
        setActionLoading,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
};
