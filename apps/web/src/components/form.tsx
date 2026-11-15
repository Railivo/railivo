'use client';

import type { ChangeEvent, ReactNode } from 'react';
import { useFormStatus } from 'react-dom';
import type { FormState } from '@/lib/forms';
import { WithHint } from './hint';
import { buttonClass } from './ui';

const inputClass =
  'mt-1 block w-full rounded-xl border bg-white px-3 py-2 text-sm text-ink shadow-soft focus:outline-none focus:ring-2';

function fieldClass(error?: string) {
  return `${inputClass} ${
    error
      ? 'border-red-400 focus:border-red-500 focus:ring-red-100'
      : 'border-slate-200 focus:border-ink focus:ring-black/5'
  }`;
}

interface FieldProps {
  label: string;
  name: string;
  state?: FormState;
  /** Error key when it differs from `name` (e.g. "cityName"). */
  errorKey?: string;
  hint?: ReactNode;
  required?: boolean;
  className?: string;
}

function FieldShell({
  label,
  name,
  hint,
  error,
  required,
  className = '',
  children,
}: Omit<FieldProps, 'state' | 'errorKey'> & { error?: string; children: ReactNode }) {
  return (
    <div className={className}>
      <label htmlFor={name} className="block text-sm font-medium text-slate-700">
        {label}
        {required ? <span className="text-red-600"> *</span> : null}
      </label>
      {children}
      {error ? (
        <p id={`${name}-error`} className="mt-1 text-sm text-red-600">
          {error}
        </p>
      ) : hint ? (
        <p className="mt-1 text-xs text-slate-500">{hint}</p>
      ) : null}
    </div>
  );
}

export function TextField({
  state,
  errorKey,
  defaultValue,
  type = 'text',
  placeholder,
  inputMode,
  list,
  autoComplete,
  value,
  onChange,
  ...props
}: FieldProps & {
  defaultValue?: string | number | null;
  type?: string;
  placeholder?: string;
  inputMode?: 'decimal' | 'numeric' | 'tel' | 'email' | 'text';
  list?: string;
  /** Lets the browser fill it in, e.g. "tel" or "postal-code". */
  autoComplete?: string;
  /** Set both to control the field from the form's state instead of defaultValue. */
  value?: string;
  onChange?: (e: ChangeEvent<HTMLInputElement>) => void;
}) {
  const error = state?.fieldErrors?.[errorKey ?? props.name];
  return (
    <FieldShell {...props} error={error}>
      <input
        id={props.name}
        name={props.name}
        type={type}
        {...(value !== undefined
          ? { value, onChange }
          : { defaultValue: defaultValue ?? undefined })}
        placeholder={placeholder}
        inputMode={inputMode}
        list={list}
        autoComplete={autoComplete}
        required={props.required}
        aria-invalid={error ? true : undefined}
        aria-describedby={error ? `${props.name}-error` : undefined}
        className={fieldClass(error)}
      />
    </FieldShell>
  );
}

export function TextAreaField({
  state,
  errorKey,
  defaultValue,
  rows = 3,
  placeholder,
  value,
  onChange,
  ...props
}: FieldProps & {
  defaultValue?: string | null;
  rows?: number;
  placeholder?: string;
  value?: string;
  onChange?: (e: ChangeEvent<HTMLTextAreaElement>) => void;
}) {
  const error = state?.fieldErrors?.[errorKey ?? props.name];
  return (
    <FieldShell {...props} error={error}>
      <textarea
        id={props.name}
        name={props.name}
        rows={rows}
        {...(value !== undefined
          ? { value, onChange }
          : { defaultValue: defaultValue ?? undefined })}
        placeholder={placeholder}
        required={props.required}
        aria-invalid={error ? true : undefined}
        className={fieldClass(error)}
      />
    </FieldShell>
  );
}

export function SelectField({
  state,
  errorKey,
  defaultValue,
  options,
  emptyLabel,
  ...props
}: FieldProps & {
  defaultValue?: string | null;
  options: { value: string; label: string }[];
  /** Adds a first option with an empty value, e.g. "None". */
  emptyLabel?: string;
}) {
  const error = state?.fieldErrors?.[errorKey ?? props.name];
  return (
    <FieldShell {...props} error={error}>
      <select
        id={props.name}
        name={props.name}
        defaultValue={defaultValue ?? ''}
        required={props.required}
        aria-invalid={error ? true : undefined}
        className={fieldClass(error)}
      >
        {emptyLabel !== undefined ? <option value="">{emptyLabel}</option> : null}
        {options.map((option) => (
          <option key={option.value} value={option.value}>
            {option.label}
          </option>
        ))}
      </select>
    </FieldShell>
  );
}

export function CheckboxField({
  label,
  name,
  defaultChecked,
  hint,
}: {
  label: string;
  name: string;
  defaultChecked?: boolean;
  hint?: string;
}) {
  return (
    <label className="flex items-start gap-2 text-sm text-slate-700">
      <input
        type="checkbox"
        name={name}
        defaultChecked={defaultChecked}
        className="mt-0.5 h-4 w-4 rounded border-slate-300 text-brand-600"
      />
      <span>
        {label}
        {hint ? <span className="block text-xs text-slate-500">{hint}</span> : null}
      </span>
    </label>
  );
}

export function SubmitButton({
  children,
  pendingText = 'Saving…',
  variant = 'primary',
  name,
  value,
  hint,
}: {
  children: ReactNode;
  pendingText?: string;
  variant?: 'primary' | 'secondary' | 'danger';
  name?: string;
  value?: string;
  /** Explains what the button does, shown by a ⓘ next to it. */
  hint?: ReactNode;
}) {
  const { pending } = useFormStatus();
  return (
    <WithHint hint={hint}>
      <button
        type="submit"
        disabled={pending}
        name={name}
        value={value}
        className={buttonClass(variant)}
      >
        {pending ? pendingText : children}
      </button>
    </WithHint>
  );
}

export function FormAlert({ state }: { state: FormState }) {
  if (state.error) {
    return (
      <p role="alert" className="rounded-xl bg-red-50 px-3 py-2 text-sm text-red-700">
        {state.error}
      </p>
    );
  }
  if (state.success) {
    return (
      <p role="status" className="rounded-xl bg-green-50 px-3 py-2 text-sm text-green-800">
        {state.success}
      </p>
    );
  }
  return null;
}
