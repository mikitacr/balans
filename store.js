import { neonConfig } from "./config.js?v=neon1";

const localKey = "balans-journal-v1";
const tables = { rules: "balans_rules", entries: "balans_entries" };
export const emptyJournal = () => ({ rules: [], entries: [] });
export const cloudConfigured = Boolean(neonConfig.authUrl && neonConfig.dataApiUrl);
export const cloud = cloudConfigured ? await import("./vendor/neon-client.js").then(({ createClient }) => createClient({
  auth: { url: neonConfig.authUrl },
  dataApi: { url: neonConfig.dataApiUrl },
})).catch(() => null) : null;

function checked({ data, error }) {
  if (error) throw error;
  return data;
}

export function localJournal() {
  const saved = localStorage.getItem(localKey);
  return saved ? JSON.parse(saved) : emptyJournal();
}

function updateLocal(change) {
  const update = () => {
    const journal = localJournal();
    const result = change(journal);
    localStorage.setItem(localKey, JSON.stringify(journal));
    return result;
  };
  return navigator.locks ? navigator.locks.request(localKey, update) : Promise.resolve(update());
}

async function readTable(table, owner) {
  const rows = [];
  const limit = 500;
  let after = null;
  for (;;) {
    let query = cloud.from(table).select("*").eq("user_id", owner).order("id").limit(limit);
    if (after) query = query.gt("id", after);
    const page = checked(await query);
    rows.push(...page);
    if (page.length < limit) return rows;
    after = page.at(-1).id;
  }
}

export async function readJournal(owner) {
  if (!owner) return localJournal();
  const [rules, entries] = await Promise.all([readTable(tables.rules, owner), readTable(tables.entries, owner)]);
  return { rules, entries };
}

export async function saveRecord(collection, record, owner, existing) {
  if (owner) {
    const table = cloud.from(tables[collection]);
    const query = existing ? table.update(record).eq("user_id", owner).eq("id", record.id) : table.insert({ ...record, user_id: owner });
    return checked(await query.select().single());
  }
  return updateLocal((journal) => {
    const index = journal[collection].findIndex((row) => row.id === record.id);
    if (existing && index === -1) throw new Error("Эта запись уже удалена.");
    if (record.rule_id && !journal.rules.some((rule) => rule.id === record.rule_id)) {
      throw new Error("Этот постоянный расход уже удалён.");
    }
    if (record.rule_id && journal.entries.some((row) => row.id !== record.id && row.rule_id === record.rule_id && row.planned_month === record.planned_month)) {
      throw Object.assign(new Error("Этот платёж уже отмечен."), { code: "23505" });
    }
    const saved = { created_at: new Date().toISOString(), ...journal[collection][index], ...record };
    if (index === -1) journal[collection].push(saved);
    else journal[collection][index] = saved;
    return saved;
  });
}

export async function deleteRecord(collection, id, owner) {
  if (owner) {
    checked(await cloud.from(tables[collection]).delete().eq("user_id", owner).eq("id", id));
    return;
  }
  return updateLocal((journal) => {
    journal[collection] = journal[collection].filter((row) => row.id !== id);
    if (collection === "rules") {
      journal.entries = journal.entries.map((entry) => entry.rule_id === id ? { ...entry, rule_id: null } : entry);
    }
  });
}

export async function importLocal(owner) {
  const snapshot = localJournal();
  for (const collection of ["rules", "entries"]) {
    const rows = snapshot[collection];
    for (let index = 0; index < rows.length; index += 100) {
      checked(await cloud.from(tables[collection]).upsert(rows.slice(index, index + 100).map((row) => ({ ...row, user_id: owner })), {
        onConflict: "user_id,id", ignoreDuplicates: true,
      }));
    }
  }
  await updateLocal((journal) => {
    for (const collection of ["rules", "entries"]) {
      const imported = new Map(snapshot[collection].map((row) => [row.id, JSON.stringify(row)]));
      journal[collection] = journal[collection].filter((row) => imported.get(row.id) !== JSON.stringify(row));
    }
  });
}

export function authRedirect() {
  return `${location.origin}${location.pathname}`;
}

export function authCheck(result) {
  return checked(result);
}
