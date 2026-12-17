export const categories = {
  expense: ["Продукты", "Кафе", "Транспорт", "Дом", "Подписки", "Здоровье", "Покупки", "Развлечения", "Другое"],
  income: ["Зарплата", "Подработка", "Подарок", "Возврат", "Другое"],
};

const pad = (value) => String(value).padStart(2, "0");
const moneyFormat = new Intl.NumberFormat("ru-RU", { style: "currency", currency: "RUB", minimumFractionDigits: 0, maximumFractionDigits: 2 });
const monthFormat = new Intl.DateTimeFormat("ru-RU", { month: "long", year: "numeric" });
const dayFormat = new Intl.DateTimeFormat("ru-RU", { day: "numeric", month: "long" });
const fullDateFormat = new Intl.DateTimeFormat("ru-RU", { weekday: "long", day: "numeric", month: "long" });

export function dateKey(date = new Date()) {
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

export function dateFrom(key) {
  return new Date(`${key}T12:00:00`);
}

export function validDate(key) {
  return /^\d{4}-\d{2}-\d{2}$/.test(key) && key >= "1900-01-01" && key <= "2200-12-31" && dateKey(dateFrom(key)) === key;
}

export function shiftMonth(key, offset) {
  const date = dateFrom(`${key.slice(0, 7)}-01`);
  date.setMonth(date.getMonth() + offset);
  return dateKey(date).slice(0, 7);
}

export function daysInMonth(month) {
  const next = dateFrom(`${shiftMonth(month, 1)}-01`);
  next.setDate(0);
  return next.getDate();
}

export function monthLabel(month) {
  return monthFormat.format(dateFrom(`${month}-01`)).replace(/\s+г\.$/, "");
}

export function dayLabel(key, withWeekday = false) {
  return (withWeekday ? fullDateFormat : dayFormat).format(dateFrom(key));
}

export function money(cents) {
  return moneyFormat.format(cents / 100);
}

export function parseAmount(input) {
  const parts = String(input).trim().replace(/\s/g, "").match(/^(\d{1,9})(?:[,.](\d{1,2}))?$/);
  if (!parts) return null;
  const amount = Number(parts[1]) * 100 + Number((parts[2] || "").padEnd(2, "0"));
  return amount || null;
}

export function totals(entries) {
  return entries.reduce((sum, entry) => {
    sum[entry.kind] += entry.amount_cents;
    return sum;
  }, { income: 0, expense: 0 });
}

export function schedule(rules, entries, month) {
  const paid = new Map(entries.filter((entry) => entry.rule_id && entry.planned_month === `${month}-01`).map((entry) => [entry.rule_id, entry]));
  return rules.filter((rule) => rule.starts_on.slice(0, 7) <= month || paid.has(rule.id)).map((rule) => ({
    ...rule,
    due: `${month}-${pad(Math.min(Number(rule.starts_on.slice(8)), daysInMonth(month)))}`,
    payment: paid.get(rule.id),
  })).sort((first, second) => first.due.localeCompare(second.due) || first.title.localeCompare(second.title, "ru"));
}

export function monthDays(month) {
  const start = dateFrom(`${month}-01`);
  const offset = (start.getDay() + 6) % 7;
  const cellCount = Math.ceil((offset + daysInMonth(month)) / 7) * 7;
  start.setDate(1 - offset);
  return Array.from({ length: cellCount }, (_, index) => {
    const date = new Date(start);
    date.setDate(start.getDate() + index);
    return dateKey(date);
  });
}

export function monthWeeks(month, entries) {
  const weeks = [];
  const days = monthDays(month);
  for (let index = 0; index < days.length; index += 7) {
    const week = days.slice(index, index + 7).filter((key) => key.startsWith(month));
    const first = week[0];
    const last = week.at(-1);
    const label = first === last ? String(Number(first.slice(8))) : `${Number(first.slice(8))}–${Number(last.slice(8))}`;
    weeks.push({ label, ...totals(entries.filter((entry) => entry.happened_on >= first && entry.happened_on <= last)) });
  }
  return weeks;
}
