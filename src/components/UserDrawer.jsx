"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { api } from "@/lib/api";
import Icon from "@/components/Icon";
import { useToast } from "@/components/ToastProvider";
import FormField, { describedBy } from "@/components/FormField";
import PasswordInput from "@/components/PasswordInput";

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const PHONE_PATTERN = /^[6-9]\d{9}$/;
const MIN_PASSWORD_LENGTH = 10;

// Same rules as the backend (POD_BACK_END/routes/users.js), checked before sending.
const validate = (values, isNew) => {
  const errors = {};
  if (!values.name.trim()) errors.name = "Full name is required";
  else if (values.name.trim().length > 150) errors.name = "At most 150 characters";
  if (!values.email.trim()) errors.email = "Email ID is required";
  else if (!EMAIL_PATTERN.test(values.email.trim())) errors.email = "Enter a valid email, like name@company.com";
  if (!values.phone.trim()) errors.phone = "Phone number is required";
  else if (!PHONE_PATTERN.test(values.phone.trim())) errors.phone = "Enter a 10-digit mobile number";
  if (!values.roleId) errors.roleId = "Choose a role";
  if (isNew) {
    if (!values.password) errors.password = "Password is required";
    else if (values.password.length < MIN_PASSWORD_LENGTH) errors.password = `At least ${MIN_PASSWORD_LENGTH} characters`;
    if (!values.confirmPassword) errors.confirmPassword = "Confirm the password";
    else if (values.confirmPassword !== values.password) errors.confirmPassword = "Passwords do not match";
  }
  return errors;
};

const CLOSE_MS = 240; // matches the drawer-out animation in globals.css
const FOCUSABLE = 'button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [href], [tabindex]:not([tabindex="-1"])';

/*
  Right-side drawer for adding (user = null) or editing a user.
  onSaved(message) runs after a successful save; onError(message) for toast notifications.
  New users get a username made from their email by the server (POST /users returns it).
*/
export default function UserDrawer({ user, roles, isSelf, onClose, onSaved, onError }) {
  const isNew = !user;
  const drawerRef = useRef(null);
  const initial = useMemo(
    () => ({
      name: user?.name || "",
      email: user?.email || "",
      phone: user?.phone || "",
      roleId: user?.roleId ? String(user.roleId) : "",
      userName: user?.userName || "",
      password: "",
      confirmPassword: "",
      isActive: user ? Boolean(user.isActive) : true,
    }),
    [user]
  );
  const toast = useToast();
  const [values, setValues] = useState(initial);
  const [touched, setTouched] = useState({});
  const [submitted, setSubmitted] = useState(false);
  const [serverErrors, setServerErrors] = useState({});
  const [formError, setFormError] = useState("");
  const [saving, setSaving] = useState(false);
  const [closing, setClosing] = useState(false);

  const errors = validate(values, isNew);
  const errorFor = (field) => serverErrors[field] || ((submitted || touched[field]) && errors[field]) || "";
  const dirty = Object.keys(initial).some((key) => initial[key] !== values[key]);

  // Slide the drawer out, then let the page unmount it.
  const finish = (callback) => {
    setClosing(true);
    const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    window.setTimeout(callback, reduceMotion ? 0 : CLOSE_MS);
  };

  const askingRef = useRef(false); // a discard dialog is open
  const requestClose = async () => {
    if (saving || closing || askingRef.current) return;
    if (dirty) {
      askingRef.current = true;
      const discard = await toast.confirm({ title: "Discard changes?", message: "What you entered will be lost.", confirmLabel: "Discard", cancelLabel: "Keep editing", tone: "danger" });
      askingRef.current = false;
      if (!discard) return;
    }
    finish(onClose);
  };

  // Lock page scroll, close on Escape, keep Tab inside the drawer.
  useEffect(() => {
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    document.body.classList.add("drawer-open"); // moves toasts beside the drawer
    const onKeyDown = (event) => {
      if (event.key === "Escape") {
        event.preventDefault();
        requestClose();
      } else if (event.key === "Tab" && drawerRef.current) {
        const items = [...drawerRef.current.querySelectorAll(FOCUSABLE)];
        if (!items.length) return;
        const first = items[0];
        const last = items[items.length - 1];
        if (event.shiftKey && document.activeElement === first) {
          event.preventDefault();
          last.focus();
        } else if (!event.shiftKey && document.activeElement === last) {
          event.preventDefault();
          first.focus();
        }
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => {
      document.body.style.overflow = previousOverflow;
      document.body.classList.remove("drawer-open");
      window.removeEventListener("keydown", onKeyDown);
    };
  });

  const set = (field, transform = (v) => v) => (event) => {
    const value = transform(event.target.value);
    setValues((prev) => ({ ...prev, [field]: value }));
    if (serverErrors[field]) setServerErrors((prev) => ({ ...prev, [field]: undefined }));
    setFormError("");
  };
  const blur = (field) => () => setTouched((prev) => ({ ...prev, [field]: true }));

  // Props shared by every input: id, change/blur handlers, accessibility state.
  const control = (field, hint, transform) => ({
    id: `user-${field}`,
    value: values[field],
    onChange: set(field, transform),
    onBlur: blur(field),
    "aria-invalid": Boolean(errorFor(field)),
    "aria-describedby": describedBy(`user-${field}`, errorFor(field), hint),
  });

  const submit = async (event) => {
    event.preventDefault();
    setSubmitted(true);
    setFormError("");
    if (Object.keys(errors).length) {
      // Take the user to the first problem.
      const first = drawerRef.current?.querySelector('[aria-invalid="true"]') || drawerRef.current?.querySelector(`#user-${Object.keys(errors)[0]}`);
      first?.focus();
      return;
    }

    const body = {
      name: values.name.trim(),
      email: values.email.trim(),
      phone: values.phone.trim(),
      roleId: Number(values.roleId),
      isActive: values.isActive,
    };
    if (isNew) body.password = values.password;

    setSaving(true);
    try {
      const result = await api(isNew ? "/users" : `/users/${user.id}`, { method: isNew ? "POST" : "PUT", body });
      const message = isNew ? `${body.name} can log in with the username "${result.data?.userName}".` : `${body.name}'s details were saved.`;
      finish(() => onSaved(message));
    } catch (err) {
      setServerErrors(err.errors && !Array.isArray(err.errors) ? err.errors : {});
      setFormError(err.message);
      onError?.(err.message);
      setSaving(false);
    }
  };

  const hints = {
    userName: "Cannot be changed",
    roleId: isSelf ? "You cannot change your own role" : undefined,
  };
  const field = (name) => ({ error: errorFor(name), hint: hints[name] });

  return (
    <div className={`drawer-overlay${closing ? " closing" : ""}`} onMouseDown={(e) => e.target === e.currentTarget && requestClose()}>
      <aside ref={drawerRef} className="drawer" role="dialog" aria-modal="true" aria-labelledby="user-drawer-title" aria-describedby="user-drawer-subtitle">
        <header className="drawer-header">
          <span className="drawer-icon">
            <Icon name={isNew ? "userPlus" : "userPen"} size={22} strokeWidth={1.6} />
          </span>
          <div className="drawer-heading">
            <h2 id="user-drawer-title">{isNew ? "Add User" : "Edit User"}</h2>
            <p id="user-drawer-subtitle">{isNew ? "Create a new user and assign roles." : `Update details, role and status for ${user.userName}.`}</p>
          </div>
          <button type="button" className="drawer-close" onClick={requestClose} aria-label="Close" disabled={saving}>
            <Icon name="x" size={19} strokeWidth={1.6} />
          </button>
        </header>

        <form id="user-drawer-form" className="drawer-body" onSubmit={submit} noValidate>
          <fieldset disabled={saving}>
            <section className="form-section" aria-labelledby="sec-basic">
              <h3 id="sec-basic" className="section-title"><Icon name="user" size={19} strokeWidth={1.6} /><span>Basic Information</span></h3>
              <div className="form-grid">
                <FormField id="user-name" label="Full Name" required icon="user" {...field("name")}>
                  <input {...control("name")} placeholder="Enter full name" autoComplete="name" autoFocus maxLength={150} />
                </FormField>
                <FormField id="user-email" label="Email ID" required icon="mail" {...field("email")}>
                  <input {...control("email")} type="email" placeholder="Enter email address" autoComplete="email" maxLength={150} />
                </FormField>
                <FormField id="user-phone" label="Phone Number" required icon="phone" {...field("phone")} className="span-2">
                  <input {...control("phone", undefined, (v) => v.replace(/\D/g, "").slice(0, 10))} inputMode="numeric" placeholder="Enter phone number" autoComplete="tel-national" />
                </FormField>
              </div>
            </section>

            <section className="form-section" aria-labelledby="sec-role">
              <h3 id="sec-role" className="section-title"><Icon name="shieldCheck" size={19} strokeWidth={1.6} /><span>Role &amp; Permissions</span></h3>
              <div className="form-grid">
                <FormField id="user-roleId" label="Role" required icon="userGroup" {...field("roleId")} className="span-2">
                  <select {...control("roleId", hints.roleId)} disabled={isSelf}>
                    <option value="">Select Role</option>
                    {roles.map((role) => (
                      <option key={role.id} value={role.id}>{role.roleName}</option>
                    ))}
                  </select>
                </FormField>
              </div>
            </section>

            <section className="form-section" aria-labelledby="sec-account">
              <h3 id="sec-account" className="section-title"><Icon name="lock" size={19} strokeWidth={1.6} /><span>Account Details</span></h3>
              <div className="form-grid">
                {isNew ? (
                  <>
                    <FormField id="user-password" label="Password" required icon="lock" {...field("password")}>
                      <PasswordInput {...control("password")} placeholder="Enter password" autoComplete="new-password" />
                    </FormField>
                    <FormField id="user-confirmPassword" label="Confirm Password" required icon="lock" error={errorFor("confirmPassword")}>
                      <PasswordInput {...control("confirmPassword")} placeholder="Confirm password" autoComplete="new-password" />
                    </FormField>
                  </>
                ) : (
                  <>
                    <FormField id="user-userName" label="Username" icon="at" {...field("userName")} className="span-2">
                      <input {...control("userName", hints.userName)} disabled />
                    </FormField>
                    <p className="form-note span-2">
                      <Icon name="info" size={16} />
                      <span>To change the password, the user can choose <strong>Forgot password?</strong> on the login page.</span>
                    </p>
                  </>
                )}
              </div>
            </section>

            <section className="form-section" aria-labelledby="sec-status">
              <h3 id="sec-status" className="section-title section-title-plain"><span>Status</span></h3>
              <div className={`status-toggle${values.isActive ? " on" : ""}`}>
                <button
                  type="button"
                  role="switch"
                  id="user-isActive"
                  aria-checked={values.isActive}
                  aria-describedby="user-isActive-desc"
                  className="switch"
                  onClick={() => setValues((prev) => ({ ...prev, isActive: !prev.isActive }))}
                  disabled={isSelf}
                >
                  <span className="switch-knob" />
                </button>
                <label htmlFor="user-isActive" className="status-text">
                  <strong>{values.isActive ? "Active" : "Inactive"}</strong>
                  <span id="user-isActive-desc">
                    {isSelf ? "You cannot deactivate your own account." : "Enable or disable the user account"}
                  </span>
                </label>
              </div>
            </section>

            {formError && (
              <div className="alert alert-error form-alert" role="alert">
                <Icon name="alert" size={18} />
                <span>{formError}</span>
              </div>
            )}
          </fieldset>
        </form>

        <footer className="drawer-footer">
          <button type="button" className="btn btn-outline btn-pill" onClick={requestClose} disabled={saving}>Cancel</button>
          <button type="submit" form="user-drawer-form" className="btn btn-primary btn-pill btn-icon" disabled={saving}>
            {saving ? <span className="spinner" aria-hidden="true" /> : <Icon name={isNew ? "userPlus" : "check"} size={22} strokeWidth={1.7} />}
            {saving ? (isNew ? "Adding user…" : "Saving…") : isNew ? "Add User" : "Save Changes"}
          </button>
        </footer>
      </aside>
    </div>
  );
}
