import { createContext, useContext, useState } from "react";

const AuthContext = createContext(null);

export function AuthProvider({ children }) {
  const [user, setUser] = useState(() => {
    const saved = localStorage.getItem("cr_user");
    return saved ? JSON.parse(saved) : null;
  });

  const loginUser = (userData) => {
    if (userData.token) localStorage.setItem("cr_token", userData.token);
    localStorage.setItem("cr_user", JSON.stringify(userData));
    setUser(userData);
  };

  const logoutUser = () => {
    localStorage.removeItem("cr_token");
    localStorage.removeItem("cr_user");
    setUser(null);
  };

  return (
    <AuthContext.Provider value={{ user, loginUser, logoutUser }}>
      {children}
    </AuthContext.Provider>
  );
}

export const useAuth = () => useContext(AuthContext);