"use client";

import { useEffect, useState, type FormEvent } from "react";
import { usePathname } from "next/navigation";
import { api } from "@/lib/api";
import { when } from "@/lib/format";
import Icon from "@/components/Icon";
import Loader from "@/components/Loader";
import FormField from "@/components/FormField";
import { useSession } from "@/components/SessionProvider";
import { useToast } from "@/components/ToastProvider";
import PageIcon from "@/components/PageIcon";

// Admin Config > API Keys: groups (AWS, Shiprocket ...) of variables, NAME = value. A variable saved here takes over
// from the same name in the server's .env file; delete it to go back to .env. Secret values are never shown again.
interface Variable { apiKeyVariableId: number; name: string; isSecret: boolean; updatedAt: string; unreadable: boolean; value: string | null; hint: string | null; overridesEnv: boolean }
interface Group { apiKeyGroupId: number; name: string; description: string; variables: Variable[] }
interface Known { name: string; usedFor: string; secret: boolean; source: "saved" | "env" | "none"; group: string | null; hint: string | null }
interface Data { canSave: boolean; weakEncryption: boolean; groups: Group[]; known: Known[] }

// Typing turns "shiprocket api-key" into SHIPROCKET_API_KEY.
const toName = (text: string) => text.toUpperCase().replace(/[\s-]+/g, "_").replace(/[^A-Z0-9_]/g, "");

function GroupForm({ group, onDone, onCancel }: { group?: Group; onDone: () => Promise<void>; onCancel: () => void }) {
  const toast = useToast();
  const [name, setName] = useState(group?.name || "");
  const [description, setDescription] = useState(group?.description || "");
  const [saving, setSaving] = useState(false);
  const save = async (event: FormEvent) => {
    event.preventDefault();
    if (!name.trim() || saving) return;
    setSaving(true);
    try {
      const result = await api(group ? `/admin/api-keys/groups/${group.apiKeyGroupId}` : "/admin/api-keys/groups", { method: group ? "PUT" : "POST", body: { name, description } });
      toast.success(result.message || "Saved");
      await onDone();
    } catch (err) {
      toast.error("Could not save the group", err.message);
    } finally {
      setSaving(false);
    }
  };
  return (
    <form className="form-section key-form" onSubmit={save} noValidate>
      <h3 className="section-title"><Icon name="lock" size={19} strokeWidth={1.6} /><span>{group ? `Edit ${group.name}` : "New group"}</span></h3>
      <div className="form-grid">
        <FormField id="group-name" label="Group name" required icon="tag" hint="e.g. AWS, Shiprocket, Razorpay">
          <input id="group-name" value={name} maxLength={80} autoFocus onChange={(e) => setName(e.target.value)} />
        </FormField>
        <FormField id="group-description" label="Description" icon="info" hint="Optional: what it is used for">
          <input id="group-description" value={description} maxLength={300} onChange={(e) => setDescription(e.target.value)} />
        </FormField>
      </div>
      <div className="key-foot">
        <span />
        <div className="row-actions">
          <button type="button" className="btn btn-pill" onClick={onCancel} disabled={saving}>Cancel</button>
          <button type="submit" className="btn btn-primary btn-pill" disabled={!name.trim() || saving}>{saving ? "Saving…" : group ? "Save group" : "Create group"}</button>
        </div>
      </div>
    </form>
  );
}

function VariableForm({ groupId, variable, groups, canSave, onDone, onCancel }: { groupId: number; variable?: Variable; groups: Group[]; canSave: boolean; onDone: () => Promise<void>; onCancel: () => void }) {
  const toast = useToast();
  const [name, setName] = useState(variable?.name || "");
  const [value, setValue] = useState(variable && !variable.isSecret ? variable.value || "" : "");
  const [isSecret, setIsSecret] = useState(variable ? variable.isSecret : true);
  const [group, setGroup] = useState(groupId);
  const [saving, setSaving] = useState(false);
  const needsValue = !variable;
  const valueChanged = variable ? (variable.isSecret ? Boolean(value) : value !== (variable.value || "")) : Boolean(value);
  const save = async (event: FormEvent) => {
    event.preventDefault();
    if (!name || (needsValue && !value) || saving) return;
    setSaving(true);
    try {
      const body = { name, isSecret, apiKeyGroupId: group, ...(valueChanged ? { value } : {}) };
      const result = await api(variable ? `/admin/api-keys/variables/${variable.apiKeyVariableId}` : "/admin/api-keys/variables", { method: variable ? "PUT" : "POST", body });
      toast.success(result.message || "Saved", "The app uses it from now on.");
      await onDone();
    } catch (err) {
      toast.error("Could not save the variable", err.message);
    } finally {
      setSaving(false);
    }
  };
  return (
    <form className="key-var-form" onSubmit={save} noValidate autoComplete="off">
      <div className="form-grid">
        <FormField id={`var-name-${variable?.apiKeyVariableId || "new"}`} label="Variable name" required icon="idCard" hint="Capital letters, digits and _ (e.g. SHIPROCKET_API_KEY)">
          <input id={`var-name-${variable?.apiKeyVariableId || "new"}`} className="mono" value={name} maxLength={80} autoFocus spellCheck={false} onChange={(e) => setName(toName(e.target.value))} />
        </FormField>
        <FormField id={`var-value-${variable?.apiKeyVariableId || "new"}`} label="Value" required={needsValue} icon={isSecret ? "lock" : "edit"} hint={variable?.isSecret ? "Leave empty to keep the saved value" : undefined}>
          <input id={`var-value-${variable?.apiKeyVariableId || "new"}`} type={isSecret ? "password" : "text"} value={value} maxLength={4000} spellCheck={false} autoComplete="new-password"
            placeholder={variable?.isSecret ? `Saved ${variable.hint || ""}`.trim() : ""} onChange={(e) => setValue(e.target.value)} />
        </FormField>
        {variable && groups.length > 1 && (
          <FormField id={`var-group-${variable.apiKeyVariableId}`} label="Group" icon="list">
            <select id={`var-group-${variable.apiKeyVariableId}`} value={group} onChange={(e) => setGroup(Number(e.target.value))}>
              {groups.map((g) => <option key={g.apiKeyGroupId} value={g.apiKeyGroupId}>{g.name}</option>)}
            </select>
          </FormField>
        )}
      </div>
      <label className="key-check">
        <input type="checkbox" checked={isSecret} onChange={(e) => setIsSecret(e.target.checked)} />
        <span><strong>Secret</strong>: hide the value after saving (keys, passwords, tokens)</span>
      </label>
      <div className="key-foot">
        <span className="muted">{!canSave && "Saving values needs ENCRYPTION_SECRET on the server."}</span>
        <div className="row-actions">
          <button type="button" className="btn btn-pill" onClick={onCancel} disabled={saving}>Cancel</button>
          <button type="submit" className="btn btn-primary btn-pill" disabled={!name || (needsValue && !value) || saving || (!canSave && valueChanged)}>{saving ? "Saving…" : variable ? "Save variable" : "Add variable"}</button>
        </div>
      </div>
    </form>
  );
}

export default function ApiKeysPage() {
  const toast = useToast();
  const { menuFor } = useSession();
  const menu = menuFor(usePathname());
  const canEdit = Boolean(menu?.isWritable);
  const canDelete = Boolean(menu?.isDeletable);
  const [data, setData] = useState<Data | null>(null);
  const [error, setError] = useState("");
  // What is open: a new group, editing group g, adding to group g, or editing variable v.
  const [open, setOpen] = useState<string | null>(null);
  const load = () => api("/admin/api-keys").then((r) => { setData(r.data); setError(""); }).catch((err) => setError(err.message));
  const done = async () => { setOpen(null); await load(); };
  useEffect(() => { load(); }, []);

  const removeGroup = async (g: Group) => {
    const sure = await toast.confirm({ title: `Delete ${g.name}?`, message: g.variables.length ? `Its ${g.variables.length} variable${g.variables.length === 1 ? "" : "s"} (${g.variables.map((v) => v.name).join(", ")}) are deleted too; the app goes back to .env for those names.` : "The group is empty.", confirmLabel: "Delete", tone: "danger" });
    if (!sure) return;
    try { const r = await api(`/admin/api-keys/groups/${g.apiKeyGroupId}`, { method: "DELETE" }); toast.success(r.message || "Deleted"); await load(); } catch (err) { toast.error("Could not delete the group", err.message); }
  };
  const removeVariable = async (v: Variable) => {
    const sure = await toast.confirm({ title: `Delete ${v.name}?`, message: v.overridesEnv ? "The app goes back to the value in .env." : "The app will no longer have this value.", confirmLabel: "Delete", tone: "danger" });
    if (!sure) return;
    try { const r = await api(`/admin/api-keys/variables/${v.apiKeyVariableId}`, { method: "DELETE" }); toast.success(r.message || "Deleted"); await load(); } catch (err) { toast.error("Could not delete the variable", err.message); }
  };

  return (
    <section>
      <header className="page-header">
        <div>
          <PageIcon />
          <h1>API Keys</h1>
          <p className="muted">Groups of keys for outside services. A variable saved here takes over from the same name in the server&apos;s .env file.</p>
        </div>
        {canEdit && open !== "new-group" && (
          <button type="button" className="btn btn-primary btn-pill btn-icon" onClick={() => setOpen("new-group")}>
            <Icon name="plus" size={17} strokeWidth={1.8} />
            New group
          </button>
        )}
      </header>
      {error && <div className="alert alert-error">{error}</div>}
      {data && !data.canSave && <div className="alert alert-error">Values cannot be saved yet: the server needs ENCRYPTION_SECRET in its .env file (at least 8 characters, ideally 32 random ones).</div>}
      {data?.canSave && data.weakEncryption && <div className="alert alert-warning">The server&apos;s ENCRYPTION_SECRET is shorter than 16 characters, so saved values are less well protected. If you change it, the values saved here (and COD bank details) can no longer be read and must be entered again.</div>}
      {!data && !error && <div className="page-loading"><Loader size={56} /></div>}
      {open === "new-group" && <GroupForm onDone={done} onCancel={() => setOpen(null)} />}

      {data && data.groups.length === 0 && open !== "new-group" && (
        <section className="form-section key-empty">
          <p><strong>No groups yet.</strong> Create one for each service, such as AWS or Shiprocket, then add its variables.</p>
        </section>
      )}

      {data?.groups.map((g) => open === `edit-group-${g.apiKeyGroupId}` ? <GroupForm key={g.apiKeyGroupId} group={g} onDone={done} onCancel={() => setOpen(null)} /> : (
        <section key={g.apiKeyGroupId} className="form-section key-group-card">
          <header className="key-card-head">
            <div>
              <h3 className="section-title"><Icon name="lockCheck" size={19} strokeWidth={1.6} /><span>{g.name}</span></h3>
              {g.description && <p className="muted">{g.description}</p>}
            </div>
            <div className="row-actions">
              {canEdit && <button type="button" className="icon-action edit" onClick={() => setOpen(`edit-group-${g.apiKeyGroupId}`)} aria-label={`Edit ${g.name}`} title="Edit group"><Icon name="edit" size={16} strokeWidth={1.8} /></button>}
              {canDelete && <button type="button" className="icon-action delete" onClick={() => removeGroup(g)} aria-label={`Delete ${g.name}`} title="Delete group"><Icon name="trash" size={16} strokeWidth={1.8} /></button>}
            </div>
          </header>
          {g.variables.length > 0 && (
            <div className="table-wrap">
              <table className="data-table key-table">
                <thead><tr><th>Variable</th><th>Value</th><th>Updated</th><th className="align-right">Options</th></tr></thead>
                <tbody>
                  {g.variables.map((v) => open === `edit-var-${v.apiKeyVariableId}` ? (
                    <tr key={v.apiKeyVariableId} className="key-edit-row"><td colSpan={4}><VariableForm groupId={g.apiKeyGroupId} variable={v} groups={data.groups} canSave={data.canSave} onDone={done} onCancel={() => setOpen(null)} /></td></tr>
                  ) : (
                    <tr key={v.apiKeyVariableId}>
                      <td><span className="mono">{v.name}</span>{v.overridesEnv && <small className="key-note">Overrides .env</small>}</td>
                      <td>
                        {v.unreadable ? <span className="key-source none">Cannot be read: enter it again</span>
                          : v.isSecret ? <span className="key-secret"><Icon name="lock" size={13} strokeWidth={1.8} /> {v.hint}</span>
                          : <span className="mono key-value" title={v.value || ""}>{v.value}</span>}
                      </td>
                      <td className="muted">{when(v.updatedAt)}</td>
                      <td className="align-right">
                        <div className="row-actions">
                          {canEdit && <button type="button" className="icon-action edit" onClick={() => setOpen(`edit-var-${v.apiKeyVariableId}`)} aria-label={`Edit ${v.name}`} title="Edit"><Icon name="edit" size={16} strokeWidth={1.8} /></button>}
                          {canDelete && <button type="button" className="icon-action delete" onClick={() => removeVariable(v)} aria-label={`Delete ${v.name}`} title="Delete"><Icon name="trash" size={16} strokeWidth={1.8} /></button>}
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
          {open === `add-var-${g.apiKeyGroupId}` ? (
            <VariableForm groupId={g.apiKeyGroupId} groups={data.groups} canSave={data.canSave} onDone={done} onCancel={() => setOpen(null)} />
          ) : canEdit && (
            <button type="button" className="link-btn key-add" onClick={() => setOpen(`add-var-${g.apiKeyGroupId}`)}><Icon name="plus" size={15} strokeWidth={1.8} /> Add variable</button>
          )}
        </section>
      ))}

      {data && (
        <section className="form-section">
          <h3 className="section-title"><Icon name="info" size={19} strokeWidth={1.6} /><span>Variables the app reads</span></h3>
          <p className="muted key-known-intro">Add a variable with one of these names (in any group) to change what the app uses. Other names are kept for integrations still to be built.</p>
          <div className="table-wrap">
            <table className="data-table key-table">
              <thead><tr><th>Variable</th><th>Used for</th><th>Value now from</th></tr></thead>
              <tbody>
                {data.known.map((k) => (
                  <tr key={k.name}>
                    <td className="mono">{k.name}</td>
                    <td>{k.usedFor}</td>
                    <td>
                      <span className={`key-source ${k.source}`}>{k.source === "saved" ? `This page (${k.group})` : k.source === "env" ? ".env file" : "Not set"}</span>
                      {k.hint && <small className="key-note mono">{k.hint}</small>}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}
    </section>
  );
}
