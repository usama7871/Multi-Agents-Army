import { useState, type FormEvent, type ReactNode } from "react";
import { api, errorText } from "./api";
import { fmtDateTime, initials } from "./format";
import type { User } from "./types";
import { Alert, Button, Card, Field, Icon } from "./ui";

export function AccountPage({
  user,
  onUpdated,
  onSignedOut,
}: {
  user: User;
  onUpdated: (user: User) => void;
  onSignedOut: () => void;
}): ReactNode {
  const [name, setName] = useState(user.name);
  const [nameBusy, setNameBusy] = useState(false);
  const [nameError, setNameError] = useState<string | null>(null);
  const [nameNotice, setNameNotice] = useState<string | null>(null);

  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [passwordBusy, setPasswordBusy] = useState(false);
  const [passwordError, setPasswordError] = useState<string | null>(null);
  const [passwordNotice, setPasswordNotice] = useState<string | null>(null);

  const [signOutBusy, setSignOutBusy] = useState(false);

  const saveName = (event: FormEvent<HTMLFormElement>): void => {
    event.preventDefault();
    if (nameBusy) return;
    setNameBusy(true);
    setNameError(null);
    setNameNotice(null);
    api
      .updateProfile(name.trim())
      .then((result) => {
        onUpdated(result.user);
        setNameNotice("Profile updated.");
      })
      .catch((failure: unknown) => setNameError(errorText(failure)))
      .finally(() => setNameBusy(false));
  };

  const savePassword = (event: FormEvent<HTMLFormElement>): void => {
    event.preventDefault();
    if (passwordBusy) return;
    setPasswordError(null);
    setPasswordNotice(null);
    if (newPassword !== confirmPassword) {
      setPasswordError("The new passwords do not match.");
      return;
    }
    setPasswordBusy(true);
    api
      .changePassword(currentPassword, newPassword)
      .then(() => {
        setCurrentPassword("");
        setNewPassword("");
        setConfirmPassword("");
        setPasswordNotice("Password changed. Existing sessions stay signed in.");
      })
      .catch((failure: unknown) => setPasswordError(errorText(failure)))
      .finally(() => setPasswordBusy(false));
  };

  const signOut = async (): Promise<void> => {
    setSignOutBusy(true);
    try {
      await api.logout();
      onSignedOut();
    } finally {
      setSignOutBusy(false);
    }
  };

  return (
    <div className="page">
      <div className="page-head">
        <div>
          <h2>Account</h2>
          <p>Local account for this machine. There is no cloud login.</p>
        </div>
      </div>

      <Card className="account-hero">
        <div className="account-identity">
          <span className="avatar avatar-lg">{initials(user.name)}</span>
          <div>
            <h3>{user.name}</h3>
            <p className="muted">{user.email}</p>
            <p className="muted small">Member since {fmtDateTime(user.createdAt)}</p>
          </div>
        </div>
        <div className="account-badges">
          <span className="top-pill">
            <Icon name="shield" size={14} /> local account
          </span>
          <span className="top-pill">
            <Icon name="lock" size={14} /> scrypt password
          </span>
        </div>
      </Card>

      <div className="grid-2">
        <Card title="Profile" subtitle="The name shown in the sidebar.">
          <form onSubmit={saveName} className="stack">
            <Field label="Display name" htmlFor="account-name">
              <input
                id="account-name"
                className="input"
                value={name}
                onChange={(event) => setName(event.target.value)}
                maxLength={80}
                required
              />
            </Field>
            <Field label="Email" htmlFor="account-email" hint="Email is the login identifier and cannot be changed here.">
              <input id="account-email" className="input" value={user.email} readOnly disabled />
            </Field>
            {nameError && <Alert tone="danger" title="Could not update profile">{nameError}</Alert>}
            {nameNotice && <Alert tone="ok" title="Updated">{nameNotice}</Alert>}
            <Button type="submit" variant="primary" loading={nameBusy} icon="check">
              Save profile
            </Button>
          </form>
        </Card>

        <Card title="Password" subtitle="Changing the password does not revoke other sessions.">
          <form onSubmit={savePassword} className="stack">
            <Field label="Current password" htmlFor="account-current">
              <input
                id="account-current"
                className="input"
                type="password"
                value={currentPassword}
                onChange={(event) => setCurrentPassword(event.target.value)}
                autoComplete="current-password"
                required
              />
            </Field>
            <Field label="New password" htmlFor="account-new" hint="At least 8 characters.">
              <input
                id="account-new"
                className="input"
                type="password"
                value={newPassword}
                onChange={(event) => setNewPassword(event.target.value)}
                autoComplete="new-password"
                minLength={8}
                required
              />
            </Field>
            <Field label="Confirm new password" htmlFor="account-confirm">
              <input
                id="account-confirm"
                className="input"
                type="password"
                value={confirmPassword}
                onChange={(event) => setConfirmPassword(event.target.value)}
                autoComplete="new-password"
                minLength={8}
                required
              />
            </Field>
            {passwordError && <Alert tone="danger" title="Could not change password">{passwordError}</Alert>}
            {passwordNotice && <Alert tone="ok" title="Done">{passwordNotice}</Alert>}
            <Button type="submit" variant="primary" loading={passwordBusy} icon="lock">
              Change password
            </Button>
          </form>
        </Card>
      </div>

      <Card title="Session" subtitle="The session cookie is HttpOnly, SameSite=Lax and lasts 30 days.">
        <div className="danger-row">
          <div>
            <strong>Sign out of this browser</strong>
            <p className="muted small">
              API keys and run logs stay on disk. You can sign back in with the same email and password.
            </p>
          </div>
          <Button variant="danger" icon="logout" loading={signOutBusy} onClick={() => void signOut()}>
            Sign out
          </Button>
        </div>
      </Card>
    </div>
  );
}
