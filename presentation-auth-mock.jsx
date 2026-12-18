export function useAuth() {
  return {
    user: { id: 'presentation-fixture', sign_in_provider: 'google.com', email: 'fixture@example.test' },
    providers: ['google.com'],
    isAuthenticated: true,
    isLoadingAuth: false,
    authChecked: true,
    updateProvider: async () => true,
    logout: async () => true,
  };
}

export function AuthProvider({ children }) { return children; }
export default function AuthContextMock({ children }) { return children; }
