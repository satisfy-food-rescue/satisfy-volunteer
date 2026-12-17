import { router, useLocalSearchParams } from "expo-router";
import { useEffect, useRef, useState } from "react";
import { ActivityIndicator, View, type TextInputInstance } from "react-native";

import type { ResetLinkInfo } from "@satisfy/core/api";
import { PASSWORD_MIN } from "@satisfy/core/sign-in";
import { Notice, Panel, SignedOutFrame } from "@/components/signed-out";
import { useToast } from "@/components/toast";
import { Button } from "@/components/ui/button";
import { Field } from "@/components/ui/field";
import { Text } from "@/components/ui/text";
import { api, ApiError } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { TAB } from "@/lib/links";
import { actions } from "@/lib/queries";
import { radius, useTheme } from "@/theme";

/** An emailed sign-in link (an invite, or "forgot your password"), opened in
 *  the app: choose a password and sign in, the same as /reset-password on the
 *  website. Opening it only looks the link up; choosing the password uses it. */
export function ResetPasswordScreen() {
  const t = useTheme();
  const { token = "" } = useLocalSearchParams<{ token?: string }>();
  const { status } = useAuth();
  // Set once the password is saved and this phone signed in.
  const [done, setDone] = useState(false);
  const link = useLinkLookup(token);

  // Signing in swaps the sign-in screens for the tabs, so go there once it
  // has.
  useEffect(() => {
    if (done && status === "signedIn") router.replace(TAB.home);
  }, [done, status]);

  const leave = () => (router.canGoBack() ? router.back() : router.replace(status === "signedIn" ? TAB.home : "/sign-in"));
  const back = done ? undefined : { label: status === "signedIn" ? "Home" : "Sign in", onPress: leave };

  return (
    <SignedOutFrame back={back}>
      {done ? (
        <ActivityIndicator color={t.white} style={{ paddingVertical: 32 }} accessibilityLabel="Signing in" />
      ) : !token ? (
        <NewLink title="This link is not complete" lead="Part of the link seems to be missing. Open it straight from the email, or enter your email and we'll send a fresh one." />
      ) : link.info ? (
        <ChoosePassword token={token} info={link.info} onDone={() => setDone(true)} onExpired={link.retry} />
      ) : link.error instanceof ApiError && link.error.status === 410 ? (
        <NewLink title="This link has expired" lead="Sign-in links work once and only for a limited time. Enter your email and we'll send a fresh one." />
      ) : link.error ? (
        <View style={{ gap: 12, padding: 16, borderRadius: radius.card, borderCurve: "continuous", backgroundColor: "rgba(255,255,255,0.1)" }}>
          <Text variant="bodySemibold" tone="white" selectable>
            {link.error.message}
          </Text>
          <Button label="Try again" variant="onHero" onPress={link.retry} />
        </View>
      ) : (
        <ActivityIndicator color={t.white} style={{ paddingVertical: 32 }} accessibilityLabel="Loading" />
      )}
    </SignedOutFrame>
  );
}

type Lookup = { token: string; info?: ResetLinkInfo; error?: Error };

/** Looks the link up once, outside the query cache: signing in clears that,
 *  and the spent link must not be looked up again. */
function useLinkLookup(token: string) {
  const [attempt, setAttempt] = useState(0);
  const [result, setResult] = useState<Lookup | null>(null);
  useEffect(() => {
    if (!token) return;
    let live = true;
    api<ResetLinkInfo>("/auth/reset-link", { method: "POST", body: { token } }).then(
      (info) => live && setResult({ token, info }),
      (e: unknown) => live && setResult({ token, error: e instanceof Error ? e : new Error("Couldn't open this link. Please try again.") }),
    );
    return () => {
      live = false;
    };
  }, [token, attempt]);
  // Another link opened over this one is loading until its own answer.
  const current = result?.token === token ? result : null;
  return {
    info: current?.info,
    error: current?.error,
    retry: () => {
      setResult(null);
      setAttempt((n) => n + 1);
    },
  };
}

/** `onExpired`: the link ran out while the form was open (or was used on
 *  another device), so look it up again to show why. */
function ChoosePassword({ token, info, onDone, onExpired }: { token: string; info: ResetLinkInfo; onDone: () => void; onExpired: () => void }) {
  const auth = useAuth();
  const toast = useToast();
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  // The latest of both, for a Return pressed before the last keystroke has
  // rendered (or straight after the password manager fills them in).
  const typed = useRef({ password: "", confirm: "" });
  const [errors, setErrors] = useState<{ password?: string; confirm?: string; form?: string }>({});
  const [busy, setBusy] = useState(false);
  const confirmRef = useRef<TextInputInstance>(null);

  const submit = async () => {
    const { password, confirm } = typed.current;
    const next: typeof errors = {};
    if (password.length < PASSWORD_MIN) next.password = `Use at least ${PASSWORD_MIN} characters.`;
    else if (confirm !== password) next.confirm = "The two passwords do not match.";
    setErrors(next);
    if (next.password || next.confirm) return;
    setBusy(true);
    try {
      await auth.signInWithResetLink({ token, password });
      toast.show(info.invite ? "Password set. Welcome to the app." : "Password saved. You're signed in.");
      onDone();
    } catch (e) {
      if (e instanceof ApiError && e.status === 410) return onExpired();
      const message = e instanceof Error ? e.message : "Couldn't save your password. Please try again.";
      setErrors(e instanceof ApiError && e.status === 400 ? { password: message } : { form: message });
      setBusy(false);
    }
  };

  return (
    <Panel
      title={info.invite ? `Welcome, ${info.firstName}` : info.hasPassword ? "Choose a new password" : "Choose a password"}
      subtitle={info.invite ? "Choose a password for your Satisfy volunteer account. You'll use it with your email to sign in." : undefined}
    >
      {/* The account's email, so the phone's password manager saves the new
          password against it. */}
      <Field label="Email" value={info.email} editable={false} autoCapitalize="none" textContentType="username" autoComplete="username" />
      <Field
        label="New password"
        hint={`At least ${PASSWORD_MIN} characters. A short phrase you'll remember works well.`}
        value={password}
        onChangeText={(v) => {
          typed.current.password = v;
          setPassword(v);
        }}
        error={errors.password}
        secureTextEntry
        autoCapitalize="none"
        autoCorrect={false}
        textContentType="newPassword"
        autoComplete="new-password"
        passwordRules={`minlength: ${PASSWORD_MIN};`}
        returnKeyType="next"
        submitBehavior="submit"
        onSubmitEditing={() => confirmRef.current?.focus()}
      />
      <Field
        ref={confirmRef}
        label="Type it again"
        value={confirm}
        onChangeText={(v) => {
          typed.current.confirm = v;
          setConfirm(v);
        }}
        error={errors.confirm}
        secureTextEntry
        autoCapitalize="none"
        autoCorrect={false}
        textContentType="newPassword"
        autoComplete="new-password"
        passwordRules={`minlength: ${PASSWORD_MIN};`}
        returnKeyType="go"
        onSubmitEditing={() => void submit()}
      />
      {errors.form && <Notice tone="error">{errors.form}</Notice>}
      <Button label={info.invite ? "Set password and sign in" : "Save and sign in"} icon="arrowRight" block loading={busy} onPress={() => void submit()} />
    </Panel>
  );
}

/** A link that cannot be used: ask for a fresh one. */
function NewLink({ title, lead }: { title: string; lead: string }) {
  const [email, setEmail] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [sent, setSent] = useState<string | null>(null);
  const send = async () => {
    if (!email.trim()) return setError("Enter the email address you volunteer with.");
    setBusy(true);
    setError(null);
    setSent(null);
    try {
      setSent((await actions.requestSignInLink(email.trim())).message);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Couldn't send a link. Please try again.");
    } finally {
      setBusy(false);
    }
  };
  return (
    <Panel title={title}>
      <Text variant="body" tone="inkSoft">
        {lead}
      </Text>
      <Field
        label="Email"
        value={email}
        onChangeText={setEmail}
        keyboardType="email-address"
        autoCapitalize="none"
        autoCorrect={false}
        textContentType="username"
        autoComplete="username"
        returnKeyType="send"
        onSubmitEditing={() => void send()}
      />
      {error && <Notice tone="error">{error}</Notice>}
      {sent && <Notice tone="success">{sent}</Notice>}
      <Button label="Email me a new link" icon="mail" block loading={busy} onPress={() => void send()} />
    </Panel>
  );
}
