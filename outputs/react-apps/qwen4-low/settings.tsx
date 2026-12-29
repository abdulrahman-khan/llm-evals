import { useCallback, useEffect, useRef, useState } from "react";
import {
  Bell,
  Check,
  Mail,
  Moon,
  Palette,
  Save,
  Smartphone,
  Sun,
  User,
} from "lucide-react";
import clsx from "clsx";

type TabId = "profile" | "notifications" | "appearance";

const TABS: { id: TabId; label: string; testId: string; icon: typeof User }[] = [
  { id: "profile", label: "Profile", testId: "tab-profile", icon: User },
  { id: "notifications", label: "Notifications", testId: "tab-notifications", icon: Bell },
  { id: "appearance", label: "Appearance", testId: "tab-appearance", icon: Palette },
];

function Switch({
  checked,
  onChange,
  label,
  testId,
}: {
  checked: boolean;
  onChange: (next: boolean) => void;
  label: string;
  testId?: string;
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      data-testid={testId}
      onClick={() => onChange(!checked)}
      className={clsx(
        "relative inline-flex h-6 w-11 shrink-0 items-center rounded-full transition-colors duration-200",
        "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-indigo-500",
        checked ? "bg-indigo-600" : "bg-slate-300 dark:bg-slate-600"
      )}
    >
      <span
        className={clsx(
          "inline-block h-4 w-4 transform rounded-full bg-white shadow transition-transform duration-200",
          checked ? "translate-x-6" : "translate-x-1"
        )}
      />
    </button>
  );
}

export default function App() {
  const [activeTab, setActiveTab] = useState<TabId>("profile");
  const tabRefs = useRef<Record<TabId, HTMLButtonElement | null>>({
    profile: null,
    notifications: null,
    appearance: null,
  });

  // Profile form state
  const INITIAL_NAME = "Alex Morgan";
  const INITIAL_BIO =
    "Product designer & front-end tinkerer. Coffee, typography, and clean UI.";
  const [name, setName] = useState(INITIAL_NAME);
  const [bio, setBio] = useState(INITIAL_BIO);
  const [savedName, setSavedName] = useState(INITIAL_NAME);
  const [savedBio, setSavedBio] = useState(INITIAL_BIO);
  const dirty = name !== savedName || bio !== savedBio;

  // Toast
  const [toastVisible, setToastVisible] = useState(false);
  const toastTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const showToast = useCallback(() => {
    setToastVisible(true);
    if (toastTimer.current) clearTimeout(toastTimer.current);
    toastTimer.current = setTimeout(() => setToastVisible(false), 3000);
  }, []);
  useEffect(() => {
    return () => {
      if (toastTimer.current) clearTimeout(toastTimer.current);
    };
  }, []);

  const handleSave = () => {
    setSavedName(name);
    setSavedBio(bio);
    showToast();
  };

  // Notifications
  const [emailOn, setEmailOn] = useState(true);
  const [pushOn, setPushOn] = useState(false);
  const [digestOn, setDigestOn] = useState(false);

  // Appearance / dark mode
  const [darkMode, setDarkMode] = useState(false);
  useEffect(() => {
    document.documentElement.classList.toggle("dark", darkMode);
  }, [darkMode]);

  const handleTabKeyDown = (e: React.KeyboardEvent, index: number) => {
    let nextIndex: number | null = null;
    if (e.key === "ArrowRight") nextIndex = (index + 1) % TABS.length;
    else if (e.key === "ArrowLeft") nextIndex = (index - 1 + TABS.length) % TABS.length;
    else if (e.key === "Home") nextIndex = 0;
    else if (e.key === "End") nextIndex = TABS.length - 1;
    if (nextIndex !== null) {
      e.preventDefault();
      const nextTab = TABS[nextIndex];
      setActiveTab(nextTab.id);
      tabRefs.current[nextTab.id]?.focus();
    }
  };

  return (
    <div className="min-h-screen bg-slate-100 text-slate-900 transition-colors duration-300 dark:bg-slate-950 dark:text-slate-100">
      <main className="mx-auto flex min-h-screen w-full max-w-3xl flex-col justify-center px-4 py-8 sm:px-6 sm:py-12">
        <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-xl shadow-slate-200/60 transition-colors duration-300 dark:border-slate-800 dark:bg-slate-900 dark:shadow-black/30">
          {/* Header */}
          <header className="border-b border-slate-200 bg-gradient-to-r from-indigo-600 to-violet-600 px-6 py-6 sm:px-8 dark:border-slate-800">
            <div className="flex items-center gap-4">
              <div className="flex h-12 w-12 items-center justify-center rounded-full bg-white/15 text-lg font-semibold text-white ring-2 ring-white/30">
                {(name.trim()[0] ?? "A").toUpperCase()}
              </div>
              <div>
                <h1 className="text-xl font-semibold tracking-tight text-white sm:text-2xl">
                  Account settings
                </h1>
                <p className="mt-0.5 text-sm text-indigo-100">
                  Manage your profile, notifications, and appearance.
                </p>
              </div>
            </div>
          </header>

          {/* Tabs */}
          <div
            role="tablist"
            aria-label="Account settings sections"
            className="flex gap-1 border-b border-slate-200 bg-slate-50 px-2 pt-2 sm:px-4 dark:border-slate-800 dark:bg-slate-900/60"
          >
            {TABS.map((tab, i) => {
              const selected = activeTab === tab.id;
              const Icon = tab.icon;
              return (
                <button
                  key={tab.id}
                  ref={(el) => {
                    tabRefs.current[tab.id] = el;
                  }}
                  role="tab"
                  id={`tab-${tab.id}`}
                  aria-selected={selected}
                  aria-controls={`panel-${tab.id}`}
                  tabIndex={selected ? 0 : -1}
                  data-testid={tab.testId}
                  onClick={() => setActiveTab(tab.id)}
                  onKeyDown={(e) => handleTabKeyDown(e, i)}
                  className={clsx(
                    "flex flex-1 items-center justify-center gap-2 rounded-t-lg border-b-2 px-3 py-3 text-sm font-medium transition-colors",
                    "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-indigo-500",
                    selected
                      ? "border-indigo-600 bg-white text-indigo-600 dark:border-indigo-400 dark:bg-slate-900 dark:text-indigo-400"
                      : "border-transparent text-slate-500 hover:border-slate-300 hover:text-slate-700 dark:text-slate-400 dark:hover:border-slate-700 dark:hover:text-slate-200"
                  )}
                >
                  <Icon className="h-4 w-4 shrink-0" aria-hidden="true" />
                  <span className="hidden sm:inline">{tab.label}</span>
                  <span class="sm:hidden">{tab.label.split(" ")[0]}</span>
                </button>
              );
            })}
          </div>

          {/* Panels */}
          <div className="p-6 sm:p-8">
            {activeTab === "profile" && (
              <div
                role="tabpanel"
                id="panel-profile"
                aria-labelledby="tab-profile"
                data-testid="panel-profile"
              >
                <h2 className="text-lg font-semibold">Profile</h2>
                <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
                  This information is displayed on your public profile.
                </p>

                <form
                  className="mt-6 space-y-5"
                  onSubmit={(e) => {
                    e.preventDefault();
                    if (dirty) handleSave();
                  }}
                >
                  <div>
                    <label
                      htmlFor="name-input"
                      className="block text-sm font-medium text-slate-700 dark:text-slate-300"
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
                      className="mt-1.5 block w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm shadow-sm placeholder:text-slate-400 focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/30 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
                      placeholder="Your full name"
                    />
                  </div>

                  <div>
                    <label
                      htmlFor="bio-input"
                      className="block text-sm font-medium text-slate-700 dark:text-slate-300"
                    >
                      Bio
                    </label>
                    <textarea
                      id="bio-input"
                      data-testid="bio"
                      rows={4}
                      value={bio}
                      onChange={(e) => setBio(e.target.value)}
                      className="mt-1.5 block w-full resize-y rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm shadow-sm placeholder:text-slate-400 focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/30 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
                      placeholder="Tell us a little about yourself"
                    />
                    <p className="mt-1.5 text-xs text-slate-400 dark:text-slate-500">
                      Max 240 characters.
                    </p>
                  </div>

                  <div className="flex items-center justify-end gap-3 pt-1">
                    <button
                      type="button"
                      disabled={!dirty}
                      onClick={() => {
                        setName(savedName);
                        setBio(savedBio);
                      }}
                      className="rounded-lg px-3 py-2 text-sm font-medium text-slate-500 transition-colors hover:text-slate-700 disabled:cursor-not-allowed disabled:opacity-40 dark:text-slate-400 dark:hover:text-slate-200"
                    >
                      Reset
                    </button>
                    <button
                      type="submit"
                      data-testid="save"
                      disabled={!dirty}
                      className={clsx(
                        "inline-flex items-center gap-2 rounded-lg bg-indigo-600 px-4 py-2 text-sm font-semibold text-white shadow-sm transition-colors",
                        "hover:bg-indigo-500 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-indigo-500",
                        "disabled:cursor-not-allowed disabled:opacity-50 disabled:hover:bg-indigo-600"
                      )}
                    >
                      <Save className="h-4 w-4" aria-hidden="true" />
                      Save changes
                    </button>
                  </div>
                </form>
              </div>
            )}

            {activeTab === "notifications" && (
              <div
                role="tabpanel"
                id="panel-notifications"
                aria-labelledby="tab-notifications"
                data-testid="panel-notifications"
              >
                <h2 className="text-lg font-semibold">Notifications</h2>
                <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
                  Choose how you want to hear from us.
                </p>

                <ul className="mt-6 divide-y divide-slate-200 rounded-xl border border-slate-200 dark:divide-slate-800 dark:border-slate-800">
                  <li className="flex items-center justify-between gap-4 p-4">
                    <div className="flex items-center gap-3">
                      <span className="flex h-9 w-9 items-center justify-center rounded-lg bg-indigo-50 text-indigo-600 dark:bg-indigo-500/15 dark:text-indigo-400">
                        <Mail className="h-4 w-4" aria-hidden="true" />
                      </span>
                      <div>
                        <p className="text-sm font-medium">Email</p>
                        <p className="text-xs text-slate-500 dark:text-slate-400">
                          Receive updates and replies by email.
                        </p>
                      </div>
                    </div>
                    <Switch
                      checked={emailOn}
                      onChange={setEmailOn}
                      label="Email notifications"
                    />
                  </li>
                  <li className="flex items-center justify-between gap-4 p-4">
                    <div className="flex items-center gap-3">
                      <span className="flex h-9 w-9 items-center justify-center rounded-lg bg-indigo-50 text-indigo-600 dark:bg-indigo-500/15 dark:text-indigo-400">
                        <Smartphone className="h-4 w-4" aria-hidden="true" />
                      </span>
                      <div>
                        <p className="text-sm font-medium">Push</p>
                        <p className="text-xs text-slate-500 dark:text-slate-400">
                          Push notifications on your devices.
                        </p>
                      </div>
                    </div>
                    <Switch
                      checked={pushOn}
                      onChange={setPushOn}
                      label="Push notifications"
                    />
                  </li>
                  <li className="flex items-center justify-between gap-4 p-4">
                    <div className="flex items-center gap-3">
                      <span className="flex h-9 w-9 items-center justify-center rounded-lg bg-indigo-50 text-indigo-600 dark:bg-indigo-500/15 dark:text-indigo-400">
                        <Bell className="h-4 w-4" aria-hidden="true" />
                      </span>
                      <div>
                        <p className="text-sm font-medium">Weekly digest</p>
                        <p className="text-xs text-slate-500 dark:text-slate-400">
                          A summary of activity every Monday.
                        </p>
                      </div>
                    </div>
                    <Switch
                      checked={digestOn}
                      onChange={setDigestOn}
                      label="Weekly digest"
                    />
                  </li>
                </ul>
              </div>
            )}

            {activeTab === "appearance" && (
              <div
                role="tabpanel"
                id="panel-appearance"
                aria-labelledby="tab-appearance"
                data-testid="panel-appearance"
              >
                <h2 className="text-lg font-semibold">Appearance</h2>
                <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
                  Customize how the app looks on this device.
                </p>

                <div className="mt-6 flex items-center justify-between gap-4 rounded-xl border border-slate-200 p-4 dark:border-slate-800">
                  <div className="flex items-center gap-3">
                    <span className="flex h-9 w-9 items-center justify-center rounded-lg bg-indigo-50 text-indigo-600 dark:bg-indigo-500/15 dark:text-indigo-400">
                      {darkMode ? (
                        <Moon className="h-4 w-4" aria-hidden="true" />
                      ) : (
                        <Sun className="h-4 w-4" aria-hidden="true" />
                      )}
                    </span>
                    <div>
                      <p className="text-sm font-medium">Dark mode</p>
                      <p className="text-xs text-slate-500 dark:text-slate-400">
                        {darkMode
                          ? "Dark theme is on."
                          : "Use the light theme."}
                      </p>
                    </div>
                  </div>
                  <Switch
                    checked={darkMode}
                    onChange={setDarkMode}
                    label="Dark mode"
                    testId="dark-toggle"
                  />
                </div>
              </div>
            )}
          </div>
        </div>

        <p className="mt-6 text-center text-xs text-slate-400 dark:text-slate-500">
          Changes are saved to your account automatically after saving.
        </p>
      </main>

      {/* Toast */}
      <div
        aria-live="polite"
        className="pointer-events-none fixed inset-x-0 bottom-6 z-50 flex justify-center px-4"
      >
        {toastVisible && (
          <div
            data-testid="toast"
            className="pointer-events-auto inline-flex items-center gap-2 rounded-full bg-slate-900 px-4 py-2.5 text-sm font-medium text-white shadow-lg ring-1 ring-white/10 dark:bg-white dark:text-slate-900"
          >
            <Check className="h-4 w-4 text-emerald-400 dark:text-emerald-600" aria-hidden="true" />
            Saved
          </div>
        )}
      </div>
    </div>
  );
}
