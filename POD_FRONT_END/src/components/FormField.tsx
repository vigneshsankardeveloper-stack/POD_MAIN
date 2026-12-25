import type { ReactNode } from "react";
import Icon from "@/components/Icon";

interface FormFieldProps {
  id: string;
  label: ReactNode;
  required?: boolean;
  icon?: string;
  hint?: ReactNode;
  error?: string | null;
  children: ReactNode;
  className?: string;
}

// Label above (a red * marks required fields), optional leading icon, then the hint or the error underneath.
// The control inside should use id={id} and aria-describedby={describedBy(id, error, hint)}.
export default function FormField({ id, label, required = false, icon, hint, error, children, className = "" }: FormFieldProps) {
  return (
    <div className={`form-field${error ? " has-error" : ""} ${className}`.trim()}>
      <label htmlFor={id}>
        {label}
        {required && <span className="required-mark" aria-hidden="true">*</span>}
      </label>
      <div className={`input-wrap${icon ? " has-icon" : ""}`}>
        {icon && (
          <span className="input-icon">
            <Icon name={icon} size={16} strokeWidth={1.6} />
          </span>
        )}
        {children}
      </div>
      {error ? (
        <small id={`${id}-error`} className="error-text" role="alert">{error}</small>
      ) : hint ? (
        <small id={`${id}-hint`} className="field-hint">{hint}</small>
      ) : null}
    </div>
  );
}

export const describedBy = (id: string, error?: string | null, hint?: string | null) => (error ? `${id}-error` : hint ? `${id}-hint` : undefined);
