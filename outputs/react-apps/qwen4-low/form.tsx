import { useState } from "react";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import { Eye, EyeOff, Loader2, Mail, Lock, User, CheckCircle2 } from "lucide-react";
import clsx from "clsx";

const schema = z
  .object({
    email: z
      .string()
      .min(1, "Email is required")
      .email("Enter a valid email address"),
    password: z
      .string()
      .min(8, "Password must be at least 8 characters")
      .regex(/[A-Z]/, "Password must include an uppercase letter")
      .regex(/[0-9]/, "Password must include a digit"),
    confirm: z.string(),
    age: z.string().superRefine((value, ctx) => {
      if (!/^\d+$/.test(value)) {
        ctx.addIssue({ code: "custom", message: "Age must be a whole number" });
        return;
      }
      const n = Number(value);
      if (n < 18) {
        ctx.addIssue({ code: "custom", message: "Age must be at least 18" });
      } else if (n > 120) {
        ctx.addIssue({ code: "custom", message: "Age must be 120 or less" });
      }
    }),
    terms: z.boolean().refine((v) => v === true, {
      message: "You must accept the terms",
    }),
  })
  .superRefine((data, ctx) => {
    if (data.confirm.length === 0) {
      ctx.addIssue({ code: "custom", path: ["confirm"], message: "Confirm your password" });
    } else if (data.confirm !== data.password) {
      ctx.addIssue({
        code: "custom",
        path: ["confirm"],
        message: "Passwords do not match",
      });
    }
  });

type FormValues = z.input<typeof schema>;

type FieldName = keyof FormValues;

const inputBase =
  "w-full rounded-lg border bg-white px-3 py-2.5 pl-10 text-sm text-gray-900 shadow-sm outline-none transition placeholder:text-gray-400 focus:ring-2 focus:ring-indigo-500/40 dark:bg-gray-900 dark:text-gray-100 dark:placeholder:text-gray-500";

export default function App() {
  const [showPassword, setShowPassword] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [email, setEmail] = useState<string | null>(null);

  const {
    register,
    handleSubmit,
    formState: { errors },
  } = useForm<FormValues>({
    resolver: zodResolver(schema),
    mode: "onTouched",
    reValidateMode: "onChange",
    defaultValues: {
      email: "",
      password: "",
      confirm: "",
      age: "",
      terms: false,
    },
  });

  const onSubmit = handleSubmit(async (values) => {
    setSubmitting(true);
    await new Promise((resolve) => setTimeout(resolve, 400));
    setEmail(values.email);
    setSubmitting(false);
  });

  const describedBy = (name: FieldName) => (errors[name] ? `error-${name}` : undefined);
  const invalid = (name: FieldName) => (errors[name] ? true : undefined);

  const errorText = (name: FieldName) =>
    errors[name]?.message ? String(errors[name].message) : "";

  return (
    <div className="min-h-screen bg-gray-50 px-4 py-10 dark:bg-gray-950 sm:py-16">
      <main className="mx-auto w-full max-w-md">
        <div className="overflow-hidden rounded-2xl border border-gray-200 bg-white shadow-xl shadow-gray-200/50 dark:border-gray-800 dark:bg-gray-900 dark:shadow-black/30">
          <header className="border-b border-gray-100 bg-gradient-to-br from-indigo-600 to-violet-600 px-6 py-7 dark:border-gray-800">
            <h1 className="text-xl font-semibold tracking-tight text-white">
              Create your account
            </h1>
            <p className="mt-1 text-sm text-indigo-100">
              It takes less than a minute.
            </p>
          </header>

          {email === null ? (
            <form
              noValidate
              onSubmit={onSubmit}
              className="space-y-5 px-6 py-6"
            >
              {/* Email */}
              <div>
                <label
                  htmlFor="email"
                  className="mb-1.5 block text-sm font-medium text-gray-800 dark:text-gray-200"
                >
                  Email
                </label>
                <div className="relative">
                  <Mail
                    className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-gray-400"
                    aria-hidden="true"
                  />
                  <input
                    id="email"
                    data-testid="email"
                    type="email"
                    autoComplete="email"
                    placeholder="you@example.com"
                    aria-invalid={invalid("email")}
                    aria-describedby={describedBy("email")}
                    className={clsx(
                      inputBase,
                      errors.email
                        ? "border-red-400 focus:ring-red-400/40"
                        : "border-gray-300 dark:border-gray-700",
                    )}
                    {...register("email")}
                  />
                </div>
                {errors.email && (
                  <p
                    data-testid="error-email"
                    className="mt-1.5 text-sm text-red-600 dark:text-red-400"
                  >
                    {errorText("email")}
                  </p>
                )}
              </div>

              {/* Password */}
              <div>
                <label
                  htmlFor="password"
                  className="mb-1.5 block text-sm font-medium text-gray-800 dark:text-gray-200"
                >
                  Password
                </label>
                <div className="relative">
                  <Lock
                    className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-gray-400"
                    aria-hidden="true"
                  />
                  <input
                    id="password"
                    data-testid="password"
                    type={showPassword ? "text" : "password"}
                    autoComplete="new-password"
                    placeholder="8+ chars, 1 uppercase, 1 digit"
                    aria-invalid={invalid("password")}
                    aria-describedby={describedBy("password")}
                    className={clsx(
                      inputBase,
                      "pr-11",
                      errors.password
                        ? "border-red-400 focus:ring-red-400/40"
                        : "border-gray-300 dark:border-gray-700",
                    )}
                    {...register("password")}
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword((v) => !v)}
                    aria-label={showPassword ? "Hide password" : "Show password"}
                    aria-pressed={showPassword}
                    className="absolute right-2 top-1/2 -translate-y-1/2 rounded-md p-1.5 text-gray-500 transition hover:bg-gray-100 hover:text-gray-700 focus:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500/50 dark:hover:bg-gray-800 dark:hover:text-gray-200"
                  >
                    {showPassword ? (
                      <EyeOff className="h-4 w-4" aria-hidden="true" />
                    ) : (
                      <Eye className="h-4 w-4" aria-hidden="true" />
                    )}
                  </button>
                </div>
                {errors.password && (
                  <p
                    data-testid="error-password"
                    className="mt-1.5 text-sm text-red-600 dark:text-red-400"
                  >
                    {errorText("password")}
                  </p>
                )}
              </div>

              {/* Confirm */}
              <div>
                <label
                  htmlFor="confirm"
                  className="mb-1.5 block text-sm font-medium text-gray-800 dark:text-gray-200"
                >
                  Confirm password
                </label>
                <div className="relative">
                  <Lock
                    className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-gray-400"
                    aria-hidden="true"
                  />
                  <input
                    id="confirm"
                    data-testid="confirm"
                    type={showPassword ? "text" : "password"}
                    autoComplete="new-password"
                    placeholder="Repeat your password"
                    aria-invalid={invalid("confirm")}
                    aria-describedby={describedBy("confirm")}
                    className={clsx(
                      inputBase,
                      errors.confirm
                        ? "border-red-400 focus:ring-red-400/40"
                        : "border-gray-300 dark:border-gray-700",
                    )}
                    {...register("confirm")}
                  />
                </div>
                {errors.confirm && (
                  <p
                    data-testid="error-confirm"
                    className="mt-1.5 text-sm text-red-600 dark:text-red-400"
                  >
                    {errorText("confirm")}
                  </p>
                )}
              </div>

              {/* Age */}
              <div>
                <label
                  htmlFor="age"
                  className="mb-1.5 block text-sm font-medium text-gray-800 dark:text-gray-200"
                >
                  Age
                </label>
                <div className="relative">
                  <User
                    className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-gray-400"
                    aria-hidden="true"
                  />
                  <input
                    id="age"
                    data-testid="age"
                    type="text"
                    inputMode="numeric"
                    placeholder="18–120"
                    aria-invalid={invalid("age")}
                    aria-describedby={describedBy("age")}
                    className={clsx(
                      inputBase,
                      errors.age
                        ? "border-red-400 focus:ring-red-400/40"
                        : "border-gray-300 dark:border-gray-700",
                    )}
                    {...register("age")}
                  />
                </div>
                {errors.age && (
                  <p
                    data-testid="error-age"
                    className="mt-1.5 text-sm text-red-600 dark:text-red-400"
                  >
                    {errorText("age")}
                  </p>
                )}
              </div>

              {/* Terms */}
              <div>
                <label
                  htmlFor="terms"
                  className="flex cursor-pointer items-start gap-3 text-sm text-gray-700 dark:text-gray-300"
                >
                  <input
                    id="terms"
                    data-testid="terms"
                    type="checkbox"
                    aria-invalid={invalid("terms")}
                    aria-describedby={describedBy("terms")}
                    className={clsx(
                      "mt-0.5 h-4 w-4 shrink-0 rounded border-gray-300 text-indigo-600 focus:ring-2 focus:ring-indigo-500/40 dark:border-gray-600 dark:bg-gray-800",
                      errors.terms && "outline outline-2 outline-red-400",
                    )}
                    {...register("terms")}
                  />
                  <span>
                    I accept the{" "}
                    <span className="font-medium text-indigo-600 underline dark:text-indigo-400">
                      terms and conditions
                    </span>
                    .
                  </span>
                </label>
                {errors.terms && (
                  <p
                    data-testid="error-terms"
                    className="mt-1.5 text-sm text-red-600 dark:text-red-400"
                  >
                    {errorText("terms")}
                  </p>
                )}
              </div>

              <button
                type="submit"
                data-testid="submit"
                disabled={submitting}
                className="inline-flex w-full items-center justify-center gap-2 rounded-lg bg-indigo-600 px-4 py-2.5 text-sm font-semibold text-white shadow-sm transition hover:bg-indigo-700 focus:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500 focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-60 dark:focus-visible:ring-offset-gray-900"
              >
                {submitting && (
                  <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                )}
                {submitting ? "Creating account…" : "Create account"}
              </button>
            </form>
          ) : (
            <div data-testid="success" className="px-6 py-10 text-center">
              <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-full bg-emerald-100 dark:bg-emerald-500/15">
                <CheckCircle2
                  className="h-7 w-7 text-emerald-600 dark:text-emerald-400"
                  aria-hidden="true"
                />
              </div>
              <h2 className="mt-4 text-lg font-semibold text-gray-900 dark:text-gray-100">
                Welcome, {email}
              </h2>
              <p className="mt-1 text-sm text-gray-500 dark:text-gray-400">
                Your account is ready. Check your inbox to verify your email.
              </p>
            </div>
          )}
        </div>
        <p className="mt-4 text-center text-xs text-gray-400 dark:text-gray-500">
          Already have an account?{" "}
          <span className="font-medium text-indigo-600 dark:text-indigo-400">
            Sign in
          </span>
        </p>
      </main>
    </div>
  );
}
