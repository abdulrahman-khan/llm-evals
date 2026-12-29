import { useCallback, useEffect, useRef, useState } from "react";
import {
  Bell,
  CalendarDays,
  Check,
  Mail,
  Moon,
  Palette,
  Save,
  Smartphone,
  Sun,
  User,
  type LucideIcon,
} from "lucide-react";
import { clsx } from "clsx";

type TabId = "profile" | "notifications" | "appearance";

const INITIAL_NAME = "Alex Morgan";
const INITIAL_BIO =
  "Product designer focused on accessible, thoughtful interfaces. Coffee enthusiast and weekend photographer.";

const TABS: { id: TabId; label: string; icon: LucideIcon; panelId: string }[] = [
  { id: "profile", label: "Profile", icon: User, panelId: "panel-profile" },
  {
    id: "notifications",
    label: "Notifications",
    icon: Bell,
    panelId: "panel-notifications",
  },
  { id: "appearance", label: "Appearance", icon: Palette, panelId: "panel-appearance" },
];

function Switch({
  checked,
  onChange,
  label,
  description,
  icon: Icon,
  testId,
}: {
  checked: boolean;
  onChange: (next: boolean) => void;
  label: string;
  description: string;
  icon: LucideIcon;
  testId?: string;
}) {
  return (
    <div className="flex items-center justify-between gap-4 rounded-xl border border-zinc-200 bg-white px-4 py-4 transition-colors dark:border-zinc-800 dark:bg-zinc-900 sm:px-5">
      <div className="flex min-w-0 items-start gap-3">
        <span className="mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-zinc-100 text-zinc-600 dark:bg-zinc-800 dark:text-zinc-300">
          <Icon className="h-4.5 w-4.5" aria-hidden="true" />
        </span>
        <span className="min-w-0">
          <span className="block truncate text-sm font-semibold text-zinc-900 dark:text-zinc-50">
            {label}
          </span>
          <span className="mt-0.5 block text-sm leading-snug text-zinc-500 dark:text-zinc-400">
            {description}
          </span>
        </span>
      </div>

      <button
        type="button"
        role="switch"
        aria-checked={checked}
        aria-label={label}
        data-testid={testId}
        onClick={() => onChange(!checked)}
        className={clsx(
          "relative h-6 w-11 shrink-0 rounded-full transition-colors duration-200 focus:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500 focus-visible:ring-offset-2 dark:focus-visible:ring-offset-zinc-900",
          checked ? "bg-indigo-600" : "bg-zinc-300 dark:bg-zinc-700"
        )}
      >
        <span
          aria-hidden="true"
          className={clsx(
            "absolute top-0.5 left-0.5 h-5 w-5 rounded-full bg-white shadow transition-transform duration-200",
            checked && "translate-x-5"
          )}
        />
      </button>
    </div>
  );
}

export default function App() {
  const [activeTab, setActiveTab] = useState<TabId>("profile");
  const tabRefs = useRef<Record<TabId, HTMLButtonElement | null>>({
    profile: null,
    notifications: null,
    appearance: null,
  });

  const [name, setName] = useState(INITIAL_NAME);
  const [bio, setBio] = useState(INITIAL_BIO);
  const [savedName, setSavedName] = useState(INITIAL_NAME);
  const [savedBio, setSavedBio] = useState(INITIAL_BIO);
  const [showToast, setShowToast] = useState(false);
  const toastTimer = useRef<number | null>(null);

  const [emailNotif, setEmailNotif] = useState(true);
  const [pushNotif, setPushNotif] = useState(false);
  const [digestNotif, setDigestNotif] = useState(false);

  const [dark, setDark] = useState(false);

  useEffect(() => {
    if (dark) {
      document.documentElement.classList.add("dark");
    } else {
      document.documentElement.classList.remove("dark");
    }
  }, [dark]);

  useEffect(() => {
    return () => {
      if (toastTimer.current) window.clearTimeout(toastTimer.current);
    };
  }, []);

  const isDirty = name.trim() !== savedName || bio !== savedBio;

  const focusTab = useCallback((id: TabId) => {
    tabRefs.current[id]?.focus();
  }, []);

  const onTabKeyDown = (event: React.KeyboardEvent, current: TabId) => {
    const idx = TABS.findIndex((t) => t.id === current);
    let nextIdx: number | null = null;

    if (event.key === "ArrowRight") nextIdx = (idx + 1) % TABS.length;
    if (event.key === "ArrowLeft") nextIdx = (idx - 1 + TABS.length) % TABS.length;
    if (event.key === "Home") nextIdx = 0;
    if (event.key === "End") nextIdx = TABS.length - 1;

    if (nextIdx !== null) {
      event.preventDefault();
      const next = TABS[nextIdx].id;
      setActiveTab(next);
      focusTab(next);
    }
  };

  const handleSave = (event: React.FormEvent) => {
    event.preventDefault();
    setSavedName(name.trim());
    setSavedBio(bio);
    setShowToast(true);
    if (toastTimer.current) window.clearTimeout(toastTimer.current);
    toastTimer.current = window.setTimeout(() => setShowToast(false), 3000);
  };

  const activeTabDef = TABS.find((t) => t.id === activeTab)!;

  return (
    <div className="min-h-screen bg-zinc-100 text-zinc-900 transition-colors dark:bg-zinc-950 dark:text-zinc-50">
      <div className="mx-auto flex min-h-screen w-full max-w-3xl flex-col px-4 py-6 sm:px-6 sm:py-10">
        <header className="mb-6 sm:mb-8">
          <p className="text-xs font-semibold tracking-widest text-indigo-600 uppercase dark:text-indigo-400">
            Settings
          </p>
          <h1 className="mt-1 text-3xl font-bold tracking-tight sm:text-4xl">
            Account settings
          </h1>
          <p className="mt-2 max-w-xl text-sm leading-relaxed text-zinc-500 sm:text-base dark:text-zinc-400">
            Manage your profile, notification preferences, and how this app looks
            on your device.
          </p>
        </header>

        <main className="overflow-hidden rounded-2xl border border-zinc-200 bg-zinc-50 shadow-sm dark:border-zinc-800 dark:bg-zinc-900">
          {/* Tabs */}
          <div
            role="tablist"
            aria-label="Account settings"
            className="flex gap-1 overflow-x-auto border-b border-zinc-200 bg-white p-2 dark:border-zinc-800 dark:bg-zinc-900"
          >
            {TABS.map((tab) => {
              const selected = tab.id === activeTab;
              const Icon = tab.icon;
              return (
                <button
                  key={tab.id}
                  ref={(el) => {
                    tabRefs.current[tab.id] = el;
                  }}
                  type="button"
                  role="tab"
                  id={`tab-${tab.id}`}
                  aria-selected={selected}
                  aria-controls={tab.panelId}
                  tabIndex={selected ? 0 : -1}
                  data-testid={`tab-${tab.id}`}
                  onClick={() => setActiveTab(tab.id)}
                  onKeyDown={(e) => onTabKeyDown(e, tab.id)}
                  className={clsx(
                    "flex shrink-0 items-center gap-2 rounded-lg px-3.5 py-2.5 text-sm font-medium whitespace-nowrap transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500 sm:px-4",
                    selected
                      ? "bg-zinc-900 text-white dark:bg-zinc-50 dark:text-zinc-900"
                      : "text-zinc-600 hover:bg-zinc-100 hover:text-zinc-900 dark:text-zinc-300 dark:hover:bg-zinc-800 dark:hover:text-zinc-50"
                  )}
                >
                  <Icon className="h-4 w-4" aria-hidden="true" />
                  {tab.label}
                </button>
              );
            })}
          </div>

          {/* Panels */}
          <div className="p-4 sm:p-6">
            {activeTab === "profile" && (
              <section
                role="tabpanel"
                id="panel-profile"
                aria-labelledby="tab-profile"
                className="space-y-5"
              >
                <div className="flex items-center gap-4">
                  <div className="flex h-14 w-14 shrink-0 items-center justify-center rounded-full bg-indigo-600 text-lg font-bold text-white">
                    {name.trim().slice(0, 1).toUpperCase() || "A"}
                  </div>
                  <div className="min-w-0">
                    <p className="truncate font-semibold">{name.trim() || "Unnamed user"}</p>
                    <p className="truncate text-sm text-zinc-500 dark:text-zinc-400">
                      alex.morgan@example.com
                    </p>
                  </div>
                </div>

                <form onSubmit={handleSave} className="space-y-5">
                  <div>
                    <label
                      htmlFor="name-input"
                      className="mb-1.5 block text-sm font-medium text-zinc-700 dark:text-zinc-200"
                    >
                      Full name
                    </label>
                    <input
                      id="name-input"
                      data-testid="name"
                      type="text"
                      value={name}
                      onChange={(e) => setName(e.target.value)}
                      autoComplete="name"
                      placeholder="Your name"
                      className="w-full rounded-lg border border-zinc-300 bg-white px-3.5 py-2.5 text-sm text-zinc-900 shadow-sm transition-colors placeholder:text-zinc-400 focus:border-indigo-500 focus:ring-2 focus:ring-indigo-500/30 focus:outline-none dark:border-zinc-700 dark:bg-zinc-950 dark:text-zinc-50"
                    />
                  </div>

                  <div>
                    <label
                      htmlFor="bio-input"
                      className="mb-1.5 block text-sm font-medium text-zinc-700 dark:text-zinc-200"
                    >
                      Bio
                    </label>
                    <textarea
                      id="bio-input"
                      data-testid="bio"
                      value={bio}
                      onChange={(e) => setBio(e.target.value)}
                      rows={4}
                      placeholder="Tell others a little about yourself…"
                      className="w-full resize-y rounded-lg border border-zinc-300 bg-white px-3.5 py-2.5 text-sm text-zinc-900 shadow-sm transition-colors placeholder:text-zinc-400 focus:border-indigo-500 focus:ring-2 focus:ring-indigo-500/30 focus:outline-none dark:border-zinc-700 dark:bg-zinc-950 dark:text-zinc-50"
                    />
                    <p className="mt-1.5 text-right text-xs text-zinc-400">
                      {bio.length} characters
                    </p>
                  </div>

                  <div className="flex flex-col-reverse gap-3 border-t border-zinc-200 pt-5 sm:flex-row sm:items-center sm:justify-between dark:border-zinc-800">
                    <p className="text-sm text-zinc-500 dark:text-zinc-400" aria-live="polite">
                      {isDirty ? "You have unsaved changes." : "All changes saved."}
                    </p>
                    <button
                      type="submit"
                      data-testid="save"
                      disabled={!isDirty}
                      className="inline-flex items-center justify-center gap-2 rounded-lg bg-indigo-600 px-5 py-2.5 text-sm font-semibold text-white shadow-sm transition hover:bg-indigo-500 focus:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500 focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-40 disabled:hover:bg-indigo-600 dark:focus-visible:ring-offset-zinc-900"
                    >
                      <Save className="h-4 w-4" aria-hidden="true" />
                      Save changes
                    </button>
                  </div>
                </form>
              </section>
            )}

            {activeTab === "notifications" && (
              <section
                role="tabpanel"
                id="panel-notifications"
                aria-labelledby="tab-notifications"
                className="space-y-3"
              >
                <div>
                  <h2 className="text-base font-semibold">Notification preferences</h2>
                  <p className="mt-1 text-sm text-zinc-500 dark:text-zinc-400">
                    Choose how and when you want to be notified.
                  </p>
                </div>
                <Switch
                  checked={emailNotif}
                  onChange={setEmailNotif}
                  label="Email notifications"
                  description="Receive updates and alerts in your inbox."
                  icon={Mail}
                  testId="switch-email"
                />
                <Switch
                  checked={pushNotif}
                  onChange={setPushNotif}
                  label="Push notifications"
                  description="Get instant alerts on this device."
                  icon={Smartphone}
                  testId="switch-push"
                />
                <Switch
                  checked={digestNotif}
                  onChange={setDigestNotif}
                  label="Weekly digest"
                  description="A summary of your week, every Monday morning."
                  icon={CalendarDays}
                  testId="switch-digest"
                />
              </section>
            )}

            {activeTab === "appearance" && (
              <section
                role="tabpanel"
                id="panel-appearance"
                aria-labelledby="tab-appearance"
                className="space-y-5"
              >
                <div>
                  <h2 className="text-base font-semibold">Appearance</h2>
                  <p className="mt-1 text-sm text-zinc-500 dark:text-zinc-400">
                    Pick a theme that suits your environment.
                  </p>
                </div>

                <div className="flex items-center justify-between gap-4 rounded-xl border border-zinc-200 bg-white px-4 py-4 dark:border-zinc-800 dark:bg-zinc-950 sm:px-5">
                  <div className="flex items-start gap-3">
                    <span className="mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-zinc-100 text-zinc-600 dark:bg-zinc-800 dark:text-zinc-300">
                      {dark ? (
                        <Moon className="h-4.5 w-4.5" aria-hidden="true" />
                      ) : (
                        <Sun className="h-4.5 w-4.5" aria-hidden="true" />
                      )}
                    </span>
                    <span>
                      <span className="block text-sm font-semibold">Dark mode</span>
                      <span className="mt-0.5 block text-sm text-zinc-500 dark:text-zinc-400">
                        {dark
                          ? "Dark theme is currently on."
                          : "Switch to an easier-on-the-eyes dark theme."}
                      </span>
                    </span>
                  </div>
                  <button
                    type="button"
                    role="switch"
                    aria-checked={dark}
                    aria-label="Dark mode"
                    data-testid="dark-toggle"
                    onClick={() => setDark((v) => !v)}
                    className={clsx(
                      "relative h-6 w-11 shrink-0 rounded-full transition-colors duration-200 focus:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500 focus-visible:ring-offset-2 dark:focus-visible:ring-offset-zinc-900",
                      dark ? "bg-indigo-600" : "bg-zinc-300 dark:bg-zinc-700"
                    )}
                  >
                    <span
                      aria-hidden="true"
                      className={clsx(
                        "absolute top-0.5 left-0.5 h-5 w-5 rounded-full bg-white shadow transition-transform duration-200",
                        dark && "translate-x-5"
                      )}
                    />
                  </button>
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <div
                    className={clsx(
                      "rounded-xl border p-4 transition-colors",
                      !dark
                        ? "border-indigo-500 ring-1 ring-indigo-500"
                        : "border-zinc-200 dark:border-zinc-800"
                    )}
                  >
                    <div className="flex h-10 items-center rounded-md bg-white px-3 text-xs font-medium text-zinc-700 shadow-sm ring-1 ring-zinc-200">
                      Light preview
                    </div>
                    <p className="mt-3 text-sm font-medium">Light</p>
                    <p className="text-xs text-zinc-500 dark:text-zinc-400">
                      Bright and clean
                    </p>
                  </div>
                  <div
                    className={clsx(
                      "rounded-xl border p-4 transition-colors",
                      dark
                        ? "border-indigo-500 ring-1 ring-indigo-500"
                        : "border-zinc-200 dark:border-zinc-800"
                    )}
                  >
                    <div className="flex h-10 items-center rounded-md bg-zinc-900 px-3 text-xs font-medium text-zinc-200 ring-1 ring-zinc-700">
                      Dark preview
                    </div>
                    <p className="mt-3 text-sm font-medium">Dark</p>
                    <p className="text-xs text-zinc-500 dark:text-zinc-400">
                      Soft, low-light friendly
                    </p>
                  </div>
                </div>
                <p className="text-xs text-zinc-400 dark:text-zinc-500">
                  Currently selected: {dark ? "Dark" : "Light"} theme
                </p>
              </section>
            )}
          </div>
        </main>

        <footer className="mt-6 text-center text-xs text-zinc-400 dark:text-zinc-500">
          Changes are stored locally in this demo.
        </footer>
      </div>

      {/* Toast */}
      {showToast && (
        <div
          role="status"
          aria-live="polite"
          data-testid="toast"
          className="fixed bottom-5 left-1/2 z-50 flex -translate-x-1/2 items-center gap-2 rounded-full bg-zinc-900 px-4 py-2.5 text-sm font-medium text-white shadow-lg dark:bg-zinc-50 dark:text-zinc-900"
        >
          <Check className="h-4 w-4 text-emerald-400 dark:text-emerald-600" aria-hidden="true" />
          Saved
        </div>
      )}
      <span className="sr-only">{activeTabDef.label} panel</span>
    </div>
  );
}
