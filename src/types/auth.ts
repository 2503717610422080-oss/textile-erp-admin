export type RoleName = 'Super Admin' | 'Manager' | 'Staff';

export interface AuthSession {
  isAuthenticated: boolean;
  username: string;
  displayName: string;
  role: RoleName;
  loggedInAt: string;
  isDemo: true;
}

export interface AuthCredentialsConfig {
  username: string;
  rememberedUsername: string;
  isDemoOnly: true;
}
