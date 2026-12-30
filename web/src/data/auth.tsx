import { createContext, useContext, useEffect, useRef, useState, type ReactNode } from "react";
import {
  createUserWithEmailAndPassword, FacebookAuthProvider, getAdditionalUserInfo, GoogleAuthProvider, OAuthProvider, onAuthStateChanged,
  sendPasswordResetEmail, signInWithEmailAndPassword, signInWithPopup, signOut as firebaseSignOut, updateProfile, type User, type UserCredential,
} from "firebase/auth";
import { httpsCallable } from "firebase/functions";
import { auth, functions } from "../firebase";
import { track } from "../lib/analytics";

interface AuthState {
  user: User | null;
  /** True until Firebase says whether someone is signed in */
  loading: boolean;
  /** The account's name; kept here because the user object doesn't announce changes to it */
  displayName: string;
  /** One of YogaGeek's admins (marked by template_admins.py), who can change the templates; null while checking */
  isAdmin: boolean | null;
  signIn(email: string, password: string): Promise<void>;
  signUp(email: string, password: string, displayName: string): Promise<void>;
  signInWithGoogle(): Promise<void>;
  signInWithApple(): Promise<void>;
  signInWithFacebook(): Promise<void>;
  sendPasswordReset(email: string): Promise<void>;
  setDisplayName(name: string): Promise<void>;
  signOut(): Promise<void>;
  deleteAccount(): Promise<void>;
}

const AuthContext = createContext<AuthState | null>(null);

/** Friendly messages for Firebase's error codes, the same ones the app shows */
export function authErrorMessage(error: unknown): string {
  const code = (error as { code?: string })?.code ?? "";
  switch (code) {
    case "auth/invalid-email": return "Please enter a valid email address.";
    case "auth/weak-password": return "Password must be at least 6 characters.";
    case "auth/email-already-in-use": return "This email is already registered. Please sign in instead.";
    case "auth/wrong-password":
    case "auth/invalid-credential":
    case "auth/invalid-login-credentials": return "Incorrect email or password. Please try again.";
    case "auth/user-not-found": return "No account found with this email. Please sign up.";
    case "auth/network-request-failed": return "Network error. Please check your connection.";
    case "auth/too-many-requests": return "Too many attempts. Please wait a moment and try again.";
    case "auth/popup-closed-by-user":
    case "auth/cancelled-popup-request": return "";
    case "auth/popup-blocked": return "Your browser blocked the sign-in window. Please allow pop-ups for yogatechie.com.";
    case "auth/unauthorized-domain": return "Signing in isn't enabled for this website yet.";
    // Each email has one YogaGeek account, whichever way it was created
    case "auth/account-exists-with-different-credential": return "There's already a YogaGeek account with this email. Please sign in the way you did before.";
    case "auth/operation-not-allowed": return "This way of signing in isn't available yet. Please choose another.";
    default: return (error as Error)?.message ?? "Something went wrong. Please try again.";
  }
}

/** A popup can make a new account or open an existing one */
function trackPopup(result: UserCredential, method: string) {
  track(getAdditionalUserInfo(result)?.isNewUser ? "sign_up" : "login", { method });
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [loading, setLoading] = useState(true);
  const [displayName, setDisplayNameState] = useState("");
  const [isAdmin, setIsAdmin] = useState<boolean | null>(false);
  /** Sign up opens the app itself, once the new account has its name */
  const creatingAccount = useRef(false);

  useEffect(
    () =>
      onAuthStateChanged(auth, (next) => {
        if (creatingAccount.current) return;
        setUser(next);
        setDisplayNameState(next?.displayName ?? "");
        setLoading(false);
      }),
    [],
  );

  // A fresh token, so a newly added admin doesn't have to sign out first; offline, the saved one answers
  useEffect(() => {
    setIsAdmin(user ? null : false);
    if (!user) return;
    let current = true;
    user.getIdTokenResult(true)
      .catch(() => user.getIdTokenResult())
      .then((token) => { if (current) setIsAdmin(token.claims.admin === true); })
      .catch(() => { if (current) setIsAdmin(false); });
    return () => { current = false; };
  }, [user]);

  const value: AuthState = {
    user,
    loading,
    displayName,
    isAdmin,
    async signIn(email, password) {
      await signInWithEmailAndPassword(auth, email.trim(), password);
      track("login", { method: "email" });
    },
    async signUp(email, password, name) {
      creatingAccount.current = true;
      try {
        const { user: created } = await createUserWithEmailAndPassword(auth, email.trim(), password);
        track("sign_up", { method: "email" });
        // The account is already created, so it opens even if saving the name fails
        if (name.trim()) await updateProfile(created, { displayName: name.trim() }).catch(() => {});
        setUser(created);
        setDisplayNameState(created.displayName ?? "");
        setLoading(false);
      } finally {
        creatingAccount.current = false;
      }
    },
    async signInWithGoogle() {
      trackPopup(await signInWithPopup(auth, new GoogleAuthProvider()), "google");
    },
    async signInWithApple() {
      // The same Apple accounts as Sign in with Apple in the iPhone app
      const apple = new OAuthProvider("apple.com");
      apple.addScope("email");
      apple.addScope("name");
      trackPopup(await signInWithPopup(auth, apple), "apple");
    },
    async signInWithFacebook() {
      const facebook = new FacebookAuthProvider();
      facebook.addScope("email");
      trackPopup(await signInWithPopup(auth, facebook), "facebook");
    },
    async sendPasswordReset(email) {
      await sendPasswordResetEmail(auth, email.trim());
    },
    async setDisplayName(name) {
      if (!auth.currentUser) return;
      await updateProfile(auth.currentUser, { displayName: name });
      setDisplayNameState(name);
    },
    async signOut() {
      await firebaseSignOut(auth);
    },
    async deleteAccount() {
      // The function deletes everything the account saved, cancels a web subscription, then the sign-in
      await httpsCallable(functions, "deleteAccount", { timeout: 120_000 })({});
      await firebaseSignOut(auth);
    },
  };

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthState {
  const context = useContext(AuthContext);
  if (!context) throw new Error("useAuth needs an AuthProvider");
  return context;
}

/** The signed-in user, for screens that are only shown while signed in */
export function useUser(): User {
  const { user } = useAuth();
  if (!user) throw new Error("useUser needs a signed-in user");
  return user;
}
