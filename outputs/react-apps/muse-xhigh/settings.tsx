import {
  useEffect,
  useRef,
  useState,
  type FormEvent,
  type KeyboardEvent,
} from 'react';
import {
  BadgeCheck,
  Bell,
  Check,
  Eye,
  Info,
  Mail,
  Moon,
  Newspaper,
  Palette,
  RotateCcw,
  Save,
  Smartphone,
  Sun,
  User,
  type LucideIcon,
} from 'lucide-react';
import { clsx } from 'clsx';

type TabId = 'profile' | 'notifications' | 'appearance';

interface TabDefinition {
  id: TabId;
  label: string;
  icon: LucideIcon;
}

const TABS: TabDefinition[] = [
  { id: 'profile', label: 'Profile', icon: User },
  { id: 'notifications', label: 'Notifications', icon: Bell },
  { id: 'appearance', label: 'Appearance', icon: Palette },
];

type NotificationKey = 'email' | 'push' | 'digest';

interface NotificationDefinition {
  key: NotificationKey;
  label: string;
  description: string;
  icon: LucideIcon;
  testId: string;
}

const NOTIFICATIONS: NotificationDefinition[] = [
  {
    key: 'email',
    label: 'Email notifications',
    description: 'Receive updates, replies, and important changes in your inbox.',
    icon: Mail,
    testId: 'notification-email',
  },
  {
    key: 'push',
    label: 'Push notifications',
    description: 'Get instant alerts on your phone, tablet, and desktop.',
    icon: Smartphone,
    testId: 'notification-push',
  },
  {
    key: 'digest',
    label: 'Weekly digest',
    description: 'A short summary of your activity, delivered every Monday morning.',
    icon: Newspaper,
    testId: 'notification-digest',
  },
];

const INITIAL_PROFILE = {
  name: 'Alex Morgan',
  bio: 'Product designer building accessible, human-centered experiences.',
};

interface ToggleSwitchProps {
  checked: boolean;
  onChange: () => void;
  label: string;
  testId?: string;
}

function ToggleSwitch({ checked, onChange, label, testId }: ToggleSwitchProps) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      data-testid={testId}
      onClick={onChange}
      className={clsx(
        'relative inline-flex h-6 w-11 shrink-0 items-center rounded-full transition-colors duration-200',
        'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500 focus-visible:ring-offset-2 dark:focus-visible:ring-offset-slate-900',
        checked
          ? 'bg-indigo-600 hover:bg-indigo-500'
          : 'bg-slate-300 hover:bg-slate-400 dark:bg-slate-700 dark:hover:bg-slate-600',
      )}
    >
      <span
        aria-hidden="true"
        className={clsx(
          'absolute left-0.5 top-0.5 block h-5 w-5 rounded-full bg-white shadow transition-transform duration-200',
          checked && 'translate-x-5',
        )}
      />
    </button>
  );
}

export default function App() {
  const [activeTab, setActiveTab] = useState<TabId>('profile');

  const [name, setName] = useState(INITIAL_PROFILE.name);
  const [bio, setBio] = useState(INITIAL_PROFILE.bio);
  const [savedProfile, setSavedProfile] = useState(INITIAL_PROFILE);
  const [showToast, setShowToast] = useState(false);

  const [notifications, setNotifications] = useState<Record<NotificationKey, boolean>>({
    email: true,
    push: false,
    digest: false,
  });

  const [isDark, setIsDark] = useState(false);

  const tabRefs = useRef<Array<HTMLButtonElement | null>>([]);
  const toastTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const isDirty = name !== savedProfile.name || bio !== savedProfile.bio;
  const enabledCount = Object.values(notifications).filter(Boolean).length;
  const displayName = name.trim() || 'Alex Morgan';
  const initials =
    displayName
      .split(/\s+/)
      .filter(Boolean)
      .slice(0, 2)
      .map((part) => part[0]?.toUpperCase())
      .join('') || 'AM';

  useEffect(() => {
    document.documentElement.classList.toggle('dark', isDark);
  }, [isDark]);

  useEffect(() => {
    return () => {
      if (toastTimerRef.current) {
        clearTimeout(toastTimerRef.current);
      }
    };
  }, []);

  const handleTabKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    const currentIndex = TABS.findIndex((tab) => tab.id === activeTab);
    if (currentIndex === -1) return;

    let nextIndex: number | null = null;

    if (event.key === 'ArrowRight') {
      nextIndex = (currentIndex + 1) % TABS.length;
    } else if (event.key === 'ArrowLeft') {
      nextIndex = (currentIndex - 1 + TABS.length) % TABS.length;
    } else if (event.key === 'Home') {
      nextIndex = 0;
    } else if (event.key === 'End') {
      nextIndex = TABS.length - 1;
    }

    if (nextIndex !== null) {
      event.preventDefault();
      setActiveTab(TABS[nextIndex].id);
      tabRefs.current[nextIndex]?.focus();
    }
  };

  const handleSave = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!isDirty) return;

    setSavedProfile({ name, bio });
    setShowToast(true);

    if (toastTimerRef.current) {
      clearTimeout(toastTimerRef.current);
    }
    toastTimerRef.current = setTimeout(() => setShowToast(false), 3000);
  };

  const handleReset = () => {
    setName(savedProfile.name);
    setBio(savedProfile.bio);
  };

  const toggleNotification = (key: NotificationKey) => {
    setNotifications((prev) => ({ ...prev, [key]: !prev[key] }));
  };

  const ThemeIcon = isDark ? Sun : Moon;

  return (
    <div className="relative min-h-screen bg-slate-100 font-sans text-slate-900 transition-colors duration-300 dark:bg-slate-950 dark:text-slate-100">
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-x-0 top-0 h-72 bg-gradient-to-b from-indigo-200/60 via-indigo-100/30 to-transparent dark:from-indigo-950/50 dark:via-indigo-950/20 dark:to-transparent"
      />

      <main className="relative z-10 mx-auto w-full max-w-3xl px-4 py-6 sm:px-6 sm:py-12">
        <section className="overflow-hidden rounded-2xl bg-white shadow-xl shadow-slate-900/5 ring-1 ring-slate-200 dark:bg-slate-900 dark:shadow-black/30 dark:ring-slate-800">
          <div
            aria-hidden="true"
            className="h-1.5 bg-gradient-to-r from-indigo-600 via-violet-500 to-fuchsia-500"
          />

          {/* Header */}
          <header className="flex flex-col gap-4 border-b border-slate-200 px-5 py-6 dark:border-slate-800 sm:flex-row sm:items-center sm:justify-between sm:px-8">
            <div className="flex min-w-0 items-center gap-4">
              <div
                aria-hidden="true"
                className="flex h-12 w-12 shrink-0 items-center justify-center rounded-full bg-indigo-600 text-base font-semibold text-white ring-4 ring-indigo-100 dark:bg-indigo-500 dark:ring-indigo-500/20 sm:h-14 sm:w-14 sm:text-lg"
              >
                {initials}
              </div>
              <div className="min-w-0">
                <h1 className="text-xl font-bold tracking-tight sm:text-2xl">
                  Account Settings
                </h1>
                <p className="mt-0.5 text-sm text-slate-500 dark:text-slate-400">
                  Manage your profile, notifications, and appearance.
                </p>
              </div>
            </div>

            <div className="hidden shrink-0 items-center gap-2 self-start rounded-full bg-emerald-50 px-3 py-1.5 text-xs font-medium text-emerald-700 ring-1 ring-emerald-200 dark:bg-emerald-500/10 dark:text-emerald-400 dark:ring-emerald-500/20 sm:flex sm:self-center">
              <span className="h-1.5 w-1.5 rounded-full bg-emerald-500" aria-hidden="true" />
              Account active
            </div>
          </header>

          {/* Tabs */}
          <div className="px-4 pt-5 sm:px-6">
            <div
              role="tablist"
              aria-label="Account settings sections"
              onKeyDown={handleTabKeyDown}
              className="grid grid-cols-3 gap-1 rounded-xl bg-slate-100 p-1 dark:bg-slate-800"
            >
              {TABS.map((tab, index) => {
                const Icon = tab.icon;
                const selected = activeTab === tab.id;
                return (
                  <button
                    key={tab.id}
                    ref={(el) => {
                      tabRefs.current[index] = el;
                    }}
                    type="button"
                    role="tab"
                    id={`tab-${tab.id}`}
                    data-testid={`tab-${tab.id}`}
                    aria-selected={selected}
                    aria-controls={`panel-${tab.id}`}
                    tabIndex={selected ? 0 : -1}
                    onClick={() => setActiveTab(tab.id)}
                    className={clsx(
                      'flex items-center justify-center gap-1.5 whitespace-nowrap rounded-lg px-2 py-2.5 text-xs font-medium transition-all duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500 sm:gap-2 sm:px-4 sm:text-sm',
                      selected
                        ? 'bg-white text-indigo-700 shadow-sm ring-1 ring-slate-200 dark:bg-slate-900 dark:text-indigo-300 dark:ring-slate-700'
                        : 'text-slate-600 hover:bg-white/60 hover:text-slate-900 dark:text-slate-400 dark:hover:bg-slate-900/60 dark:hover:text-slate-100',
                    )}
                  >
                    <Icon
                      aria-hidden="true"
                      className="h-4 w-4 shrink-0 sm:h-[18px] sm:w-[18px]"
                    />
                    <span>{tab.label}</span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Panel */}
          <div
            role="tabpanel"
            id={`panel-${activeTab}`}
            aria-labelledby={`tab-${activeTab}`}
            tabIndex={0}
            className="px-5 py-6 focus:outline-none sm:px-8 sm:py-8"
          >
            {activeTab === 'profile' && (
              <>
                <div className="flex flex-col gap-1 sm:flex-row sm:items-end sm:justify-between">
                  <div>
                    <h2 className="text-base font-semibold">Profile</h2>
                    <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
                      This information appears on your public profile.
                    </p>
                  </div>
                </div>

                <div className="mt-6 flex items-center gap-4 rounded-xl bg-slate-50 p-4 ring-1 ring-slate-200 dark:bg-slate-800/50 dark:ring-slate-800">
                  <div
                    aria-hidden="true"
                    className="flex h-16 w-16 shrink-0 items-center justify-center rounded-full bg-indigo-600 text-xl font-semibold text-white ring-4 ring-indigo-100 dark:bg-indigo-500 dark:ring-indigo-500/20"
                  >
                    {initials}
                  </div>
                  <div className="min-w-0">
                    <p className="flex items-center gap-1.5 truncate font-semibold">
                      {displayName}
                      <BadgeCheck
                        aria-hidden="true"
                        className="h-4 w-4 shrink-0 text-indigo-500"
                      />
                    </p>
                    <p className="truncate text-sm text-slate-500 dark:text-slate-400">
                      alex.morgan@example.com
                    </p>
                    <p className="mt-0.5 text-xs text-slate-400 dark:text-slate-500">
                      Verified account · Member since 2022
                    </p>
                  </div>
                </div>

                <form onSubmit={handleSave} className="mt-6 space-y-5">
                  <div>
                    <label
                      htmlFor="name-input"
                      className="mb-1.5 block text-sm font-medium"
                    >
                      Full name
                    </label>
                    <input
                      id="name-input"
                      data-testid="name"
                      type="text"
                      autoComplete="name"
                      value={name}
                      onChange={(event) => setName(event.target.value)}
                      className="w-full rounded-lg border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/30 dark:border-slate-700 dark:bg-slate-900 dark:text-white dark:placeholder:text-slate-500"
                    />
                  </div>

                  <div>
                    <label
                      htmlFor="bio-input"
                      className="mb-1.5 block text-sm font-medium"
                    >
                      Bio
                    </label>
                    <textarea
                      id="bio-input"
                      data-testid="bio"
                      rows={4}
                      maxLength={500}
                      value={bio}
                      onChange={(event) => setBio(event.target.value)}
                      placeholder="Tell us a little about yourself…"
                      className="w-full resize-y rounded-lg border border-slate-300 bg-white px-3.5 py-2.5 text-sm leading-6 text-slate-900 placeholder:text-slate-400 focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/30 dark:border-slate-700 dark:bg-slate-900 dark:text-white dark:placeholder:text-slate-500"
                    />
                    <p className="mt-1.5 text-right text-xs tabular-nums text-slate-400 dark:text-slate-500">
                      {bio.length} / 500
                    </p>
                  </div>

                  <div className="flex flex-col-reverse gap-4 border-t border-slate-200 pt-5 dark:border-slate-800 sm:flex-row sm:items-center sm:justify-between">
                    <p
                      aria-live="polite"
                      className="flex items-center gap-2 text-sm text-slate-500 dark:text-slate-400"
                    >
                      <span
                        aria-hidden="true"
                        className={clsx(
                          'h-2 w-2 rounded-full',
                          isDirty ? 'bg-amber-500' : 'bg-emerald-500',
                        )}
                      />
                      {isDirty ? 'Unsaved changes' : 'All changes saved'}
                    </p>

                    <div className="flex items-center justify-end gap-2">
                      {isDirty && (
                        <button
                          type="button"
                          onClick={handleReset}
                          className="inline-flex items-center gap-2 rounded-lg border border-slate-300 bg-white px-4 py-2.5 text-sm font-medium text-slate-700 transition hover:bg-slate-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800"
                        >
                          <RotateCcw aria-hidden="true" className="h-4 w-4" />
                          Reset
                        </button>
                      )}
                      <button
                        type="submit"
                        data-testid="save"
                        disabled={!isDirty}
                        className="inline-flex items-center gap-2 rounded-lg bg-indigo-600 px-5 py-2.5 text-sm font-medium text-white shadow-sm transition hover:bg-indigo-500 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500 focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-50 disabled:hover:bg-indigo-600 dark:focus-visible:ring-offset-slate-900"
                      >
                        <Save aria-hidden="true" className="h-4 w-4" />
                        Save changes
                      </button>
                    </div>
                  </div>
                </form>
              </>
            )}

            {activeTab === 'notifications' && (
              <>
                <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
                  <div>
                    <h2 className="text-base font-semibold">Notifications</h2>
                    <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
                      Choose how and when you want to hear from us.
                    </p>
                  </div>
                  <span className="inline-flex w-fit shrink-0 items-center rounded-full bg-indigo-50 px-3 py-1 text-xs font-medium text-indigo-700 ring-1 ring-indigo-200 dark:bg-indigo-500/10 dark:text-indigo-300 dark:ring-indigo-500/20">
                    {enabledCount} of {NOTIFICATIONS.length} enabled
                  </span>
                </div>

                <div className="mt-6 divide-y divide-slate-200 overflow-hidden rounded-xl border border-slate-200 dark:divide-slate-800 dark:border-slate-800">
                  {NOTIFICATIONS.map((item) => {
                    const Icon = item.icon;
                    const checked = notifications[item.key];
                    return (
                      <div
                        key={item.key}
                        className="flex items-center gap-4 bg-white px-4 py-4 dark:bg-slate-900 sm:px-5"
                      >
                        <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-indigo-50 text-indigo-600 ring-1 ring-indigo-100 dark:bg-indigo-500/10 dark:text-indigo-400 dark:ring-indigo-500/20">
                          <Icon aria-hidden="true" className="h-5 w-5" />
                        </div>
                        <div className="min-w-0 flex-1">
                          <p className="text-sm font-medium">{item.label}</p>
                          <p className="mt-0.5 text-sm text-slate-500 dark:text-slate-400">
                            {item.description}
                          </p>
                        </div>
                        <ToggleSwitch
                          checked={checked}
                          onChange={() => toggleNotification(item.key)}
                          label={item.label}
                          testId={item.testId}
                        />
                      </div>
                    );
                  })}
                </div>

                <p className="mt-4 flex items-start gap-2 text-sm text-slate-500 dark:text-slate-400">
                  <Info aria-hidden="true" className="mt-0.5 h-4 w-4 shrink-0" />
                  Changes are applied immediately. You can update these preferences
                  at any time.
                </p>
              </>
            )}

            {activeTab === 'appearance' && (
              <>
                <div>
                  <h2 className="text-base font-semibold">Appearance</h2>
                  <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
                    Make the app look the way you like it.
                  </p>
                </div>

                <div className="mt-6 flex items-center gap-4 rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900 sm:p-5">
                  <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-lg bg-slate-900 text-amber-300 ring-1 ring-slate-900 dark:bg-slate-800 dark:text-indigo-300 dark:ring-slate-700">
                    <ThemeIcon aria-hidden="true" className="h-5 w-5" />
                  </div>
                  <div className="min-w-0 flex-1">
                    <p className="flex flex-wrap items-center gap-2 text-sm font-medium">
                      Dark mode
                      <span className="rounded-full bg-slate-100 px-2 py-0.5 text-xs font-medium text-slate-600 ring-1 ring-slate-200 dark:bg-slate-800 dark:text-slate-300 dark:ring-slate-700">
                        {isDark ? 'Dark' : 'Light'}
                      </span>
                    </p>
                    <p className="mt-0.5 text-sm text-slate-500 dark:text-slate-400">
                      Switch between a light and a dark theme across the whole app.
                    </p>
                  </div>
                  <ToggleSwitch
                    checked={isDark}
                    onChange={() => setIsDark((value) => !value)}
                    label="Dark mode"
                    testId="dark-toggle"
                  />
                </div>

                <div className="mt-6 grid gap-4 sm:grid-cols-2">
                  <div className="rounded-xl border border-slate-200 p-4 dark:border-slate-800">
                    <div className="mb-4 flex items-center justify-between">
                      <p className="flex items-center gap-2 text-sm font-medium">
                        <Eye aria-hidden="true" className="h-4 w-4 text-slate-400" />
                        Preview
                      </p>
                      <span className="rounded-full bg-slate-100 px-2 py-0.5 text-xs font-medium text-slate-600 ring-1 ring-slate-200 dark:bg-slate-800 dark:text-slate-300 dark:ring-slate-700">
                        {isDark ? 'Dark' : 'Light'}
                      </span>
                    </div>

                    <div
                      aria-hidden="true"
                      className={clsx(
                        'rounded-lg border p-4 transition-colors duration-300',
                        isDark
                          ? 'border-slate-700 bg-slate-900 text-slate-100'
                          : 'border-slate-200 bg-white text-slate-900',
                      )}
                    >
                      <div className="mb-3 flex items-center gap-1.5">
                        <span className="h-2.5 w-2.5 rounded-full bg-rose-400" />
                        <span className="h-2.5 w-2.5 rounded-full bg-amber-400" />
                        <span className="h-2.5 w-2.5 rounded-full bg-emerald-400" />
                      </div>
                      <div className={clsx('h-3 w-2/3 rounded', isDark ? 'bg-slate-600' : 'bg-slate-300')} />
                      <div className={clsx('mt-2 h-2 w-full rounded', isDark ? 'bg-slate-700' : 'bg-slate-200')} />
                      <div className={clsx('mt-2 h-2 w-5/6 rounded', isDark ? 'bg-slate-700' : 'bg-slate-200')} />
                      <div className="mt-4 h-7 w-24 rounded-md bg-indigo-600" />
                    </div>
                  </div>

                  <div className="rounded-xl border border-slate-200 p-4 dark:border-slate-800">
                    <p className="text-sm font-medium">Why switch?</p>
                    <ul className="mt-3 space-y-3 text-sm text-slate-600 dark:text-slate-300">
                      <li className="flex items-start gap-2">
                        <Check aria-hidden="true" className="mt-0.5 h-4 w-4 shrink-0 text-emerald-500" />
                        Easier on the eyes in low light
                      </li>
                      <li className="flex items-start gap-2">
                        <Check aria-hidden="true" className="mt-0.5 h-4 w-4 shrink-0 text-emerald-500" />
                        Applies instantly to this screen
                      </li>
                      <li className="flex items-start gap-2">
                        <Check aria-hidden="true" className="mt-0.5 h-4 w-4 shrink-0 text-emerald-500" />
                        Comfortable in bright and dim rooms
                      </li>
                      <li className="flex items-start gap-2">
                        <Check aria-hidden="true" className="mt-0.5 h-4 w-4 shrink-0 text-emerald-500" />
                        Easy to switch back at any time
                      </li>
                    </ul>
                  </div>
                </div>
              </>
            )}
          </div>

          <footer className="border-t border-slate-200 px-5 py-4 text-center text-xs text-slate-400 dark:border-slate-800 dark:text-slate-500 sm:px-8">
            Settings are stored on this device.
          </footer>
        </section>
      </main>

      {showToast && (
        <div
          role="status"
          aria-live="polite"
          data-testid="toast"
          className="pointer-events-none fixed inset-x-4 bottom-4 z-50 flex justify-center sm:inset-x-auto sm:right-6 sm:bottom-6 sm:justify-end"
        >
          <div className="flex items-center gap-3 rounded-xl bg-slate-900 px-4 py-3 text-white shadow-2xl ring-1 ring-slate-700 dark:bg-white dark:text-slate-900 dark:ring-slate-200">
            <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-emerald-500 text-white">
              <Check aria-hidden="true" className="h-4 w-4" />
            </span>
            <span>
              <span className="block text-sm font-semibold leading-5">Saved</span>
              <span className="block text-xs leading-5 text-slate-300 dark:text-slate-500">
                Your changes have been updated.
              </span>
            </span>
          </div>
        </div>
      )}
    </div>
  );
}
