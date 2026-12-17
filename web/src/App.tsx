import { useEffect, useState, type ReactNode } from "react";
import { api, setUnauthorizedHandler } from "./api";
import { Auth } from "./Auth";
import { Shell } from "./Shell";
import type { User } from "./types";
import { Icon, Spinner } from "./ui";

export default function App(): ReactNode {
  const [user, setUser] = useState<User | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let cancelled = false;
    setUnauthorizedHandler(() => setUser(null));

    api
      .me()
      .then((result) => {
        if (!cancelled) setUser(result.user);
      })
      .catch(() => {
        if (!cancelled) setUser(null);
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    return () => {
      cancelled = true;
      setUnauthorizedHandler(null);
    };
  }, []);

  if (loading) {
    return (
      <div className="boot">
        <span className="brand-glyph">
          <Icon name="bolt" size={22} />
        </span>
        <Spinner size={22} />
        <p>Connecting to the local control room…</p>
      </div>
    );
  }

  if (!user) {
    return <Auth onAuthenticated={setUser} />;
  }

  return (
    <Shell
      user={user}
      onUserUpdated={setUser}
      onSignedOut={() => setUser(null)}
    />
  );
}
