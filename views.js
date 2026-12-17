import { categories, dateKey, dayLabel, money, monthDays, monthLabel, monthWeeks, schedule, totals } from "./model.js";

export const pages = { overview: "Обзор", calendar: "Календарь", recurring: "Постоянные расходы", account: "Аккаунт" };
export const icon = (name) => `<svg aria-hidden="true"><use href="#i-${name}"/></svg>`;
export const escapeHtml = (value) => String(value ?? "").replace(/[&<>"']/g, (character) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[character]);
const action = (name, label, glyph, variant = "subtle") => `<button type="button" class="button ${variant}" data-action="${name}">${glyph ? icon(glyph) : ""}${label}</button>`;
const link = (page, label) => `<a class="section-link" href="#${page}">${label}${icon("arrow")}</a>`;
const signed = (entry) => `${entry.kind === "income" ? "+" : "−"}${money(entry.amount_cents)}`;
const operationWord = new Intl.PluralRules("ru-RU");
const countLabel = (count) => `${count} ${{ one: "операция", few: "операции", many: "операций", other: "операции" }[operationWord.select(count)]}`;

export function pageHead(title, subtitle, actions = "") {
  return `<div class="page-head"><div><h1>${title}</h1>${subtitle ? `<p class="capitalize">${subtitle}</p>` : ""}</div>${actions ? `<div class="page-actions">${actions}</div>` : ""}</div>`;
}

function monthControl(month) {
  return `<div class="month-control" aria-label="Месяц">
    <button class="icon-button" type="button" data-action="previous-month" aria-label="Предыдущий месяц" ${month === "1900-01" ? "disabled" : ""}>${icon("left")}</button>
    <span class="month-name capitalize" aria-live="polite">${monthLabel(month)}</span>
    <button class="icon-button" type="button" data-action="next-month" aria-label="Следующий месяц" ${month === "2200-12" ? "disabled" : ""}>${icon("right")}</button>
  </div>`;
}

function empty(glyph, title, description, button = "") {
  return `<div class="empty"><span class="empty-icon">${icon(glyph)}</span><strong>${title}</strong>${description ? `<p>${description}</p>` : ""}${button}</div>`;
}

function legend(planned = false) {
  return `<div class="legend"><span><i class="legend-mark"></i>Доходы</span><span><i class="legend-mark expense"></i>Расходы</span>${planned ? '<span><i class="legend-mark planned"></i>Платежи по плану</span>' : ""}</div>`;
}

function metric(label, amount, kind) {
  return `<div class="metric"><span class="row-icon ${kind}">${icon(kind === "income" ? "in" : "out")}</span><div><small>${label}</small><strong class="money">${money(amount)}</strong></div></div>`;
}

function entryList(entries, withDates = false) {
  return `<ul class="transaction-list">${entries.map((entry) => `<li>
    <button class="entry-row" type="button" data-action="edit-entry" data-id="${escapeHtml(entry.id)}">
      <span class="row-icon ${entry.kind}">${icon(entry.kind === "income" ? "in" : "out")}</span>
      <span class="entry-copy"><strong>${escapeHtml(entry.title)}</strong><small>${escapeHtml(entry.category)}${withDates ? ` · ${dayLabel(entry.happened_on)}` : ""}${entry.rule_id ? " · Постоянный расход" : ""}</small></span>
      <span class="money">${signed(entry)}</span>
    </button></li>`).join("")}</ul>`;
}

function ruleRow(rule, mode) {
  const payment = rule.payment;
  const full = mode === "full";
  const inline = mode === "day";
  const id = escapeHtml(rule.id);
  const mark = `<button type="button" class="button subtle small-button" data-action="pay-rule" data-id="${id}">${icon("check")}Оплатил</button>`;
  const edit = `<button type="button" class="icon-button subtle" data-action="edit-rule" data-id="${id}" aria-label="Изменить ${escapeHtml(rule.title)}">${icon("edit")}</button>`;
  const info = rule.due ? `${dayLabel(rule.due)} · ` : "";
  return `<li class="rule-row">${inline ? "" : `<span class="row-icon">${icon("repeat")}</span>`}
    <span class="entry-copy"><strong>${escapeHtml(rule.title)}</strong><small>${info}${escapeHtml(rule.category)}${!rule.due ? ` · с ${dayLabel(rule.starts_on)} ${rule.starts_on.slice(0, 4)}` : ""}</small></span>
    <span class="money">${money(payment?.amount_cents ?? rule.amount_cents)}</span>
    ${full || inline ? `<span class="rule-actions">${payment ? `<span class="paid-label">${icon("check")}Оплачен</span>` : rule.due ? mark : ""}${full ? edit : ""}</span>` : ""}
  </li>`;
}

export function overviewView(state) {
  const { month, monthEntries, planned } = state;
  const sum = totals(monthEntries);
  const weeks = monthWeeks(month, monthEntries);
  const upper = Math.max(1, ...weeks.flatMap((week) => [week.income, week.expense]));
  const chart = weeks.map((week) => `<div class="chart-week"><div class="bar-group" title="${week.label} · Доходы ${money(week.income)} · Расходы ${money(week.expense)}"><span style="height:${100 * week.income / upper}%"></span><span class="expense" style="height:${100 * week.expense / upper}%"></span></div><small>${week.label}</small></div>`).join("");
  const unpaid = planned.filter((rule) => !rule.payment);
  return `${pageHead("Обзор", "Доходы и расходы за месяц", monthControl(month) + action("add-entry", "Добавить операцию", "plus", "primary"))}
    <div class="overview-grid">
      <section class="panel net-panel" aria-label="Итоги месяца">
        <div class="net-label">${icon("mark")}Баланс за месяц</div><strong class="money net-value">${money(sum.income - sum.expense)}</strong>
        <div class="totals">${metric("Доходы", sum.income, "income")}${metric("Расходы", sum.expense, "expense")}</div>
      </section>
      <section class="panel chart-panel"><div class="panel-head"><div><h2>Движение денег</h2><p>По неделям месяца</p></div></div>
        <div class="chart" role="img" aria-label="${weeks.map((week) => `${week.label}, доходы ${money(week.income)}, расходы ${money(week.expense)}`).join("; ")}" style="--weeks:${weeks.length}">${chart}</div>${legend()}
      </section>
    </div>
    <section class="panel activity-panel"><div class="panel-head"><h2>Последние операции</h2>${link("calendar", "Календарь")}</div>
      ${monthEntries.length ? entryList(monthEntries.slice(0, 5), true) : empty("overview", "В этом месяце пока нет операций", "Добавьте первый доход или расход.")}
    </section>
    <section class="panel upcoming-panel"><div class="panel-head"><h2>Постоянные расходы</h2>${link("recurring", "Все платежи")}</div>
      ${unpaid.length ? `<ul class="rule-list">${unpaid.slice(0, 3).map((rule) => ruleRow(rule, "summary")).join("")}</ul>` : empty("repeat", state.journal.rules.length ? "На этот месяц нет неоплаченных платежей" : "Пока нет постоянных расходов", state.journal.rules.length ? "" : "Добавьте аренду, подписки или другие ежемесячные платежи.")}
    </section>`;
}

export function calendarView(state) {
  const { month, day, planned, monthEntries } = state;
  const today = dateKey();
  const entriesByDay = new Map();
  for (const entry of monthEntries) {
    if (!entriesByDay.has(entry.happened_on)) entriesByDay.set(entry.happened_on, []);
    entriesByDay.get(entry.happened_on).push(entry);
  }
  const dueDays = new Set(planned.filter((rule) => !rule.payment).map((rule) => rule.due));
  const cells = monthDays(month).map((key) => {
    const entries = entriesByDay.get(key) || [];
    const markers = [entries.some((entry) => entry.kind === "income") && "income", entries.some((entry) => entry.kind === "expense") && "expense", dueDays.has(key) && "planned"].filter(Boolean);
    const markerLabels = { income: "есть доходы", expense: "есть расходы", planned: "есть платежи по плану" };
    const aria = [dayLabel(key, true), ...markers.map((marker) => markerLabels[marker])].join(", ");
    return `<button class="calendar-day${key.startsWith(month) ? "" : " outside"}" type="button" data-action="select-day" data-date="${key}" aria-label="${aria}" aria-pressed="${key === day}" ${key === today ? 'aria-current="date"' : ""} ${key < "1900-01-01" || key > "2200-12-31" ? "disabled" : ""}>
      <span>${Number(key.slice(8))}</span><span class="markers" aria-hidden="true">${markers.map((marker) => `<i class="legend-mark ${marker}"></i>`).join("")}</span></button>`;
  }).join("");
  const entries = entriesByDay.get(day) || [];
  const dayPlans = planned.filter((rule) => rule.due === day && !rule.payment);
  return `${pageHead("Календарь", "Операции и платежи по дням", monthControl(month) + action("today", "Сегодня"))}
    <div class="calendar-layout">
      <section class="panel calendar-panel" aria-label="Календарь за месяц"><div class="panel-head"><h2 class="capitalize">${monthLabel(month)}</h2></div>
        <div class="calendar-grid">${["Пн", "Вт", "Ср", "Чт", "Пт", "Сб", "Вс"].map((weekday) => `<span class="weekday" aria-hidden="true">${weekday}</span>`).join("")}${cells}</div>${legend(true)}
      </section>
      <section class="panel day-panel" aria-label="Операции выбранного дня"><div class="panel-head"><div><h2 class="capitalize">${dayLabel(day, true)}</h2><p>${countLabel(entries.length)}</p></div></div>
        <div class="day-add">${action("add-entry", "Добавить операцию", "plus", "primary")}</div>
        ${entries.length ? entryList(entries) : empty("calendar", "В этот день нет операций", "")}
        ${dayPlans.length ? `<div class="day-plan"><h3>По плану</h3><ul class="rule-list">${dayPlans.map((rule) => ruleRow(rule, "day")).join("")}</ul></div>` : ""}
      </section>
    </div>`;
}

export function recurringView(state) {
  const { month, planned, journal } = state;
  const amountPaid = planned.reduce((sum, rule) => sum + (rule.payment?.amount_cents ?? 0), 0);
  const amountUnpaid = planned.reduce((sum, rule) => sum + (rule.payment ? 0 : rule.amount_cents), 0);
  const scheduled = new Set(planned.map((rule) => rule.id));
  const future = journal.rules.filter((rule) => !scheduled.has(rule.id)).sort((first, second) => first.starts_on.localeCompare(second.starts_on));
  return `${pageHead("Постоянные расходы", "Ежемесячные платежи", monthControl(month) + action("add-rule", "Добавить расход", "plus", "primary"))}
    <section class="panel summary-strip" aria-label="Итоги платежей за месяц">
      <div><small>Всего за месяц</small><strong class="money">${money(amountPaid + amountUnpaid)}</strong></div>
      <div><small>Оплачено</small><strong class="money">${money(amountPaid)}</strong></div>
      <div><small>Осталось</small><strong class="money">${money(amountUnpaid)}</strong></div>
    </section>
    <section class="panel recurring-panel"><div class="panel-head"><div><h2 class="capitalize">${monthLabel(month)}</h2><p>Отметьте оплату, чтобы добавить расход в календарь.</p></div></div>
      ${planned.length ? `<ul class="rule-list">${planned.map((rule) => ruleRow(rule, "full")).join("")}</ul>` : empty("repeat", "В этом месяце нет платежей", "")}
      ${future.length ? `<div class="day-plan"><h3>Начнутся позже</h3><ul class="rule-list">${future.map((rule) => ruleRow(rule, "full")).join("")}</ul></div>` : ""}
    </section>`;
}

export function accountView(state) {
  const { session, authMode, authEmail, cloud, cloudConfigured, connectionFailed, localCount } = state;
  const heading = pageHead("Аккаунт", "Синхронизация между телефоном и компьютером");
  if (!cloud) return `${heading}<section class="panel account-panel"><h2>Локальный режим</h2><p class="muted">${cloudConfigured ? "Облачный сервис недоступен. Обновите страницу, чтобы попробовать снова." : "Облачная синхронизация ещё не подключена. Записи хранятся в этом браузере."}</p></section>`;

  if (session) {
    return `${heading}<section class="panel account-panel"><h2>Вы вошли в аккаунт</h2><p>${escapeHtml(session.user.email)}</p>
      <p class="muted">${connectionFailed ? "Не удалось обновить журнал. Проверьте соединение и повторите попытку." : "Откройте этот сайт на другом устройстве и войдите с той же почтой."}</p>
      <div class="account-actions">${action("refresh", "Обновить записи", "refresh")}${action("logout", "Выйти")}</div></section>
      ${localCount ? `<section class="panel account-panel"><h2>Записи этого браузера</h2><p class="muted">Перенесите локальные операции и постоянные расходы в этот аккаунт.</p>${action("import-local", "Перенести записи", "in")}</section>` : ""}`;
  }

  const modes = { login: ["Вход", "Войти"], register: ["Регистрация", "Создать аккаунт"], verify: ["Подтверждение почты", "Подтвердить"], "request-verification": ["Код подтверждения", "Отправить код"], reset: ["Восстановление пароля", "Отправить код"], "new-password": ["Новый пароль", "Сохранить пароль"] };
  const mode = authMode;
  const needsOtp = mode === "verify" || mode === "new-password";
  const needsPassword = ["login", "register", "new-password"].includes(mode);
  return `${heading}<section class="panel account-panel"><h2>${modes[mode][0]}</h2>
    ${["login", "register"].includes(mode) ? `<div class="account-tabs" aria-label="Вход и регистрация"><button type="button" data-action="auth-login" aria-pressed="${mode === "login"}">Вход</button><button type="button" data-action="auth-register" aria-pressed="${mode === "register"}">Регистрация</button></div>` : ""}
    <form id="account-form" data-mode="${mode}">
      ${needsOtp ? `<p class="muted">Код отправлен на ${escapeHtml(authEmail)}.</p><label class="field">Код из письма<input name="otp" inputmode="numeric" autocomplete="one-time-code" pattern="[0-9]{6}" maxlength="6" required></label>` : `<label class="field">Электронная почта<input name="email" type="email" autocomplete="email" placeholder="mail@example.com" value="${escapeHtml(authEmail)}" required></label>`}
      ${needsPassword ? `<label class="field">${mode === "new-password" ? "Новый пароль" : "Пароль"}<input name="password" type="password" autocomplete="${mode === "login" ? "current-password" : "new-password"}" ${mode === "login" ? "" : 'minlength="8"'} required></label>` : ""}
      <p class="form-error" role="status"></p><div class="account-actions"><button class="button primary" type="submit">${modes[mode][1]}</button>
      ${mode === "login" ? action("auth-reset", "Забыли пароль?") + action("auth-request-verification", "Подтвердить почту") : ""}
      ${mode === "verify" ? action("auth-request-verification", "Новый код") : ""}
      ${mode === "new-password" ? action("auth-reset", "Новый код") : ""}
      ${!["login", "register"].includes(mode) ? action("auth-login", "Назад ко входу") : ""}</div>
    </form></section>`;
}

export function categoryOptions(kind, selected) {
  return categories[kind].map((category) => `<option${category === selected ? " selected" : ""}>${category}</option>`).join("");
}

export function entryForm({ entry, rule, day, month }) {
  const kind = entry?.kind ?? "expense";
  const fixed = Boolean(rule || entry?.rule_id);
  const title = rule ? "Отметить оплату" : entry ? "Изменить операцию" : "Добавить операцию";
  return `<h2 id="modal-title">${title}</h2><form id="record-form" data-collection="entries">
    ${fixed ? '<input type="hidden" name="kind" value="expense">' : `<fieldset class="kind-field" aria-label="Тип операции">
      <label>${icon("out")}Расход<input type="radio" name="kind" value="expense" ${kind === "expense" ? "checked" : ""}></label>
      <label>${icon("in")}Доход<input type="radio" name="kind" value="income" ${kind === "income" ? "checked" : ""}></label></fieldset>`}
    ${rule ? `<p class="form-hint capitalize">Платёж за ${monthLabel(month)}</p>` : ""}
    ${commonFields({ record: entry ?? rule, kind, dateName: "happened_on", dateLabel: rule ? "Дата оплаты" : "Дата", date: entry?.happened_on ?? day })}
    <label class="field">Заметка<textarea name="note" rows="2" maxlength="240" placeholder="Необязательно">${escapeHtml(entry?.note)}</textarea></label>
    ${formFooter(entry)}
  </form>`;
}

export function ruleForm(rule, day) {
  return `<h2 id="modal-title">${rule ? "Изменить постоянный расход" : "Добавить постоянный расход"}</h2><form id="record-form" data-collection="rules">
    ${commonFields({ record: rule, kind: "expense", dateName: "starts_on", dateLabel: "Дата первого платежа", date: rule?.starts_on ?? day })}
    <p class="form-hint">Платёж повторяется в этот день каждого месяца. Для короткого месяца используется его последний день.</p>
    ${formFooter(rule)}
  </form>`;
}

function commonFields({ record, kind, dateName, dateLabel, date }) {
  return `<label class="field">Название<input name="title" maxlength="80" value="${escapeHtml(record?.title)}" placeholder="${kind === "income" ? "Зарплата" : "Покупки или аренда"}" required></label>
    <div class="form-grid"><label class="field">Сумма, ₽<input name="amount" inputmode="decimal" maxlength="18" value="${record ? String(record.amount_cents / 100).replace(".", ",") : ""}" placeholder="0,00" required></label>
    <label class="field">${dateLabel}<input name="${dateName}" type="date" value="${date}" min="1900-01-01" max="2200-12-31" required></label></div>
    <label class="field">Категория<select name="category">${categoryOptions(kind, record?.category ?? "Другое")}</select></label>`;
}

function formFooter(existing) {
  return `<p class="form-error" role="alert"></p><div class="dialog-actions">${existing ? action("confirm-remove", "Удалить", "", "remove subtle") : ""}${action("close", "Отмена")}<button type="submit" class="button primary">Сохранить</button></div>`;
}

export function stateForView(state) {
  const { month, journal } = state;
  const monthEntries = journal.entries.filter((entry) => entry.happened_on.startsWith(month)).sort((first, second) => second.happened_on.localeCompare(first.happened_on) || second.created_at.localeCompare(first.created_at));
  return { ...state, monthEntries, planned: schedule(journal.rules, journal.entries, month) };
}
