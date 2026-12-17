import { categories, dateKey, daysInMonth, dayLabel, parseAmount, shiftMonth, validDate } from "./model.js";
import { authCheck, authRedirect, cloud, cloudConfigured, deleteRecord, emptyJournal, importLocal, localJournal, readJournal, saveRecord } from "./store.js?v=neon1";
import { accountView, calendarView, categoryOptions, entryForm, escapeHtml, icon, overviewView, pageHead, pages, recurringView, ruleForm, stateForView } from "./views.js?v=neon1";

const view = document.querySelector("#view");
const modal = document.querySelector("#modal");
const modalContent = document.querySelector("#modal-content");
const notice = document.querySelector("#notice");
const today = dateKey();
const state = {
  page: "overview", month: today.slice(0, 7), day: today, journal: emptyJournal(),
  session: null, authMode: "login", authEmail: "", cloud, cloudConfigured, localCount: 0,
  connectionFailed: false, loading: Boolean(cloud), cloudReady: false,
};
const views = { overview: overviewView, calendar: calendarView, recurring: recurringView, account: accountView };
let editor = null;
let noticeTimer;
let revision = 0;
let busy = false;
let lastActivity = Date.now();
const sessionChannel = cloud && typeof BroadcastChannel === "function" ? new BroadcastChannel("balans-account-v1") : null;

const userId = () => state.session?.user.id ?? null;

function showNotice(message) {
  clearTimeout(noticeTimer);
  notice.textContent = message;
  noticeTimer = setTimeout(() => { notice.textContent = ""; }, 5500);
}

function statusText() {
  if (state.loading) return "Подключение…";
  if (state.session) return state.connectionFailed ? "Проверьте связь" : "Синхронизировано";
  return "Локальный режим";
}

function renderStatus() {
  for (const link of document.querySelectorAll("[data-page]")) {
    if (link.dataset.page === state.page) link.setAttribute("aria-current", "page");
    else link.removeAttribute("aria-current");
  }
  document.querySelector("#breadcrumb").textContent = pages[state.page];
  document.querySelector("#topbar-status").textContent = statusText();
  document.querySelector("#sidebar-status").textContent = state.session?.user.email || statusText();
  document.querySelector(".session-link").classList.toggle("connected", Boolean(state.session && !state.connectionFailed && !state.loading));
}

function render() {
  renderStatus();
  if (state.loading) {
    view.innerHTML = '<p class="muted" role="status">Открываем журнал…</p>';
    return;
  }
  if (state.session && !state.cloudReady && state.page !== "account") {
    view.innerHTML = `${pageHead(pages[state.page], "")}<section class="panel account-panel"><h2>Не удалось загрузить журнал</h2><p class="muted">Проверьте соединение и повторите попытку.</p><button class="button" type="button" data-action="refresh">${icon("refresh")}Обновить записи</button></section>`;
    return;
  }
  view.innerHTML = views[state.page](stateForView(state));
}

function updateLocalCount() {
  try {
    const local = localJournal();
    state.localCount = local.rules.length + local.entries.length;
  } catch {
    state.localCount = 0;
  }
}

async function refresh({ force = false, quiet = false } = {}) {
  if (busy && !force) return false;
  const owner = userId();
  const request = ++revision;
  try {
    const journal = await readJournal(owner);
    if (request !== revision || owner !== userId()) return false;
    const changed = state.connectionFailed || state.loading || JSON.stringify(journal) !== JSON.stringify(state.journal);
    state.journal = journal;
    state.loading = false;
    state.cloudReady = Boolean(owner);
    state.connectionFailed = false;
    updateLocalCount();
    if (force || (changed && state.page !== "account")) render();
    else if (changed) renderStatus();
    return true;
  } catch {
    if (request !== revision || owner !== userId()) return false;
    const changed = !state.connectionFailed || state.loading;
    state.connectionFailed = Boolean(owner);
    state.loading = false;
    if (force || (changed && state.page !== "account")) render();
    else if (changed) renderStatus();
    if (!quiet) showNotice(owner ? "Не удалось обновить журнал. Попробуйте ещё раз." : "Не удалось открыть записи этого браузера.");
    return false;
  }
}

function route(shouldFocus = false) {
  const hash = location.hash.slice(1);
  const page = Object.hasOwn(pages, hash) ? hash : "overview";
  const changed = page !== state.page;
  state.page = page;
  render();
  if (changed && shouldFocus) {
    window.scrollTo(0, 0);
    view.focus({ preventScroll: true });
  }
}

function changeMonth(offset) {
  const month = shiftMonth(state.month, offset);
  if (month < "1900-01" || month > "2200-12") return;
  const currentDay = Number(state.day.slice(8));
  const date = `${month}-${String(Math.min(currentDay, daysInMonth(month))).padStart(2, "0")}`;
  selectDay(date, `[data-action="${offset < 0 ? "previous-month" : "next-month"}"]`);
}

function selectDay(key, focus) {
  if (!validDate(key)) return;
  state.day = key;
  state.month = key.slice(0, 7);
  render();
  if (focus) view.querySelector(focus)?.focus({ preventScroll: true });
}

function openEditor(collection, record, { payment = false, trigger } = {}) {
  editor = { collection, record, payment, trigger, month: state.month, owner: userId() };
  const day = state.page === "overview" && state.month === dateKey().slice(0, 7) ? dateKey() : state.day;
  if (collection === "rules") modalContent.innerHTML = ruleForm(record, day);
  else modalContent.innerHTML = entryForm({ entry: payment ? null : record, rule: payment ? record : null, day: payment ? record.due : day, month: state.month });
  modal.showModal();
  modalContent.querySelector('[name="title"]').focus();
}

function showRemoval() {
  if (!editor?.record || editor.payment) return;
  const isRule = editor.collection === "rules";
  modalContent.innerHTML = `<h2 id="modal-title">${isRule ? "Удалить постоянный расход?" : "Удалить операцию?"}</h2>
    <p class="form-hint">${escapeHtml(editor.record.title)}${isRule ? ". Уже отмеченные оплаты останутся в журнале." : ` · ${dayLabel(editor.record.happened_on)}`}</p>
    <form id="remove-form"><p class="form-error" role="alert"></p><div class="dialog-actions"><button type="button" class="button subtle" data-action="back-to-edit">Назад</button><button class="button primary" type="submit">Удалить</button></div></form>`;
  modalContent.querySelector('[data-action="back-to-edit"]').focus();
}

function backToEditor() {
  const { collection, record, month } = editor;
  modalContent.innerHTML = collection === "rules" ? ruleForm(record, state.day) : entryForm({ entry: record, day: state.day, month });
  modalContent.querySelector('[name="title"]').focus();
}

function errorText(error) {
  const messages = {
    "23505": "Этот платёж уже отмечен.",
    "23503": "Связанный постоянный расход уже удалён. Обновите журнал.",
    "PGRST116": "Запись уже удалена. Обновите журнал.",
    invalid_credentials: "Проверьте почту и пароль.",
    invalid_email_or_password: "Проверьте почту и пароль.",
    email_not_verified: "Подтвердите почту. Запросите новый код со страницы входа.",
    invalid_otp: "Код не подошёл. Проверьте цифры или запросите новый код.",
    otp_expired: "Срок действия кода закончился. Запросите новый код.",
    too_many_attempts: "Запросите новый код и попробуйте ещё раз.",
    user_already_exists: "Этот адрес уже зарегистрирован. Войдите или восстановите пароль.",
    password_too_short: "Введите пароль длиной от 8 символов.",
  };
  return messages[String(error.code ?? "").toLowerCase()] || (error instanceof Error && error.message.startsWith("Эт") ? error.message : "Не удалось выполнить запрос. Попробуйте ещё раз.");
}

async function submitTask(form, task) {
  if (busy) return;
  const fields = new FormData(form);
  const submit = form.querySelector('[type="submit"]');
  const errorBox = form.querySelector(".form-error");
  busy = true;
  ++revision;
  submit.disabled = true;
  errorBox.textContent = "";
  try {
    await task(fields);
  } catch (error) {
    errorBox.textContent = errorText(error);
  } finally {
    submit.disabled = false;
    busy = false;
  }
}

function validatedRecord(fields, active) {
  const { collection, record, payment, month } = active;
  const title = String(fields.get("title")).trim();
  const amount = parseAmount(fields.get("amount"));
  const isRule = collection === "rules";
  const dateField = isRule ? "starts_on" : "happened_on";
  const day = fields.get(dateField);
  const kind = isRule ? "expense" : fields.get("kind");
  const category = fields.get("category");
  if (!title || title.length > 80) throw new Error("Введите название длиной до 80 символов.");
  if (!amount) throw new Error("Введите сумму больше нуля, до двух знаков после запятой.");
  if (!validDate(day)) throw new Error("Выберите дату между 1900 и 2200 годом.");
  if (!categories[kind]?.includes(category)) throw new Error("Выберите категорию.");
  const value = { id: payment || !record ? crypto.randomUUID() : record.id, title, category, amount_cents: amount, [dateField]: day };
  if (!isRule) Object.assign(value, {
    kind, note: String(fields.get("note") || "").trim(),
    rule_id: payment ? record.id : record?.rule_id ?? null,
    planned_month: payment ? `${month}-01` : record?.planned_month ?? null,
  });
  return value;
}

function showSaved(collection, saved) {
  const rows = state.journal[collection];
  state.journal[collection] = [...rows.filter((row) => row.id !== saved.id), saved];
}

async function submitRecord(form) {
  const active = editor;
  if (!active) return;
  await submitTask(form, async (fields) => {
    let record;
    try { record = validatedRecord(fields, active); } catch (error) {
      form.querySelector(".form-error").textContent = error.message;
      return;
    }
    if (active.owner !== userId()) return;
    const saved = await saveRecord(active.collection, record, active.owner, Boolean(active.record && !active.payment));
    if (active.owner !== userId()) return;
    showSaved(active.collection, saved);
    modal.close();
    render();
    showNotice(active.payment ? "Оплата добавлена в журнал." : "Запись сохранена.");
    void refresh({ force: true, quiet: true });
  });
}

async function submitRemoval(form) {
  const active = editor;
  if (!active) return;
  await submitTask(form, async () => {
    if (active.owner !== userId()) return;
    const { collection, record } = active;
    await deleteRecord(collection, record.id, active.owner);
    if (active.owner !== userId()) return;
    state.journal[collection] = state.journal[collection].filter((row) => row.id !== record.id);
    if (collection === "rules") state.journal.entries = state.journal.entries.map((entry) => entry.rule_id === record.id ? { ...entry, rule_id: null } : entry);
    modal.close();
    render();
    showNotice("Запись удалена.");
    void refresh({ force: true, quiet: true });
  });
}

async function submitAuth(form) {
  await submitTask(form, async (fields) => {
    const { mode } = form.dataset;
    const email = String(fields.get("email") || state.authEmail).trim();
    const password = fields.get("password");
    const otp = String(fields.get("otp") || "").trim();
    state.authEmail = email;
    if (mode === "login") {
      authCheck(await cloud.auth.signIn.email({ email, password }));
      const user = await readSession();
      if (!user) throw new Error("Не удалось создать сеанс.");
      await useSession(user);
      sessionChannel?.postMessage("update");
    } else if (mode === "register") {
      const result = authCheck(await cloud.auth.signUp.email({ email, password, name: email.split("@")[0], callbackURL: authRedirect() }));
      if (result?.token || result?.session) {
        const user = await readSession();
        if (user) {
          await useSession(user);
          sessionChannel?.postMessage("update");
          return;
        }
      }
      setAuthMode("verify");
      showNotice("Введите код из письма, чтобы подтвердить почту.");
    } else if (mode === "verify") {
      authCheck(await cloud.auth.emailOtp.verifyEmail({ email, otp }));
      const user = await readSession();
      if (user) {
        await useSession(user);
        sessionChannel?.postMessage("update");
      } else setAuthMode("login");
      showNotice("Почта подтверждена.");
    } else if (mode === "request-verification") {
      authCheck(await cloud.auth.emailOtp.sendVerificationOtp({ email, type: "email-verification" }));
      setAuthMode("verify");
      showNotice("Введите новый код из письма.");
    } else if (mode === "reset") {
      authCheck(await cloud.auth.forgetPassword.emailOtp({ email }));
      setAuthMode("new-password");
      showNotice("Если аккаунт существует, на почту придёт код для сброса пароля.");
    } else {
      authCheck(await cloud.auth.emailOtp.resetPassword({ email, otp, password }));
      setAuthMode("login");
      showNotice("Пароль обновлён. Войдите с новым паролем.");
    }
  });
}

function setAuthMode(mode) {
  state.authMode = mode;
  render();
  view.querySelector("#account-form input:not([type='hidden'])")?.focus({ preventScroll: true });
}

async function readSession() {
  const data = authCheck(await cloud.auth.getSession());
  return data?.session ? data.user : null;
}

async function useSession(user) {
  const changed = userId() !== (user?.id ?? null);
  if (changed) {
    ++revision;
    if (modal.open) modal.close();
    state.journal = emptyJournal();
    state.cloudReady = false;
    state.authMode = "login";
  }
  state.session = user ? { user } : null;
  if (changed) {
    state.loading = true;
    render();
  }
  return refresh({ force: changed || state.loading, quiet: !changed });
}

async function syncSession() {
  if (!cloud || busy) return;
  const request = revision;
  try {
    const user = await readSession();
    if (!busy && request === revision) await useSession(user);
  } catch {
    if (request !== revision || busy) return;
    state.loading = false;
    if (userId()) state.connectionFailed = true;
    else await refresh({ force: true, quiet: true });
    renderStatus();
  }
}

async function accountAction(button, task, success) {
  if (busy) return;
  busy = true;
  ++revision;
  button.disabled = true;
  try {
    await task();
    if (success) showNotice(success);
  } catch (error) {
    showNotice(errorText(error));
  } finally {
    busy = false;
    button.disabled = false;
  }
}

const actions = {
  "previous-month": () => changeMonth(-1),
  "next-month": () => changeMonth(1),
  today: () => selectDay(dateKey(), '[data-action="today"]'),
  "select-day": (button) => selectDay(button.dataset.date, `[data-date="${button.dataset.date}"]`),
  "add-entry": (trigger) => openEditor("entries", null, { trigger }),
  "add-rule": (trigger) => openEditor("rules", null, { trigger }),
  "edit-entry": (trigger) => {
    const entry = state.journal.entries.find((row) => row.id === trigger.dataset.id);
    if (entry) openEditor("entries", entry, { trigger });
  },
  "edit-rule": (trigger) => {
    const rule = state.journal.rules.find((row) => row.id === trigger.dataset.id);
    if (rule) openEditor("rules", rule, { trigger });
  },
  "pay-rule": (trigger) => {
    const rule = stateForView(state).planned.find((row) => row.id === trigger.dataset.id);
    if (rule && !rule.payment) openEditor("entries", rule, { payment: true, trigger });
  },
  close: () => modal.close(),
  "confirm-remove": showRemoval,
  "back-to-edit": backToEditor,
  "auth-login": () => setAuthMode("login"),
  "auth-register": () => setAuthMode("register"),
  "auth-reset": () => setAuthMode("reset"),
  "auth-request-verification": () => setAuthMode("request-verification"),
  refresh: async () => { if (await refresh({ force: true })) showNotice("Журнал обновлён."); },
  logout: (button) => accountAction(button, async () => {
    authCheck(await cloud.auth.signOut());
    state.authEmail = "";
    await useSession(null);
    sessionChannel?.postMessage("update");
  }, "Вы вышли из аккаунта."),
  "import-local": (button) => accountAction(button, async () => {
    const owner = userId();
    if (owner) await importLocal(owner);
    if (owner === userId()) await refresh({ force: true });
  }, "Локальные записи перенесены."),
};

document.addEventListener("click", (event) => {
  const control = event.target.closest("[data-action]");
  if (control && !busy) void actions[control.dataset.action]?.(control);
});
document.addEventListener("submit", (event) => {
  const form = event.target;
  if (!['record-form', 'remove-form', 'account-form'].includes(form.id)) return;
  event.preventDefault();
  if (form.id === "record-form") void submitRecord(form);
  else if (form.id === "remove-form") void submitRemoval(form);
  else void submitAuth(form);
});
modal.addEventListener("change", (event) => {
  if (event.target.name !== "kind") return;
  const form = event.target.form;
  form.elements.category.innerHTML = categoryOptions(event.target.value, "Другое");
  form.elements.title.placeholder = event.target.value === "income" ? "Зарплата" : "Покупки или аренда";
});
modal.addEventListener("cancel", (event) => { if (busy) event.preventDefault(); });
modal.addEventListener("close", () => {
  const trigger = editor?.trigger;
  editor = null;
  if (trigger?.isConnected) trigger.focus();
  else view.focus({ preventScroll: true });
});
window.addEventListener("hashchange", () => route(true));
window.addEventListener("storage", () => { if (!userId() && !state.loading) void refresh({ quiet: true }); });
window.addEventListener("online", () => { void syncSession(); });
document.addEventListener("visibilitychange", () => {
  if (!document.hidden) {
    lastActivity = Date.now();
    void syncSession();
  }
});
document.addEventListener("pointerdown", () => { lastActivity = Date.now(); });
document.addEventListener("keydown", () => { lastActivity = Date.now(); });
sessionChannel?.addEventListener("message", () => { void syncSession(); });

route();
if (cloud) {
  void syncSession();
  setInterval(() => {
    if (!document.hidden && userId() && Date.now() - lastActivity < 180000) void syncSession();
  }, 30000);
} else void refresh({ force: true });
