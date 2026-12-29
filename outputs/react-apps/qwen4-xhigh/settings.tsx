import { useCallback, useEffect, useId, useRef, useState } from "react";
import type { FormEvent, KeyboardEvent } from "react";
import { Bell, Check, Palette, UserRound } from "lucide-react";
import type { LucideIcon } from "lucide-react";
import clsx from "clsx";

/* ------------------------------ Types & consts ----------------------------- */

type TabId = "profile" | "notifications" | "appearance";

interface TabDef {
  id: TabId;
  label: string;
  testId: string;
  Icon: LucideIcon;
}

const TABS: TabDef[] = [
  { id: "profile", label: "Profile", testId: "tab-profile", Icon: UserRound },
  { id: "notifications", label: "Notifications", testId: "tab-notifications", Icon: Bell },
  { id: "appearance", label: "Appearance", testId: "tab-appearance", Icon: Palette },
];

const BIO_MAX_LENGTH = 280;

const inputClasses = clsx(
  "mt-1.5 block w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm",
  "text-slate-900 shadow-sm transition-colors placeholder:text-slate-400",
  "focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/30",
  "dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100 dark:placeholder:text-slate-500",
);

/* ------------------------------ Toggle controls ----------------------------- */

interface ToggleSwitchProps {
  checked: boolean;
  onCheckedChange: (checked: boolean) => void;
  labelId: string;
  describedById?: string;
  testId?: string;
}

function ToggleSwitch({ checked, onCheckedChange, labelId, describedById, testId }: ToggleSwitchProps) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-labelledby={labelId}
      aria-describedby={describedById}
      data-testid={testId}
      onClick={() => onCheckedChange(!checked)}
      className={clsx(
        "relative inline-flex h-6 w-11 shrink-0 cursor-pointer items-center rounded-full",
        "transition-colors duration-200 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-indigo-500",
        checked ? "bg-indigo-600 dark:bg-indigo-500" : "bg-slate-300 dark:bg-slate-600",
      )}
    >
      <span
        aria-hidden="true"
        className={clsx(
          "pointer-events-none inline-block h-4 w-4 rounded-full bg-white shadow-md transition-transform duration-200",
          checked ? "translate-x-6" : "translate-x-1",
        )}
      />
    </button>
  );
}

interface ToggleRowProps {
  label: string;
  description: string;
  checked: boolean;
  onCheckedChange: (checked: boolean) => void;
  testId?: string;
}

function ToggleRow({ label, description, checked, onCheckedChange, testId }: ToggleRowProps) {
  const labelId = useId();
  const descriptionId = useId();

  return (
    <div className="flex items-center justify-between gap-4 rounded-xl border border-slate-200 bg-slate-50 px-4 py-3.5 dark:border-slate-800 dark:bg-slate-800/60">
      <div className="min-w-0">
        <p id={labelId} className="text-sm font-medium text-slate-900 dark:text-slate-100">
          {label}
        </p>
        <p id={descriptionId} className="mt-0.5 text-sm text-slate-500 dark:text-slate-400">
          {description}
        </p>
      </div>
      <ToggleSwitch
        checked={checked}
        onCheckedChange={onCheckedChange}
        labelId={labelId}
        describedById={descriptionId}
        testId={testId}
      />
    </div>
  );
}

/* ------------------------------ Profile panel ------------------------------- */

interface ProfileData {
  name: string;
  bio: string;
}

function ProfilePanel({ onSaved }: { onSaved: () => void }) {
  const [profile, setProfile] = useState<ProfileData>({ name: "Alex Morgan", bio: "" });
  const [savedProfile, setSavedProfile] = useState<ProfileData>(profile);

  const dirty = profile.name !== savedProfile.name || profile.bio !== savedProfile.bio;

  const handleSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!dirty) return;
    setSavedProfile(profile);
    onSaved();
  };

  return (
    <form onSubmit={handleSubmit} noValidate className="space-y-5">
      <div>
        <label htmlFor="profile-name" className="block text-sm font-medium text-slate-700 dark:text-slate-300">
          Full name
        </label>
        <input
          id="profile-name"
          data-testid="name"
          type="text"
          autoComplete="name"
          value={profile.name}
          onChange={(event) => setProfile((prev) => ({ ...prev, name: event.target.value }))}
          className={inputClasses}
        />
      </div>

      <div>
        <div className="flex items-baseline justify-between">
          <label htmlFor="profile-bio" className="block text-sm font-medium text-slate-700 dark:text-slate-300">
            Bio
          </label>
          <span className="text-xs tabular-nums text-slate-400 dark:text-slate-500">
            {profile.bio.length}/{BIO_MAX_LENGTH}
          </span>
        </div>
        <textarea
          id="profile-bio"
          data-testid="bio"
          rows={4}
          maxLength={BIO_MAX_LENGTH}
          value={profile.bio}
          onChange={(event) => setProfile((prev) => ({ ...prev, bio: event.target.value }))}
          placeholder="Tell others a little bit about yourself…"
          className={clsx(inputClasses, "resize-none")}
        />
        <p className="mt-1.5 text-xs text-slate-500 dark:text-slate-400">
          Optional. Your bio appears on your public profile.
        </p>
      </div>

      <div className="flex items-center justify-between gap-3 border-t border-slate-200 pt-5 dark:border-slate-800">
        <span
          className={clsx(
            "text-xs transition-opacity",
            dirty ? "text-amber-600 opacity-100 dark:text-amber-400" : "opacity-0",
          )}
          role="status"
        >
          Unsaved changes
        </span>
        <div className="flex items-center gap-2.5">
          <button
            type="button"
            onClick={() => setProfile(savedProfile)}
            disabled={!dirty}
            className={clsx(
              "rounded-lg border border-slate-300 px-3.5 py-2 text-sm font-medium text-slate-600 transition-colors",
              "hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-50 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800",
              "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-indigo-500",
            )}
          >
            Reset
          </button>
          <button
            type="submit"
            data-testid="save"
            disabled={!dirty}
            className={clsx(
              "rounded-lg bg-indigo-600 px-4 py-2 text-sm font-semibold text-white shadow-sm transition-colors",
              "hover:bg-indigo-500 disabled:cursor-not-allowed disabled:opacity-50 dark:bg-indigo-500 dark:hover:bg-indigo-400",
              "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-indigo-500",
            )}
          >
            Save changes
          </button>
        </div>
      </div>
    </form>
  );
}

/* --------------------------- Notifications panel ---------------------------- */

function NotificationsPanel() {
  const [email, setEmail] = useState(true);
  const [push, setPush] = useState(false);
  const [weeklyDigest, setWeeklyDigest] = useState(false);

  return (
    <div className="space-y-3">
      <ToggleRow
        label="Email"
        description="Receive account activity and security alerts by email."
        checked={email}
        onCheckedChange={setEmail}
      />
      <ToggleRow
        label="Push"
        description="Send push notifications to this device in real time."
        checked={push}
        onCheckedChange={setPush}
      />
      <ToggleRow
        label="Weekly digest"
        description="Get a summary of your week's highlights every Monday."
        checked={weeklyDigest}
        onCheckedChange={setWeeklyDigest}
      />
      <p className="pt-1 text-xs text-slate-500 dark:text-slate-400">
        Notification preferences apply to all your signed-in devices.
      </p>
    </div>
  );
}

/* ----------------------------- Appearance panel ----------------------------- */

interface ThemePreviewProps {
  name: string;
  active: boolean;
  previewDark: boolean;
  onSelect: () => void;
}

function ThemePreview({ name, active, previewDark, onSelect }: ThemePreviewProps) {
  return (
    <button
      type="button"
      onClick={onSelect}
      aria-pressed={active}
      className={clsx(
        "rounded-xl border p-2 text-left transition-all focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-indigo-500",
        active
          ? "border-indigo-500 ring-2 ring-indigo-500/30 dark:border-indigo-400"
          : "border-slate-200 hover:border-slate-300 dark:border-slate-700 dark:hover:border-slate-600",
      )}
    >
      <span
        className={clsx(
          "block rounded-lg border p-3",
          previewDark ? "border-slate-700 bg-slate-900" : "border-slate-200 bg-slate-50",
        )}
      >
        <span className={clsx("block h-2 w-10 rounded-full", previewDark ? "bg-slate-600" : "bg-slate-300")} />
        <span className={clsx("mt-2 block h-2 w-full rounded-full", previewDark ? "bg-slate-700" : "bg-slate-200")} />
        <span className={clsx("mt-1.5 block h-2 w-2/3 rounded-full", previewDark ? "bg-slate-700" : "bg-slate-200")} />
        <span className="mt-3 block h-5 w-14 rounded-md bg-indigo-500" />
      </span>
      <span className="mt-2 flex items-center justify-between px-1 pb-0.5">
        <span
          className={clsx(
            "text-xs font-medium",
            active ? "text-indigo-600 dark:text-indigo-400" : "text-slate-600 dark:text-slate-300",
          )}
        >
          {name}
        </span>
        {active ? <Check className="h-3.5 w-3.5 text-indigo-600 dark:text-indigo-400" aria-hidden="true" /> : null}
      </span>
    </button>
  );
}

function AppearancePanel({ dark, onDarkChange }: { dark: boolean; onDarkChange: (dark: boolean) => void }) {
  return (
    <div className="space-y-6">
      <ToggleRow
        label="Dark mode"
        description="Use a darker color theme across the entire app."
        checked={dark}
        onCheckedChange={onDarkChange}
        testId="dark-toggle"
      />
      <div>
        <h3 className="text-sm font-medium text-slate-700 dark:text-slate-300">Preview</h3>
        <div className="mt-2.5 grid grid-cols-2 gap-3" role="group" aria-label="Theme preview">
          <ThemePreview name="Light" active={!dark} previewDark={false} onSelect={() => onDarkChange(false)} />
          <ThemePreview name="Dark" active={dark} previewDark onSelect={() => onDarkChange(true)} />
        </div>
      </div>
    </div>
  );
}

/* ---------------------------------- App ------------------------------------ */

export default function App() {
  const [activeTab, setActiveTab] = useState<TabId>("profile");
  const [dark, setDark] = useState(false);
  const [toastVisible, setToastVisible] = useState(false);
  const toastTimerRef = useRef<number | null>(null);
  const tabRefs = useRef<Array<HTMLButtonElement | null>>([]);

  useEffect(() => {
    const root = document.documentElement;
    root.classList.toggle("dark", dark);
    root.style.colorScheme = dark ? "dark" : "light";
  }, [dark]);

  useEffect(
    () => () => {
      if (toastTimerRef.current !== null) window.clearTimeout(toastTimerRef.current);
    },
    [],
  );

  const showToast = useCallback(() => {
    if (toastTimerRef.current !== null) window.clearTimeout(toastTimerRef.current);
    setToastVisible(true);
    toastTimerRef.current = window.setTimeout(() => setToastVisible(false), 3000);
  }, []);

  const handleTabKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    const currentIndex = TABS.findIndex((tab) => tab.id === activeTab);
    let nextIndex: number | null = null;

    if (event.key === "ArrowRight") nextIndex = (currentIndex + 1) % TABS.length;
    else if (event.key === "ArrowLeft") nextIndex = (currentIndex - 1 + TABS.length) % TABS.length;
    else if (event.key === "Home") nextIndex = 0;
    else if (event.key === "End") nextIndex = TABS.length - 1;

    if (nextIndex === null) return;
    event.preventDefault();
    setActiveTab(TABS[nextIndex].id);
    tabRefs.current[nextIndex]?.focus();
  };

  return (
    <div className="min-h-screen bg-slate-100 bg-gradient-to-br from-slate-100 via-white to-indigo-100 px-4 py-10 transition-colors sm:px-6 sm:py-16 dark:from-slate-950 dark:via-slate-950 dark:to-indigo-950/70">
      <main className="mx-auto w-full max-w-2xl">
        <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-xl shadow-slate-900/5 dark:border-slate-800 dark:bg-slate-900 dark:shadow-black/40">
          {/* Header */}
          <header className="border-b border-slate-200 px-5 py-6 dark:border-slate-800 sm:px-8">
            <div className="flex items-center gap-4">
              <div
                aria-hidden="true"
                className="flex h-12 w-12 shrink-0 items-center justify-center rounded-full bg-gradient-to-br from-indigo-500 to-violet-600 text-sm font-semibold text-white shadow-md"
              >
                AM
              </div>
              <div className="min-w-0">
                <h1 className="text-xl font-semibold tracking-tight text-slate-900 dark:text-white">
                  Account settings
                </h1>
                <p className="mt-0.5 text-sm text-slate-500 dark:text-slate-400">
                  Manage your profile, notifications, and appearance.
                </p>
              </div>
            </div>
          </header>

          {/* Tabs */}
          <div className="px-5 pt-6 dark:px-8 sm:px-8">
            <div
              role="tablist"
              aria-label="Account settings sections"
              onKeyDown={handleTabKeyDown}
              className="flex gap-1 rounded-xl bg-slate-100 p-1 dark:bg-slate-800/80"
            >
              {TABS.map((tab, index) => {
                const selected = tab.id === activeTab;
                return (
                  <button
                    key={tab.id}
                    ref={(element) => {
                      tabRefs.current[index] = element;
                    }}
                    id={`tab-${tab.id}`}
                    type="button"
                    role="tab"
                    aria-selected={selected}
                    aria-controls={`panel-${tab.id}`}
                    tabIndex={selected ? 0 : -1}
                    data-testid={tab.testId}
                    aria-label={tab.label}
                    onClick={() => setActiveTab(tab.id)}
                    className={clsx(
                      "flex min-w-0 flex-1 items-center justify-center gap-1.5 rounded-lg px-2 py-2 font-medium",
                      "transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-indigo-500",
                      "text-xs sm:gap-2 sm:px-3 sm:text-sm",
                      selected
                        ? "bg-white text-slate-900 shadow-sm dark:bg-slate-950 dark:text-white"
                        : "text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-200",
                    )}
                  >
                    <tab.Icon aria-hidden="true" className="h-4 w-4 shrink-0" />
                    <span className="truncate">{tab.label}</span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Active panel */}
          <div className="px-5 py-6 dark:px-8 sm:px-8">
            <div
              role="tabpanel"
              id={`panel-${activeTab}`}
              aria-labelledby={`tab-${activeTab}`}
              tabIndex={0}
              className="rounded-xl focus-visible:outline-none"
            >
              {activeTab === "profile" && <ProfilePanel onSaved={showToast} />}
              {activeTab === "notifications" && <NotificationsPanel />}
              {activeTab === "appearance" && <AppearancePanel dark={dark} onDarkChange={setDark} />}
            </div>
          </div>
        </div>

        <p className="mt-4 text-center text-xs text-slate-500 dark:text-slate-400">
          Signed in as{" "}
          <span className="font-medium text-slate-700 dark:text-slate-300">alex.morgan@example.com</span>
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
            className="pointer-events-auto flex animate-[toast-in_220ms_ease-out] items-center gap-2.5 rounded-full bg-slate-900 py-2 pl-2.5 pr-5 text-sm font-medium text-white shadow-lg dark:bg-white dark:text-slate-900"
          >
            <span
              aria-hidden="true"
              className="flex h-5 w-5 items-center justify-center rounded-full bg-emerald-500 text-white dark:bg-emerald-400 dark:text-emerald-950"
            >
              <Check className="h-3 w-3" strokeWidth={3} />
            </span>
            Saved
          </div>
        )}
      </div>

      <style>{`
        @keyframes toast-in {
          from {
            opacity: 0;
            transform: translateY(10px) scale(0.96);
          }
          to {
            opacity: 1;
            transform: translateY(0) scale(1);
          }
        }
      `}</style>
    </div>
  );
}
