// Admin Config > API Keys: groups (AWS, Shiprocket ...) of variables (NAME = value), see services/credentials.ts.
// A secret value never leaves the server: the page gets only its last 4 characters. The audit log records names and
// what changed, never values.
import express from "express";
import { Op } from "sequelize";
import { authenticateToken, requireMenu } from "../../middlewares/verification";
import { pod } from "../../models/pod";
import { handle, need, writeAudit } from "../../services/platform";
import { KNOWN_VARIABLES, NAME_PATTERN, canEncrypt, credential, credentialSource, encryptValue, loadCredentials, savedValue, unreadable, weakEncryption } from "../../services/credentials";

const router = express.Router();
const API_KEYS = "/api-keys";
router.use(API_KEYS, authenticateToken());

const hintOf = (value: string) => (value.length >= 12 ? `••••${value.slice(-4)}` : "••••");
const text = (v: unknown) => (v === null || v === undefined ? "" : String(v).trim());
const nameOf = (v: unknown) => text(v).toUpperCase();
const NO_ENCRYPTION = "Values cannot be saved: set ENCRYPTION_SECRET (at least 8 characters, ideally 32 random ones) in the server's .env first";

const findGroup = async (req: any, id: unknown) => {
  const group = await pod(req.sequelize).ApiKeyGroup.findOne({ where: { apiKeyGroupId: Number(id) || 0, isRemoved: false } });
  need(group, "Group not found", 404);
  return group;
};
const groupNameError = async (req: any, name: string, exceptId?: number) => {
  if (!name) return "Group name is required";
  if (name.length > 80) return "Group name is too long (80 characters at most)";
  const clash = await pod(req.sequelize).ApiKeyGroup.count({ where: { name, isRemoved: false, ...(exceptId ? { apiKeyGroupId: { [Op.ne]: exceptId } } : {}) } });
  return clash ? `There is already a group called ${name}` : null;
};
const variableNameError = async (req: any, name: string, exceptId?: number) => {
  if (!name) return "Variable name is required";
  if (!NAME_PATTERN.test(name)) return "Variable name: capital letters, digits and _ only, starting with a letter (e.g. SHIPROCKET_API_KEY)";
  const clash = await pod(req.sequelize).ApiKeyVariable.findOne({ where: { name, isRemoved: false, ...(exceptId ? { apiKeyVariableId: { [Op.ne]: exceptId } } : {}) }, raw: true });
  if (!clash) return null;
  const group = await pod(req.sequelize).ApiKeyGroup.findByPk(clash.apiKeyGroupId, { raw: true });
  return `${name} already exists${group ? ` in ${group.name}` : ""}`;
};
const valueError = (value: string) => (!value ? "Value is required" : value.length > 4000 ? "Value is too long (4000 characters at most)" : null);

router.get(API_KEYS, requireMenu(API_KEYS, "read"), handle(async (req) => {
  const m = pod(req.sequelize);
  const groups = await m.ApiKeyGroup.findAll({ where: { isRemoved: false }, order: [["name", "ASC"]], raw: true });
  const variables = await m.ApiKeyVariable.findAll({ where: { isRemoved: false }, order: [["name", "ASC"]], raw: true });
  const groupName = new Map(groups.map((g) => [g.apiKeyGroupId, g.name]));
  const view = (v: any) => {
    const value = savedValue(v.name);
    return {
      apiKeyVariableId: v.apiKeyVariableId, name: v.name, isSecret: Boolean(v.isSecret), updatedAt: v.updatedAt, unreadable: unreadable.has(v.apiKeyVariableId),
      value: v.isSecret ? null : value ?? null, hint: v.isSecret && value ? hintOf(value) : null,
      overridesEnv: Boolean(process.env[v.name]),
    };
  };
  return {
    data: {
      canSave: canEncrypt(),
      weakEncryption: weakEncryption(),
      groups: groups.map((g) => ({ apiKeyGroupId: g.apiKeyGroupId, name: g.name, description: g.description || "", variables: variables.filter((v) => v.apiKeyGroupId === g.apiKeyGroupId).map(view) })),
      known: KNOWN_VARIABLES.map((k) => {
        const source = credentialSource(k.name);
        const owner = source === "saved" ? variables.find((v) => v.name === k.name) : null;
        const value = credential(k.name);
        return { ...k, source, group: owner ? groupName.get(owner.apiKeyGroupId) || null : null, hint: value ? (k.secret ? hintOf(value) : value) : null };
      }),
    },
  };
}));

// ---- Groups ----
router.post(`${API_KEYS}/groups`, requireMenu(API_KEYS, "write"), handle(async (req) => {
  const name = text(req.body.name);
  const description = text(req.body.description);
  const error = await groupNameError(req, name);
  need(!error, error);
  need(description.length <= 300, "Description is too long (300 characters at most)");
  const group = await pod(req.sequelize).ApiKeyGroup.create({ name, description: description || null });
  await writeAudit(req, "create", "ApiKeyGroup", group.apiKeyGroupId, null, { name, description });
  return { status: 201, message: `${name} created`, data: { apiKeyGroupId: group.apiKeyGroupId } };
}));

router.put(`${API_KEYS}/groups/:id`, requireMenu(API_KEYS, "write"), handle(async (req) => {
  const group = await findGroup(req, req.params.id);
  const name = text(req.body.name);
  const description = text(req.body.description);
  const error = await groupNameError(req, name, group.apiKeyGroupId);
  need(!error, error);
  need(description.length <= 300, "Description is too long (300 characters at most)");
  const before = { name: group.name, description: group.description };
  await group.update({ name, description: description || null });
  await writeAudit(req, "update", "ApiKeyGroup", group.apiKeyGroupId, before, { name, description });
  return { message: `${name} saved` };
}));

// Removes the group and every variable in it; those names fall back to .env.
router.delete(`${API_KEYS}/groups/:id`, requireMenu(API_KEYS, "delete"), handle(async (req) => {
  const group = await findGroup(req, req.params.id);
  const m = pod(req.sequelize);
  const names = (await m.ApiKeyVariable.findAll({ where: { apiKeyGroupId: group.apiKeyGroupId, isRemoved: false }, attributes: ["name"], raw: true })).map((v) => v.name);
  await req.sequelize.transaction(async (transaction: any) => {
    await m.ApiKeyVariable.update({ isRemoved: true }, { where: { apiKeyGroupId: group.apiKeyGroupId, isRemoved: false }, transaction, individualHooks: true });
    await group.update({ isRemoved: true }, { transaction });
  });
  await loadCredentials(req.sequelize);
  await writeAudit(req, "remove", "ApiKeyGroup", group.apiKeyGroupId, { name: group.name, variables: names }, null);
  return { message: `${group.name} removed` };
}));

// ---- Variables ----
router.post(`${API_KEYS}/variables`, requireMenu(API_KEYS, "write"), handle(async (req) => {
  need(canEncrypt(), NO_ENCRYPTION);
  const group = await findGroup(req, req.body.apiKeyGroupId);
  const name = nameOf(req.body.name);
  const value = text(req.body.value);
  const isSecret = req.body.isSecret !== false;
  const error = (await variableNameError(req, name)) || valueError(value);
  need(!error, error);
  const variable = await pod(req.sequelize).ApiKeyVariable.create({ apiKeyGroupId: group.apiKeyGroupId, name, valueEnc: encryptValue(value), isSecret });
  await loadCredentials(req.sequelize);
  await writeAudit(req, "create", "ApiKeyVariable", variable.apiKeyVariableId, null, { group: group.name, name, isSecret });
  return { status: 201, message: `${name} saved`, data: { apiKeyVariableId: variable.apiKeyVariableId } };
}));

// Body: name, isSecret, apiKeyGroupId (to move it) and value. An empty value keeps the saved one.
router.put(`${API_KEYS}/variables/:id`, requireMenu(API_KEYS, "write"), handle(async (req) => {
  const m = pod(req.sequelize);
  const variable = await m.ApiKeyVariable.findOne({ where: { apiKeyVariableId: Number(req.params.id) || 0, isRemoved: false } });
  need(variable, "Variable not found", 404);
  const group = await findGroup(req, req.body.apiKeyGroupId ?? variable.apiKeyGroupId);
  const name = req.body.name === undefined ? variable.name : nameOf(req.body.name);
  const value = text(req.body.value);
  const isSecret = req.body.isSecret === undefined ? Boolean(variable.isSecret) : req.body.isSecret !== false;
  const error = (await variableNameError(req, name, variable.apiKeyVariableId)) || (value ? valueError(value) : null);
  need(!error, error);
  need(!value || canEncrypt(), NO_ENCRYPTION);
  const changes: string[] = [];
  if (name !== variable.name) changes.push("name");
  if (group.apiKeyGroupId !== variable.apiKeyGroupId) changes.push("group");
  if (isSecret !== Boolean(variable.isSecret)) changes.push("secret");
  if (value) changes.push("value");
  need(changes.length, "Nothing to save");
  const before = { name: variable.name, apiKeyGroupId: variable.apiKeyGroupId, isSecret: Boolean(variable.isSecret) };
  await variable.update({ name, apiKeyGroupId: group.apiKeyGroupId, isSecret, ...(value ? { valueEnc: encryptValue(value) } : {}) });
  await loadCredentials(req.sequelize);
  await writeAudit(req, "update", "ApiKeyVariable", variable.apiKeyVariableId, before, { name, apiKeyGroupId: group.apiKeyGroupId, isSecret, changed: changes });
  return { message: `${name} saved` };
}));

router.delete(`${API_KEYS}/variables/:id`, requireMenu(API_KEYS, "delete"), handle(async (req) => {
  const variable = await pod(req.sequelize).ApiKeyVariable.findOne({ where: { apiKeyVariableId: Number(req.params.id) || 0, isRemoved: false } });
  need(variable, "Variable not found", 404);
  await variable.update({ isRemoved: true });
  await loadCredentials(req.sequelize);
  await writeAudit(req, "remove", "ApiKeyVariable", variable.apiKeyVariableId, { name: variable.name, apiKeyGroupId: variable.apiKeyGroupId }, null);
  return { message: `${variable.name} removed${process.env[variable.name] ? "; the .env value applies again" : ""}` };
}));

export default router;
