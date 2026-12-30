import { createContext } from 'react';
import type { ChangePasswordInput, GoogleLinkInput, GoogleNextStep, GoogleRegisterInput, LoginInput, User, VerifyRegistrationInput } from '../types/auth';

export interface AuthContextValue {
  user: User | null; // null: chưa đăng nhập
  loading: boolean; // true trong lúc đang kiểm tra token đã lưu khi mới mở web
  login: (input: LoginInput) => Promise<User>;
  verifyRegistration: (input: VerifyRegistrationInput) => Promise<User>;
  loginWithGoogle: (credential: string) => Promise<GoogleNextStep | null>; // null: đã đăng nhập xong
  registerWithGoogle: (input: GoogleRegisterInput) => Promise<User>;
  linkGoogle: (input: GoogleLinkInput) => Promise<User>;
  changePassword: (input: ChangePasswordInput) => Promise<User>;
  logout: () => void;
  updateUser: (user: User) => void;
}

export const AuthContext = createContext<AuthContextValue | null>(null);
