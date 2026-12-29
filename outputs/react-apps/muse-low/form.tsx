import { useState } from "react";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import {
  Loader2,
  Eye,
  EyeOff,
  Mail,
  Lock,
  User,
  CheckCircle2,
  ShieldCheck,
  Sparkles,
} from "lucide-react";
import { clsx } from "clsx";

const schema = z
  .object({
    email: z
      .string({ error: "Email is required." })
      .min(1, "Email is required.")
      .email("Please enter a valid email address."),
    password: z
      .string({ error: "Password is required." })
      .min(1, "Password is required.")
      .min(8, "Password must be at least 8 characters long.")
      .regex(/[A-Z]/, "Password must contain at least one uppercase letter.")
      .regex(/[0-9]/, "Password must contain at least one digit."),
    confirm: z.string({ error: "Please confirm your password." }).min(1, "Please confirm your password."),
    age: z
      .number({ error: "Age is required and must be a whole number." })
      .int("Age must be a whole number.")
      .min(18, "You must be at least 18 years old.")
      .max(120, "Age must be 120 or younger."),
    terms: z.boolean().refine((v) => v === true, {
      message: "You must accept the terms and conditions.",
    }),
  })
  .refine((data) => data.password === data.confirm, {
    message: "Passwords do not match.",
    path: ["confirm"],
  });

type FormValues = z.infer<typeof schema>;

const inputBase =
  "w-full rounded-xl border bg-white px-3.5 py-2.5 pr-11 text-sm text-slate-900 placeholder:text-slate-400 shadow-sm outline-none transition focus:ring-4 disabled:cursor-not-allowed disabled:opacity-60";

function fieldClass(hasError: boolean) {
  return clsx(
    inputBase,
    hasError
      ? "border-red-300 focus:border-red-500 focus:ring-red-100"
      : "border-slate-200 hover:border-slate-300 focus:border-indigo-500 focus:ring-indigo-100"
  );
}

export default function App() {
  const [showPassword, setShowPassword] = useState(false);
  const [submittedEmail, setSubmittedEmail] = useState<string | null>(null);

  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm<FormValues>({
    resolver: zodResolver(schema),
    mode: "onSubmit",
    reValidateMode: "onChange",
    defaultValues: {
      email: "",
      password: "",
      confirm: "",
      age: undefined as unknown as number,
      terms: false,
    },
  });

  const onSubmit = async (data: FormValues) => {
    await new Promise((resolve) => setTimeout(resolve, 400));
    setSubmittedEmail(data.email);
  };

  if (submittedEmail) {
    return (
      <div className="min-h-screen bg-slate-50 px-4 py-10 text-slate-900 sm:px-6 lg:px-8">
        <main className="mx-auto flex min-h-[calc(100vh-5rem)] w-full max-w-md items-center justify-center">
          <section
            data-testid="success"
            aria-live="polite"
            className="w-full rounded-3xl border border-emerald-100 bg-white p-8 text-center shadow-xl shadow-slate-200/60"
          >
            <div className="mx-auto flex h-16 w-16 items-center justify-center rounded-full bg-emerald-50 text-emerald-600 ring-8 ring-emerald-50/50">
              <CheckCircle2 className="h-9 w-9" aria-hidden="true" />
            </div>
            <p className="mt-5 text-xs font-bold uppercase tracking-[0.18em] text-emerald-600">
              Account created
            </p>
            <h1 className="mt-2 text-3xl font-bold tracking-tight text-slate-900">
              Welcome, {submittedEmail}
            </h1>
            <p className="mx-auto mt-3 max-w-sm text-sm leading-6 text-slate-500">
              Your account is ready. We&apos;ve sent a confirmation to{" "}
              <span className="font-medium text-slate-700">{submittedEmail}</span>.
              You can now sign in and start using your workspace.
            </p>
            <div className="mt-7 grid gap-3 rounded-2xl bg-slate-50 p-4 text-left text-sm text-slate-600 sm:grid-cols-2">
              <p className="flex items-center gap-2">
                <ShieldCheck className="h-4 w-4 shrink-0 text-emerald-600" aria-hidden="true" />
                Secure account created
              </p>
              <p className="flex items-center gap-2">
                <Sparkles className="h-4 w-4 shrink-0 text-indigo-600" aria-hidden="true" />
                Verification email sent
              </p>
            </div>
            <button
              type="button"
              onClick={() => setSubmittedEmail(null)}
              className="mt-7 w-full rounded-xl bg-slate-900 px-4 py-2.5 text-sm font-semibold text-white shadow-sm transition hover:bg-slate-800 focus:outline-none focus-visible:ring-4 focus-visible:ring-slate-300"
            >
              Create another account
            </button>
          </section>
        </main>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-[radial-gradient(ellipse_at_top,rgba(99,102,241,0.14),transparent_55%),linear-gradient(180deg,#f8fafc,#eef2ff)] px-4 py-10 text-slate-900 sm:px-6 lg:px-8">
      <main className="mx-auto flex w-full max-w-5xl items-start justify-center gap-10 lg:items-center">
        {/* Left marketing copy */}
        <div className="hidden max-w-md pt-8 lg:block">
          <div className="inline-flex items-center gap-2 rounded-full border border-indigo-100 bg-white px-3 py-1 text-xs font-semibold text-indigo-700 shadow-sm">
            <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
            Join 12,000+ teams
          </div>
          <h1 className="mt-5 text-4xl font-bold leading-tight tracking-tight text-slate-900 xl:text-5xl">
            Create your account in minutes.
          </h1>
          <p className="mt-4 text-base leading-7 text-slate-600">
            Get secure access, personalised onboarding, and a workspace that
            scales with you — no credit card required.
          </p>
          <ul className="mt-6 space-y-3 text-sm text-slate-700">
            {[
              "End-to-end encrypted sign-in",
              "Free plan with unlimited viewers",
              "Cancel or upgrade anytime",
            ].map((item) => (
              <li key={item} className="flex items-center gap-2.5">
                <span className="flex h-5 w-5 items-center justify-center rounded-full bg-emerald-100 text-emerald-700">
                  <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                </span>
                {item}
              </li>
            ))}
          </ul>
        </div>

        {/* Form card */}
        <section className="w-full max-w-md rounded-3xl border border-slate-200/80 bg-white p-6 shadow-xl shadow-slate-300/30 sm:p-8">
          <div className="mb-7">
            <div className="flex items-center gap-2.5">
              <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-indigo-600 text-white shadow-sm">
                <ShieldCheck className="h-5 w-5" aria-hidden="true" />
              </span>
              <span className="text-sm font-bold tracking-tight">Acme</span>
            </div>
            <h2 className="mt-6 text-2xl font-bold tracking-tight text-slate-900">
              Sign up
            </h2>
            <p className="mt-1 text-sm text-slate-500">
              Create an account to get started. It takes less than a minute.
            </p>
          </div>

          <form onSubmit={handleSubmit(onSubmit)} noValidate className="space-y-5">
            {/* Email */}
            <div>
              <label htmlFor="email" className="mb-1.5 block text-sm font-semibold text-slate-800">
                Email address
              </label>
              <div className="relative">
                <input
                  id="email"
                  type="email"
                  autoComplete="email"
                  placeholder="you@example.com"
                  data-testid="email"
                  aria-invalid={!!errors.email || undefined}
                  aria-describedby={errors.email ? "error-email" : undefined}
                  className={fieldClass(!!errors.email)}
                  {...register("email")}
                />
                <Mail className="pointer-events-none absolute right-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" aria-hidden="true" />
              </div>
              {errors.email && (
                <p id="error-email" data-testid="error-email" role="alert" className="mt-1.5 text-sm font-medium text-red-600">
                  {errors.email.message}
                </p>
              )}
            </div>

            {/* Password */}
            <div>
              <label htmlFor="password" className="mb-1.5 block text-sm font-semibold text-slate-800">
                Password
              </label>
              <div className="relative">
                <input
                  id="password"
                  type={showPassword ? "text" : "password"}
                  autoComplete="new-password"
                  placeholder="At least 8 characters"
                  data-testid="password"
                  aria-invalid={!!errors.password || undefined}
                  aria-describedby={errors.password ? "error-password" : undefined}
                  className={fieldClass(!!errors.password)}
                  {...register("password")}
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((v) => !v)}
                  aria-label={showPassword ? "Hide password" : "Show password"}
                  aria-pressed={showPassword}
                  className="absolute right-2.5 top-1/2 flex h-7 w-7 -translate-y-1/2 items-center justify-center rounded-lg text-slate-500 transition hover:bg-slate-100 hover:text-slate-800 focus:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500"
                >
                  {showPassword ? (
                    <EyeOff className="h-4 w-4" aria-hidden="true" />
                  ) : (
                    <Eye className="h-4 w-4" aria-hidden="true" />
                  )}
                </button>
              </div>
              <p className="mt-1.5 text-xs leading-5 text-slate-500">
                Use at least 8 characters, one uppercase letter, and one digit.
              </p>
              {errors.password && (
                <p id="error-password" data-testid="error-password" role="alert" className="mt-1.5 text-sm font-medium text-red-600">
                  {errors.password.message}
                </p>
              )}
            </div>

            {/* Confirm */}
            <div>
              <label htmlFor="confirm" className="mb-1.5 block text-sm font-semibold text-slate-800">
                Confirm password
              </label>
              <div className="relative">
                <input
                  id="confirm"
                  type={showPassword ? "text" : "password"}
                  autoComplete="new-password"
                  placeholder="Repeat your password"
                  data-testid="confirm"
                  aria-invalid={!!errors.confirm || undefined}
                  aria-describedby={errors.confirm ? "error-confirm" : undefined}
                  className={fieldClass(!!errors.confirm)}
                  {...register("confirm")}
                />
                <Lock className="pointer-events-none absolute right-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" aria-hidden="true" />
              </div>
              {errors.confirm && (
                <p id="error-confirm" data-testid="error-confirm" role="alert" className="mt-1.5 text-sm font-medium text-red-600">
                  {errors.confirm.message}
                </p>
              )}
            </div>

            {/* Age */}
            <div>
              <label htmlFor="age" className="mb-1.5 block text-sm font-semibold text-slate-800">
                Age
              </label>
              <div className="relative">
                <input
                  id="age"
                  type="number"
                  inputMode="numeric"
                  min={18}
                  max={120}
                  step={1}
                  placeholder="e.g. 28"
                  data-testid="age"
                  aria-invalid={!!errors.age || undefined}
                  aria-describedby={errors.age ? "error-age" : undefined}
                  className={fieldClass(!!errors.age)}
                  {...register("age", { valueAsNumber: true })}
                />
                <User className="pointer-events-none absolute right-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" aria-hidden="true" />
              </div>
              {errors.age && (
                <p id="error-age" data-testid="error-age" role="alert" className="mt-1.5 text-sm font-medium text-red-600">
                  {errors.age.message}
                </p>
              )}
            </div>

            {/* Terms */}
            <div>
              <div className="flex items-start gap-3">
                <input
                  id="terms"
                  type="checkbox"
                  data-testid="terms"
                  aria-invalid={!!errors.terms || undefined}
                  aria-describedby={errors.terms ? "error-terms" : undefined}
                  className={clsx(
                    "mt-0.5 h-4 w-4 shrink-0 rounded border-slate-300 accent-indigo-600 outline-none focus:ring-2 focus:ring-indigo-500 focus:ring-offset-2",
                    errors.terms && "border-red-400"
                  )}
                  {...register("terms")}
                />
                <label htmlFor="terms" className="cursor-pointer text-sm leading-6 text-slate-600">
                  I accept the{" "}
                  <span className="font-medium text-indigo-700 underline decoration-indigo-200 underline-offset-2">terms and conditions</span>{" "}
                  and privacy policy.
                </label>
              </div>
              {errors.terms && (
                <p id="error-terms" data-testid="error-terms" role="alert" className="mt-1.5 pl-7 text-sm font-medium text-red-600">
                  {errors.terms.message}
                </p>
              )}
            </div>

            <button
              type="submit"
              data-testid="submit"
              disabled={isSubmitting}
              className="flex w-full items-center justify-center gap-2 rounded-xl bg-indigo-600 px-4 py-3 text-sm font-semibold text-white shadow-sm transition hover:bg-indigo-500 focus:outline-none focus-visible:ring-4 focus-visible:ring-indigo-200 disabled:cursor-not-allowed disabled:bg-indigo-400"
            >
              {isSubmitting && <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />}
              {isSubmitting ? "Creating account…" : "Create account"}
            </button>

            <p className="text-center text-sm text-slate-500">
              Already have an account?{" "}
              <span className="font-semibold text-indigo-700">Sign in</span>
            </p>
          </form>
        </section>
      </main>
    </div>
  );
}
