import { useEffect, useState, type ReactNode } from "react";
import { useForm, useWatch } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import { clsx } from "clsx";
import {
  AlertCircle,
  ArrowRight,
  Check,
  Eye,
  EyeOff,
  Hash,
  Loader2,
  Lock,
  Mail,
  Sparkles,
} from "lucide-react";

/* ------------------------------------------------------------------ */
/*  Schema                                                             */
/* ------------------------------------------------------------------ */

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
const WHOLE_NUMBER_PATTERN = /^-?\d+$/;

const formSchema = z
  .object({
    email: z
      .string()
      .trim()
      .min(1, "Email is required.")
      .refine((value) => EMAIL_PATTERN.test(value), "Enter a valid email address."),
    password: z
      .string()
      .min(1, "Password is required.")
      .min(8, "Use at least 8 characters.")
      .refine((value) => /[A-Z]/.test(value), "Add at least one uppercase letter.")
      .refine((value) => /\d/.test(value), "Add at least one number."),
    confirm: z.string().min(1, "Re-enter your password."),
    age: z
      .string()
      .trim()
      .min(1, "Age is required.")
      .refine((value) => WHOLE_NUMBER_PATTERN.test(value), "Enter a whole number.")
      .refine(
        (value) => {
          const parsed = Number(value);
          return parsed >= 18 && parsed <= 120;
        },
        "Age must be between 18 and 120.",
      ),
    terms: z.boolean().refine((value) => value, "Accept the terms to continue."),
  })
  .refine((values) => values.password === values.confirm, {
    message: "Passwords do not match.",
    path: ["confirm"],
  });

type FormValues = z.infer<typeof formSchema>;

const DEFAULT_VALUES: FormValues = {
  email: "",
  password: "",
  confirm: "",
  age: "",
  terms: false,
};

type SubmitResult = { email: string; age: string };

const PERKS = [
  "14-day trial — no credit card required",
  "SSO, audit logs and role-based access",
  "Export your data whenever you want",
];

const sleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

/* ------------------------------------------------------------------ */
/*  Small presentational helpers                                       */
/* ------------------------------------------------------------------ */

function controlClass(hasError: boolean, extra?: string) {
  return clsx(
    "block h-11 w-full rounded-xl border bg-white pl-10 text-sm text-neutral-900 shadow-sm outline-none transition",
    "placeholder:text-neutral-400 focus:ring-4 dark:bg-neutral-950/40 dark:text-neutral-100 dark:placeholder:text-neutral-500",
    hasError
      ? "border-rose-400 focus:border-rose-500 focus:ring-rose-500/15 dark:border-rose-500/70"
      : "border-neutral-300 focus:border-indigo-500 focus:ring-indigo-500/15 dark:border-neutral-700",
    extra,
  );
}

function fieldIconClass(hasError: boolean) {
  return clsx(
    "pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 transition",
    hasError ? "text-rose-500" : "text-neutral-400 dark:text-neutral-500",
  );
}

function FieldError({ id, message }: { id: string; message: string }) {
  return (
    <p
      id={`${id}-error`}
      data-testid={`error-${id}`}
      role="alert"
      className="mt-1.5 flex items-start gap-1.5 text-xs font-medium text-rose-600 dark:text-rose-400"
    >
      <AlertCircle aria-hidden="true" className="mt-px h-3.5 w-3.5 shrink-0" />
      <span>{message}</span>
    </p>
  );
}

function Field({
  id,
  label,
  hint,
  error,
  children,
}: {
  id: string;
  label: string;
  hint?: ReactNode;
  error?: string;
  children: ReactNode;
}) {
  return (
    <div>
      <label
        htmlFor={id}
        className="block text-[0.8125rem] font-medium text-neutral-700 dark:text-neutral-300"
      >
        {label}
      </label>
      <div className="relative mt-1.5">{children}</div>
      {error ? (
        <FieldError id={id} message={error} />
      ) : hint ? (
        <div id={`${id}-hint`} className="mt-1.5 text-xs text-neutral-500 dark:text-neutral-400">
          {hint}
        </div>
      ) : null}
    </div>
  );
}

function PasswordChecklist({ rules }: { rules: { label: string; met: boolean }[] }) {
  return (
    <ul className="flex flex-wrap gap-x-4 gap-y-1.5">
      {rules.map((rule) => (
        <li key={rule.label} className="flex items-center gap-1.5">
          <span
            aria-hidden="true"
            className={clsx(
              "flex h-3.5 w-3.5 items-center justify-center rounded-full border transition",
              rule.met
                ? "border-emerald-500 bg-emerald-500 text-white"
                : "border-neutral-300 text-transparent dark:border-neutral-600",
            )}
          >
            <Check className="h-2.5 w-2.5" strokeWidth={3.5} />
          </span>
          <span
            className={clsx(
              rule.met && "font-medium text-emerald-600 dark:text-emerald-400",
            )}
          >
            {rule.label}
          </span>
        </li>
      ))}
    </ul>
  );
}

function SuccessPanel({
  result,
  onStartOver,
}: {
  result: SubmitResult;
  onStartOver: () => void;
}) {
  const rows = [
    { label: "Email", value: result.email },
    { label: "Age", value: result.age },
    { label: "Terms", value: "Accepted" },
  ];

  return (
    <div data-testid="success" className="flex h-full flex-col">
      <span className="flex h-12 w-12 items-center justify-center rounded-2xl bg-emerald-500/10 text-emerald-600 ring-1 ring-emerald-500/25 dark:bg-emerald-400/15 dark:text-emerald-300">
        <Check aria-hidden="true" className="h-6 w-6" strokeWidth={2.5} />
      </span>

      <h1 className="mt-5 text-2xl font-semibold tracking-tight text-neutral-900 dark:text-white">
        {`Welcome, ${result.email}`}
      </h1>
      <p className="mt-2 text-sm leading-relaxed text-neutral-500 dark:text-neutral-400">
        Your account is ready. A verification link is on its way to{" "}
        <span className="font-medium text-neutral-800 dark:text-neutral-200">
          {result.email}
        </span>{" "}
        — open it to finish onboarding.
      </p>

      <dl className="mt-7 divide-y divide-neutral-200 overflow-hidden rounded-2xl border border-neutral-200 bg-neutral-50/70 text-sm dark:divide-neutral-800 dark:border-neutral-800 dark:bg-neutral-950/40">
        {rows.map((row) => (
          <div key={row.label} className="flex items-center justify-between gap-4 px-4 py-3">
            <dt className="text-neutral-500 dark:text-neutral-400">{row.label}</dt>
            <dd className="truncate font-medium text-neutral-900 dark:text-neutral-100">
              {row.value}
            </dd>
          </div>
        ))}
      </dl>

      <div className="mt-7 flex flex-wrap items-center gap-3">
        <button
          type="button"
          onClick={onStartOver}
          className="inline-flex h-10 items-center gap-2 rounded-xl border border-neutral-300 bg-white px-4 text-sm font-medium text-neutral-700 transition hover:bg-neutral-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500/40 dark:border-neutral-700 dark:bg-neutral-900 dark:text-neutral-200 dark:hover:bg-neutral-800"
        >
          Create another account
        </button>
        <a
          href="#dashboard"
          className="inline-flex h-10 items-center gap-2 rounded-xl px-3 text-sm font-medium text-indigo-600 transition hover:bg-indigo-50 dark:text-indigo-400 dark:hover:bg-indigo-500/10"
        >
          Go to dashboard
          <ArrowRight aria-hidden="true" className="h-4 w-4" />
        </a>
      </div>
    </div>
  );
}

/* ------------------------------------------------------------------ */
/*  App                                                               */
/* ------------------------------------------------------------------ */

export default function App() {
  const [result, setResult] = useState<SubmitResult | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [showPassword, setShowPassword] = useState(false);

  const {
    register,
    control,
    handleSubmit,
    trigger,
    getValues,
    reset,
    formState: { errors, isSubmitted },
  } = useForm<FormValues>({
    resolver: zodResolver(formSchema),
    defaultValues: DEFAULT_VALUES,
    mode: "onSubmit",
    reValidateMode: "onChange",
  });

  const passwordValue = useWatch({ control, name: "password" });

  /* Keep the "confirm" error in sync while the password is edited. */
  useEffect(() => {
    if (getValues("confirm")) void trigger("confirm");
  }, [passwordValue, getValues, trigger]);

  async function onSubmit(values: FormValues) {
    setSubmitting(true);
    await sleep(400);
    setSubmitting(false);
    setResult({ email: values.email, age: values.age });
  }

  function startOver() {
    setResult(null);
    setShowPassword(false);
    reset(DEFAULT_VALUES);
  }

  const passwordRules = [
    { label: "At least 8 characters", met: (passwordValue ?? "").length >= 8 },
    { label: "One uppercase letter", met: /[A-Z]/.test(passwordValue ?? "") },
    { label: "One number", met: /\d/.test(passwordValue ?? "") },
  ];

  const errorCount = Object.keys(errors).length;
  const emailError = errors.email?.message;
  const passwordError = errors.password?.message;
  const confirmError = errors.confirm?.message;
  const ageError = errors.age?.message;
  const termsError = errors.terms?.message;

  return (
    <main className="relative min-h-screen bg-neutral-100 dark:bg-neutral-950">
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-x-0 top-0 h-96 bg-[linear-gradient(180deg,rgba(99,102,241,0.16),rgba(99,102,241,0))]"
      />

      <div className="relative mx-auto flex min-h-screen w-full max-w-xl items-center px-4 py-10 sm:px-6 lg:max-w-5xl lg:py-16">
        <div className="w-full">
          <div className="overflow-hidden rounded-3xl border border-neutral-200 bg-white shadow-2xl shadow-neutral-900/5 dark:border-neutral-800 dark:bg-neutral-900">
            <div className="grid lg:grid-cols-[1fr_1.1fr]">
              {/* --------------------------- Brand side --------------------------- */}
              <aside className="relative hidden flex-col justify-between gap-10 overflow-hidden bg-[linear-gradient(150deg,#4338ca_0%,#6d28d9_55%,#9333ea_100%)] p-10 text-white lg:flex">
                <div
                  aria-hidden="true"
                  className="pointer-events-none absolute -right-24 -top-24 h-72 w-72 rounded-full bg-white/10 blur-2xl"
                />
                <div
                  aria-hidden="true"
                  className="pointer-events-none absolute -bottom-32 -left-20 h-72 w-72 rounded-full bg-fuchsia-300/20 blur-3xl"
                />

                <div className="relative">
                  <div className="flex items-center gap-2.5">
                    <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-white/15 ring-1 ring-inset ring-white/25">
                      <Sparkles aria-hidden="true" className="h-4 w-4" />
                    </span>
                    <span className="text-sm font-semibold tracking-tight">Northwind Labs</span>
                  </div>

                  <h2 className="mt-12 text-[1.6rem] font-semibold leading-tight tracking-tight">
                    Everything your team needs to ship.
                  </h2>
                  <p className="mt-3 text-sm leading-relaxed text-white/75">
                    Spin up a workspace in under a minute, invite your team and keep full control of
                    your data.
                  </p>

                  <ul className="mt-8 space-y-3">
                    {PERKS.map((perk) => (
                      <li key={perk} className="flex items-start gap-2.5 text-sm text-white/90">
                        <span className="mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-white/20">
                          <Check aria-hidden="true" className="h-3 w-3" strokeWidth={3} />
                        </span>
                        {perk}
                      </li>
                    ))}
                  </ul>
                </div>

                <figure className="relative rounded-2xl bg-white/10 p-5 ring-1 ring-inset ring-white/20 backdrop-blur">
                  <blockquote className="text-sm leading-relaxed text-white/90">
                    “The fastest onboarding we have had in years — two clicks and the whole team was
                    live.”
                  </blockquote>
                  <figcaption className="mt-3 flex items-center gap-2.5 text-xs text-white/70">
                    <span className="flex h-7 w-7 items-center justify-center rounded-full bg-white/20 text-[0.65rem] font-semibold text-white">
                      MC
                    </span>
                    Maya Chen · Head of Engineering, Lumo
                  </figcaption>
                </figure>
              </aside>

              {/* --------------------------- Form side ---------------------------- */}
              <section className="p-6 sm:p-10">
                {result ? (
                  <SuccessPanel result={result} onStartOver={startOver} />
                ) : (
                  <>
                    <header>
                      <p className="text-[0.7rem] font-semibold uppercase tracking-[0.18em] text-indigo-600 dark:text-indigo-400">
                        Get started
                      </p>
                      <h1 className="mt-2 text-2xl font-semibold tracking-tight text-neutral-900 dark:text-white">
                        Create your account
                      </h1>
                      <p className="mt-2 text-sm text-neutral-500 dark:text-neutral-400">
                        Five quick fields and you are in.
                      </p>
                    </header>

                    <form noValidate onSubmit={handleSubmit(onSubmit)} className="mt-8 space-y-5">
                      {/* Email */}
                      <Field
                        id="email"
                        label="Work email"
                        error={emailError}
                        hint="We will send a confirmation link to this address."
                      >
                        <Mail aria-hidden="true" className={fieldIconClass(!!emailError)} />
                        <input
                          id="email"
                          data-testid="email"
                          type="email"
                          autoComplete="email"
                          spellCheck={false}
                          placeholder="you@company.com"
                          aria-invalid={emailError ? true : undefined}
                          aria-describedby={emailError ? "email-error" : "email-hint"}
                          className={controlClass(!!emailError, "pr-3")}
                          {...register("email")}
                        />
                      </Field>

                      {/* Password */}
                      <Field
                        id="password"
                        label="Password"
                        error={passwordError}
                        hint={<PasswordChecklist rules={passwordRules} />}
                      >
                        <Lock aria-hidden="true" className={fieldIconClass(!!passwordError)} />
                        <input
                          id="password"
                          data-testid="password"
                          type={showPassword ? "text" : "password"}
                          autoComplete="new-password"
                          placeholder="••••••••"
                          aria-invalid={passwordError ? true : undefined}
                          aria-describedby={passwordError ? "password-error" : "password-hint"}
                          className={controlClass(!!passwordError, "pr-11")}
                          {...register("password")}
                        />
                        <button
                          type="button"
                          onClick={() => setShowPassword((visible) => !visible)}
                          aria-label={showPassword ? "Hide password" : "Show password"}
                          aria-pressed={showPassword}
                          aria-controls="password"
                          className="absolute right-1.5 top-1/2 flex h-8 w-8 -translate-y-1/2 items-center justify-center rounded-lg text-neutral-400 transition hover:bg-neutral-100 hover:text-neutral-600 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500/40 dark:text-neutral-500 dark:hover:bg-neutral-800 dark:hover:text-neutral-200"
                        >
                          {showPassword ? (
                            <EyeOff aria-hidden="true" className="h-4 w-4" />
                          ) : (
                            <Eye aria-hidden="true" className="h-4 w-4" />
                          )}
                        </button>
                      </Field>

                      {/* Confirm password */}
                      <Field
                        id="confirm"
                        label="Confirm password"
                        error={confirmError}
                        hint="Must match the password above."
                      >
                        <Lock aria-hidden="true" className={fieldIconClass(!!confirmError)} />
                        <input
                          id="confirm"
                          data-testid="confirm"
                          type={showPassword ? "text" : "password"}
                          autoComplete="new-password"
                          placeholder="Repeat your password"
                          aria-invalid={confirmError ? true : undefined}
                          aria-describedby={confirmError ? "confirm-error" : "confirm-hint"}
                          className={controlClass(!!confirmError, "pr-3")}
                          {...register("confirm")}
                        />
                      </Field>

                      {/* Age */}
                      <Field
                        id="age"
                        label="Age"
                        error={ageError}
                        hint="Whole number between 18 and 120."
                      >
                        <Hash aria-hidden="true" className={fieldIconClass(!!ageError)} />
                        <input
                          id="age"
                          data-testid="age"
                          type="number"
                          inputMode="numeric"
                          min={18}
                          max={120}
                          step={1}
                          placeholder="18"
                          aria-invalid={ageError ? true : undefined}
                          aria-describedby={ageError ? "age-error" : "age-hint"}
                          className={controlClass(!!ageError, "pr-3")}
                          {...register("age")}
                        />
                      </Field>

                      {/* Terms */}
                      <div>
                        <div
                          className={clsx(
                            "flex items-start gap-3 rounded-xl border p-3.5 transition",
                            termsError
                              ? "border-rose-400 bg-rose-50/60 dark:border-rose-500/60 dark:bg-rose-500/5"
                              : "border-neutral-300 bg-neutral-50/60 dark:border-neutral-700 dark:bg-neutral-950/30",
                          )}
                        >
                          <input
                            id="terms"
                            data-testid="terms"
                            type="checkbox"
                            className="mt-0.5 h-4 w-4 shrink-0 cursor-pointer rounded accent-indigo-600"
                            aria-invalid={termsError ? true : undefined}
                            aria-describedby={termsError ? "terms-error" : undefined}
                            {...register("terms")}
                          />
                          <label
                            htmlFor="terms"
                            className="text-sm leading-snug text-neutral-600 dark:text-neutral-300"
                          >
                            I agree to the{" "}
                            <a
                              href="#terms"
                              className="font-medium text-indigo-600 underline-offset-2 hover:underline dark:text-indigo-400"
                            >
                              Terms of Service
                            </a>{" "}
                            and{" "}
                            <a
                              href="#privacy"
                              className="font-medium text-indigo-600 underline-offset-2 hover:underline dark:text-indigo-400"
                            >
                              Privacy Policy
                            </a>
                            .
                          </label>
                        </div>
                        {termsError ? <FieldError id="terms" message={termsError} /> : null}
                      </div>

                      {/* Summary + submit */}
                      <div className="space-y-4 pt-1">
                        {isSubmitted && errorCount > 0 ? (
                          <p
                            role="status"
                            className="flex items-start gap-2 rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs font-medium text-rose-700 dark:border-rose-500/30 dark:bg-rose-500/10 dark:text-rose-300"
                          >
                            <AlertCircle aria-hidden="true" className="mt-px h-3.5 w-3.5 shrink-0" />
                            <span>
                              {errorCount} {errorCount === 1 ? "field needs" : "fields need"} your
                              attention.
                            </span>
                          </p>
                        ) : null}

                        <button
                          type="submit"
                          data-testid="submit"
                          disabled={submitting}
                          aria-busy={submitting || undefined}
                          className="group inline-flex h-11 w-full items-center justify-center gap-2 rounded-xl bg-indigo-600 px-4 text-sm font-semibold text-white shadow-sm transition hover:bg-indigo-500 focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-indigo-500/35 disabled:cursor-not-allowed disabled:opacity-70 dark:focus-visible:ring-indigo-400/35"
                        >
                          {submitting ? (
                            <>
                              <Loader2
                                data-testid="spinner"
                                aria-hidden="true"
                                className="h-4 w-4 animate-spin"
                              />
                              <span>Creating account…</span>
                            </>
                          ) : (
                            <>
                              <span>Create account</span>
                              <ArrowRight
                                aria-hidden="true"
                                className="h-4 w-4 transition group-hover:translate-x-0.5"
                              />
                            </>
                          )}
                        </button>

                        <p className="text-center text-xs text-neutral-500 dark:text-neutral-400">
                          Already have an account?{" "}
                          <a
                            href="#signin"
                            className="font-medium text-indigo-600 underline-offset-4 hover:underline dark:text-indigo-400"
                          >
                            Sign in
                          </a>
                        </p>
                      </div>
                    </form>
                  </>
                )}
              </section>
            </div>
          </div>

          <p className="mx-auto mt-6 max-w-md text-center text-xs text-neutral-400 dark:text-neutral-500">
            Demo screen — everything is validated in the browser, nothing is sent anywhere.
          </p>
        </div>
      </div>
    </main>
  );
}
