'use strict';

let recurringDraft = null;
let recurringPreview = null;
let recurringError = '';
let recurringCancellation = null;
let recurringListScroll = 0;
let recurringListItem = '';

function occursOn(series, date) {
  return date >= series.first && (!series.last || date <= series.last)
    && recurringWeekdays(series).includes(day(date).getUTCDay());
}

function bookingsOn(date, rules = recurringBookings) {
  return [
    ...bookings.filter(booking => booking.date === date),
    ...rules.filter(series => occursOn(series, date)).flatMap(series => {
      const exception = series.exceptions[date];
      if (exception === 'skipped') return [];
      return [{
        id: `${series.id}-${date}`, seriesId: series.id, date, name: series.name, phone: series.phone,
        start: series.start, end: series.end, quantity: series.quantity,
        status: exception === 'cancelled' ? 'cancelled' : 'confirmed',
        courts: series.courts[date] ?? [],
      }];
    }),
  ];
}

function splitSeries(source, pivot) {
  return recurringBookings.flatMap(series => series.id !== source?.id ? [series]
    : pivot > series.first ? [{ ...series, last: shiftDay(pivot, -1) }] : []);
}

function checkRecurring(draft, source, pivot) {
  const rules = splitSeries(source, pivot);
  // All series are weekly. Past the last boundary and exception, one week
  // represents every remaining week of an open-ended series.
  const boundaries = [
    draft.first, ...Object.keys(draft.exceptions), ...bookings.map(booking => booking.date),
    ...rules.flatMap(series => [series.first, series.last, ...Object.keys(series.exceptions)])
      .filter(Boolean),
  ];
  const last = draft.last || shiftDay(boundaries.reduce((latest, value) => value > latest ? value : latest), 7);
  const skipped = [];
  let accepted = 0;
  let ongoingConflict = false;
  for (const date of recurringDates(draft, last)) {
    if (draft.exceptions[date]) continue;
    const active = bookingsOn(date, rules).filter(isActiveBooking);
    const free = Math.min(...hours.filter(hour => hour >= draft.start && hour < draft.end)
      .map(hour => courtNumbers.length - active.filter(item => item.start <= hour && item.end > hour)
        .reduce((total, item) => total + item.quantity, 0)));
    if (free >= draft.quantity) accepted++;
    else {
      if (!draft.last && shiftDay(date, 7) > last) ongoingConflict = true;
      const crowded = hours.filter(hour => hour >= draft.start && hour < draft.end
        && courtNumbers.length - active.filter(item => item.start <= hour && item.end > hour)
          .reduce((total, item) => total + item.quantity, 0) < draft.quantity);
      skipped.push({ date, free, end: crowded.at(-1) + 1, start: crowded[0] });
    }
  }
  const error = ongoingConflict ? '有持續性的容量衝突，請調整星期、時段、面數或設定結束日。'
    : !accepted ? '這段期間沒有可成立的場次，請調整日期、星期、時段或面數。' : '';
  return { rules, skipped, error };
}

function bookingHasNotStarted(booking) {
  return Date.now() < Date.parse(`${booking.date}T${time(booking.start)}:00+08:00`);
}

function recurringActions(booking) {
  if (!booking.seriesId || booking.status !== 'confirmed' || !bookingHasNotStarted(booking)) return '';
  return `<div class="record-actions">
    <button type="button" class="action secondary" data-recurring-cancel="${booking.seriesId}" data-occurrence="${booking.date}">取消這一次</button>
    <button type="button" class="action secondary" data-recurring-edit="${booking.seriesId}" data-occurrence="${booking.date}">修改這次及之後</button>
  </div>`;
}

function openRecurringEditor(series, pivot) {
  recurringCancellation = null;
  recurringPreview = null;
  recurringError = '';
  recurringDraft = {
    sourceId: series?.id, pivot, name: series?.name ?? '', phone: series?.phone ?? '', first: pivot ?? shiftDay(todayInTaipei(), 1),
    weekdays: series ? recurringWeekdays(series) : [day(shiftDay(todayInTaipei(), 1)).getUTCDay()],
    last: series?.last ?? '', start: series?.start ?? opening, end: series?.end ?? opening + 1,
    quantity: series?.quantity ?? 1,
  };
  if (series && !routeName().startsWith('owner-recurring')) openRecurringView(series.id, pivot);
  else {
    render('#recurring-name');
    window.scrollTo(0, 0);
  }
}

function recurringWeekdays(series) {
  return series.weekdays ?? [day(series.first).getUTCDay()];
}

const weekdayOptions = [1, 2, 3, 4, 5, 6, 0];
const weekdayNames = ['日', '一', '二', '三', '四', '五', '六'];

function recurringDates(series, last) {
  if (!series.first || !recurringWeekdays(series).length) return [];
  const dates = [];
  for (let date = series.first; date <= last; date = shiftDay(date, 1)) {
    if (occursOn(series, date)) dates.push(date);
  }
  return dates;
}

function firstRecurringDate(series) {
  return series.first ? recurringDates(series, shiftDay(series.first, 6))[0] : undefined;
}

function recurringWeekdayLabel(series) {
  return `每週${recurringWeekdays(series).map(index => weekdayNames[index]).join('、')}`;
}

function recurringTitle(series) {
  return `${recurringWeekdayLabel(series)} ${span(Number(series.start), Number(series.end))} · ${series.quantity} 面`;
}

function recurringSummary(series) {
  const first = firstRecurringDate(series);
  if (!first || Number(series.start) >= Number(series.end)) return '<p>選好日期、星期和時段後顯示借場摘要。</p>';
  return `<strong>${recurringTitle(series)}</strong>
    <p>${series.showRange ? `${series.last ? '預覽期間' : '預覽前 8 週'} · ${shortDate(first)}–${shortDate(series.showRange)}` : `首場 ${first}（${dayFormat.format(day(first))}）`}</p>
    <p>${series.last ? `保留至 ${series.last}` : '持續保留至手動停止'}</p>`;
}

function readRecurringForm(form) {
  const fields = new FormData(form);
  return { ...recurringDraft, ...Object.fromEntries(fields), weekdays: fields.getAll('weekdays').map(Number) };
}

function renderRecurringEditor() {
  const draft = recurringDraft;
  const select = (name, values, selected, label) =>
    `<select id="recurring-${name}" name="${name}">${values.map(value =>
      `<option value="${value}"${Number(selected) === value ? ' selected' : ''}>${label(value)}</option>`).join('')}</select>`;
  return `<section class="panel recurring-screen" aria-label="球團借場表單">
    <button type="button" class="owner-back" data-recurring-back>${draft.sourceId ? '回借場場次' : '球團固定借場'}</button>
    <h1>${draft.sourceId ? '修改這次及之後' : '新增固定借場'}</h1>
    ${draft.pivot ? `<p class="muted small">從 ${dateLabel(draft.pivot)} 起調整原有安排。</p>` : ''}
    <form id="recurring-form" class="recurring-form">
      <div class="recurring-card recurring-form">
        <h2>球團資料</h2>
        <label>球團名稱<input id="recurring-name" name="name" required value="${escapeHtml(draft.name)}"></label>
        <label>聯絡人電話（選填）<input name="phone" type="tel" autocomplete="tel" value="${escapeHtml(draft.phone)}"></label>
      </div>
      <div class="recurring-card recurring-form">
        <h2>借場安排</h2>
        <label>開始日<input name="first" type="date" min="${draft.pivot ?? todayInTaipei()}" required value="${escapeHtml(draft.first)}"></label>
        <fieldset class="recurring-weekdays">
          <legend>每週借場星期</legend>
          <div>${weekdayOptions.map(index => `<label>
            <input type="checkbox" name="weekdays" value="${index}" aria-label="週${weekdayNames[index]}"${draft.weekdays.includes(index) ? ' checked' : ''}>
            <span aria-hidden="true">${weekdayNames[index]}</span>
          </label>`).join('')}</div>
        </fieldset>
        <div class="recurring-fields">
          <label>開始時間${select('start', hours, draft.start, time)}</label>
          <label>結束時間${select('end', hours.map(hour => hour + 1), draft.end, time)}</label>
          <label>場地面數${select('quantity', courtNumbers, draft.quantity, value => `${value} 面`)}</label>
          <label>結束日（選填）<input name="last" type="date" value="${escapeHtml(draft.last)}"></label>
        </div>
        <div class="recurring-summary" id="recurring-summary">${recurringSummary(draft)}</div>
      </div>
      ${recurringError ? `<p class="booking-alert" role="alert">${recurringError}</p>` : ''}
      <button type="submit" class="action recurring-submit">預覽場次</button>
    </form>
  </section>`;
}

function renderRecurringPreview() {
  const draft = recurringDraft;
  const { dates, last, skipped, error, released } = recurringPreview;
  const conflictsByDate = new Map(skipped.map(item => [item.date, item]));
  const validCount = dates.filter(date => !conflictsByDate.has(date)).length;
  const rows = (items, renderRow) => `<ul class="recurring-rows">${items.map(renderRow).join('')}</ul>`;
  const occurrence = date => `<li><strong>${shortDate(date)}</strong><span>${conflictsByDate.has(date) ? '有衝突' :
    `${span(Number(draft.start), Number(draft.end))} · ${draft.quantity} 面`}</span></li>`;
  return `<section class="panel recurring-screen" id="recurring-preview" tabindex="-1">
    <button type="button" class="owner-back" data-recurring-return>返回修改</button>
    <h1>場次與衝突預覽</h1>
    <div class="recurring-summary recurring-summary-dark">${recurringSummary({ ...draft, showRange: last })}</div>
    <section class="recurring-card">
      <h2>${draft.last ? '預計場次' : '前 8 週場次'}</h2>
      <p class="muted small">可成立 ${validCount} 場 · ${dates.length - validCount} 場有衝突</p>
      ${rows(dates.slice(0, 2), occurrence)}
      ${dates.length > 2 ? `<details><summary>顯示全部 ${dates.length} 場</summary>${rows(dates.slice(2), occurrence)}</details>` : ''}
    </section>
    ${released.length ? `<section class="recurring-card">
      <h2>將釋出的原場次</h2>
      ${rows(released.slice(0, 2), date => `<li><strong>${shortDate(date)}</strong></li>`)}
      ${released.length > 2 ? `<details><summary>顯示其餘 ${released.length - 2} 場</summary>${rows(released.slice(2), date => `<li><strong>${shortDate(date)}</strong></li>`)}</details>` : ''}
      ${!draft.sourceLast ? '<p class="small muted">預覽期間後的原週期也會被取代。</p>' : ''}
    </section>` : ''}
    ${skipped.length ? `<section class="recurring-card recurring-warning">
      <h2>${skipped.length} 個衝突日期</h2>
      <p class="small">這些日期將略過，其餘場次照常保留。</p>
      ${rows(skipped, item => `<li><strong>${shortDate(item.date)}${item.date > last ? ` · ${item.date.slice(0, 4)}` : ''}</strong>
        <span>${span(item.start, item.end)} · 剩 ${item.free} 面${item.date > last ? '<small>在 8 週預覽範圍之外</small>' : ''}</span></li>`)}
    </section>` : ''}
    ${error ? `<p class="booking-alert" role="alert">${error}</p>` : ''}
    <form id="recurring-form" data-preview>
      <button type="submit" class="action recurring-submit"${error ? ' disabled' : ''}>${skipped.length ? '略過衝突日期並儲存' : '儲存固定借場'}</button>
    </form>
  </section>`;
}

function nextRecurringDate(series) {
  const current = todayInTaipei();
  let date = series.first > current ? series.first : current;
  while (!series.last || date <= series.last) {
    if (occursOn(series, date) && !series.exceptions[date] && bookingHasNotStarted({ date, start: series.start })) return date;
    date = shiftDay(date, 1);
  }
  return null;
}

function recurringDetailHash(id, date) {
  return `owner-recurring?series=${encodeURIComponent(id)}${date ? `&date=${encodeURIComponent(date)}` : ''}`;
}

function recurringLocation(hash = location.hash) {
  return new URLSearchParams(hash.split('?')[1]);
}

function openRecurringView(id, date) {
  const target = recurringDetailHash(id, date);
  if (location.hash === `#${target}`) render();
  else location.hash = target;
}

function renderRecurringList() {
  const items = recurringBookings.slice().reverse().map(series => ({ series, next: nextRecurringDate(series) }))
    .sort((a, b) => Number(Boolean(b.next)) - Number(Boolean(a.next)));
  return `<section class="panel recurring-screen">
    <a class="owner-back" href="#owner">管理首頁</a>
    <h1 id="recurring-list-title" tabindex="-1">球團固定借場</h1>
    <button type="button" class="action recurring-submit" data-recurring-new>＋ 新增固定借場</button>
    ${items.length ? `<div class="list">${items.map(({ series, next }) => `<a class="recurring-card recurring-list-card" href="#${recurringDetailHash(series.id)}" data-recurring-list-item="${series.id}">
      <span class="record-top"><strong>${escapeHtml(series.name)}</strong><span class="status${next ? ' confirmed' : ''}">${series.stopped ? '已停止' : next ? '進行中' : '已結束'}</span></span>
      <span class="muted small">${recurringWeekdayLabel(series)}</span>
      <strong class="small">${span(series.start, series.end)} · ${series.quantity} 面</strong>
    </a>`).join('')}</div>` : '<p class="muted">還沒有固定借場</p>'}
  </section>`;
}

function renderRecurringDetail(series) {
  const next = nextRecurringDate(series);
  const upcoming = next ? recurringDates({ ...series, first: next, weekdays: recurringWeekdays(series) }, shiftDay(next, 55))
    .filter(date => !series.exceptions[date]) : [];
  const history = Object.entries(series.exceptions)
    .filter(([date]) => occursOn(series.stopped ? { ...series, last: '' } : series, date))
    .sort(([a], [b]) => a.localeCompare(b));
  const occurrence = date => `<li><div><strong>${shortDate(date)}</strong>
      <p class="small muted">${span(series.start, series.end)} · ${series.quantity} 面</p></div>
    <a class="recurring-occurrence" href="#${recurringDetailHash(series.id, date)}">查看場次<span class="sr-only"> ${dateLabel(date)}</span> ›</a></li>`;
  return `<section class="panel recurring-screen">
    <a class="owner-back" href="#owner-recurring">球團固定借場</a>
    <h1 tabindex="-1" id="recurring-detail-title">${escapeHtml(series.name)}</h1>
    <div class="recurring-summary recurring-summary-dark">
      <strong>${recurringWeekdayLabel(series)}</strong>
      <p class="recurring-detail-time">${span(series.start, series.end)} · ${series.quantity} 面</p>
      <p>首場 ${firstRecurringDate(series.stopped ? { ...series, last: '' } : series) ?? series.first}</p>
      <p>${series.stopped ? '已停止' : series.last ? `保留至 ${series.last}` : '持續保留至手動停止'}</p>
    </div>
    ${series.phone ? `<section class="recurring-card">
      <h2>聯絡人電話</h2>
      <p class="contact-record"><a href="tel:${escapeHtml(series.phone.replace(/[^+\d]/g, ''))}">${escapeHtml(series.phone)}</a></p>
    </section>` : ''}
    <section class="recurring-card">
      <h2>接下來的場次</h2>
      ${upcoming.length ? `<ul class="recurring-rows">${upcoming.slice(0, 2).map(occurrence).join('')}</ul>
        ${upcoming.length > 2 ? `<details><summary>展開近期場次</summary><ul class="recurring-rows">${upcoming.slice(2).map(occurrence).join('')}</ul></details>` : ''}`
        : '<p class="muted small">沒有後續場次。</p>'}
    </section>
    <section class="recurring-card">
      <h2>取消與略過紀錄</h2>
      ${history.length ? `<ul class="recurring-rows">${history.map(([date, reason]) => `<li><strong>${shortDate(date)}</strong>
        <span class="status ${reason === 'cancelled' ? 'rejected' : 'pending'}">${reason === 'cancelled' ? '已取消' : '已略過'}</span></li>`).join('')}</ul>`
        : '<p class="muted small">沒有取消或略過的場次。</p>'}
    </section>
    ${next ? `<button type="button" class="action secondary recurring-submit recurring-stop" data-recurring-stop="${series.id}">停止整組借場</button>` : ''}
  </section>`;
}

function renderRecurringOccurrence(series, date) {
  const booking = bookingsOn(date, [series]).find(item => item.seriesId === series.id);
  return `<section class="panel recurring-screen">
    <a class="owner-back" href="#${recurringDetailHash(series.id)}">回球團詳情</a>
    <h1 tabindex="-1" id="recurring-occurrence-title">${dateLabel(date)}借場場次</h1>
    ${booking ? record(booking, 'history') : '<p class="muted small">這天沒有保留的場次。</p>'}
    ${recurringCancellation?.id === series.id && recurringCancellation.date === date ? `<section class="recurring-card" aria-labelledby="recurring-cancel-title">
      <h2 id="recurring-cancel-title">取消這一次借場？</h2>
      <p class="small">確認後會釋出這一場的場地。</p>
      <div class="record-actions">
        <button type="button" class="action secondary" data-recurring-dismiss>返回</button>
        <button type="button" class="action danger" data-recurring-apply-cancel>確認取消</button>
      </div>
    </section>` : ''}
  </section>`;
}

function renderRecurring() {
  if (recurringDraft) return recurringPreview ? renderRecurringPreview() : renderRecurringEditor();
  const params = recurringLocation();
  const series = recurringBookings.find(item => item.id === params.get('series'));
  const date = params.get('date');
  if (!series) return renderRecurringList();
  if (date && /^\d{4}-\d{2}-\d{2}$/.test(date) && !Number.isNaN(day(date).getTime())) {
    return renderRecurringOccurrence(series, date);
  }
  return renderRecurringDetail(series);
}

function submitRecurring(form) {
  const wasPreviewed = recurringPreview;
  if (!form.hasAttribute('data-preview')) recurringDraft = readRecurringForm(form);
  const { sourceId, pivot, first, last, name, phone, weekdays } = recurringDraft;
  const start = Number(recurringDraft.start);
  const end = Number(recurringDraft.end);
  const quantity = Number(recurringDraft.quantity);
  const firstDate = firstRecurringDate(recurringDraft);
  const source = recurringBookings.find(series => series.id === sourceId);
  recurringPreview = null;
  recurringError = '';
  if (!name.trim() || !first || !weekdays.length || !hours.includes(start) || end <= start || end > closing
    || !courtNumbers.includes(quantity) || (last && last < first) || (pivot && first < pivot)) {
    recurringError = '請填寫球團名稱、至少選一天星期，並確認日期、時段和面數。';
  } else if ((firstDate && !bookingHasNotStarted({ date: firstDate, start })) || (sourceId && (!source
    || !occursOn(source, pivot) || source.exceptions[pivot] || !bookingHasNotStarted({ date: pivot, start: source.start })))) {
    recurringError = '場次已開始或原安排已變動，請重新選擇日期。';
  } else {
    const exceptions = Object.fromEntries(Object.entries(source?.exceptions ?? {}).filter(([date]) => date >= first));
    const courts = source && source.start === start && source.end === end && source.quantity === quantity
      ? Object.fromEntries(Object.entries(source.courts).filter(([date]) => occursOn({ first, last, weekdays }, date))) : {};
    const draft = { first, last, weekdays, name: name.trim(), phone: phone.trim(), start, end, quantity, exceptions, courts };
    const result = checkRecurring(draft, source, pivot);
    {
      const key = JSON.stringify([draft, source, result.skipped]);
      if (!result.error && wasPreviewed?.key === key) {
        for (const { date } of result.skipped) draft.exceptions[date] = 'skipped';
        const id = newBookingId('series');
        save(bookings, savedContact, [...result.rules, { ...draft, id }]);
        recurringDraft = null;
        ownerDate = firstDate;
        if (source) openRecurringView(id);
        else {
          recurringListScroll = 0;
          recurringListItem = '';
          render('[data-recurring-list-item]');
          window.scrollTo(0, 0);
        }
        notify('球團借場已儲存。');
        return;
      }
      const previewLast = last || shiftDay(firstDate, 55);
      const dates = recurringDates(draft, previewLast).filter(date => !exceptions[date]);
      const released = source ? recurringDates({ ...source, first: pivot, weekdays: recurringWeekdays(source) }, source.last || shiftDay(pivot, 55))
        .filter(date => !source.exceptions[date] && (!occursOn(draft, date) || exceptions[date]
          || result.skipped.some(item => item.date === date) || start !== source.start || end !== source.end || quantity !== source.quantity)) : [];
      recurringDraft.sourceLast = source?.last;
      recurringPreview = { key, skipped: result.skipped, error: result.error, dates, last: previewLast, released };
    }
  }
  render(recurringPreview ? '#recurring-preview' : '#recurring-name');
}

function handleRecurringClick(button) {
  const { recurringNew, recurringEdit, recurringCancel, recurringApplyCancel, recurringBack,
    recurringDismiss, recurringStop, recurringReturn, occurrence } = button.dataset;
  const series = recurringBookings.find(item => item.id === (recurringEdit ?? recurringCancel ?? recurringStop));
  if (recurringNew !== undefined) openRecurringEditor();
  else if (recurringEdit && series) openRecurringEditor(series, occurrence);
  else if (recurringCancel && series) {
    recurringCancellation = { id: series.id, date: occurrence };
    ownerDate = occurrence;
    openRecurringView(series.id, occurrence);
    app.querySelector('[data-recurring-apply-cancel]')?.focus();
  } else if (recurringApplyCancel !== undefined && recurringCancellation) {
    const { id, date } = recurringCancellation;
    const current = recurringBookings.find(item => item.id === id);
    if (current && occursOn(current, date) && !current.exceptions[date]
      && bookingHasNotStarted({ date, start: current.start })) {
      const courts = { ...current.courts };
      delete courts[date];
      save(bookings, savedContact, recurringBookings.map(item => item.id === id
        ? { ...item, courts, exceptions: { ...item.exceptions, [date]: 'cancelled' } } : item));
      notify('已取消這一次借場。');
    } else notify('這筆借場已變動。');
    recurringCancellation = null;
    render();
  } else if (recurringDismiss !== undefined) {
    recurringCancellation = null;
    render('[data-recurring-cancel]');
  } else if (recurringReturn !== undefined) {
    recurringPreview = null;
    render('#recurring-name');
  } else if (recurringBack !== undefined) {
    recurringDraft = null;
    recurringCancellation = null;
    render(recurringLocation().get('date') ? '#recurring-occurrence-title' : '[data-recurring-new]');
    window.scrollTo(0, 0);
  } else if (recurringStop && series) {
    if (!window.confirm(`停止「${series.name}」尚未開始的借場？`)) return true;
    const currentDay = todayInTaipei();
    const last = bookingHasNotStarted({ date: currentDay, start: series.start }) ? shiftDay(currentDay, -1) : currentDay;
    if (!series.last || last < series.last) {
      save(bookings, savedContact, recurringBookings.map(item => item.id === series.id ? { ...item, last, stopped: true } : item));
    }
    render();
    notify('已停止後續借場。');
  } else return false;
  return true;
}
