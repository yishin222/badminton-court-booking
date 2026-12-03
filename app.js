'use strict';

const opening = 14;
const closing = 22;
const courtNumbers = [1, 2, 3, 4];
const hours = Array.from({ length: closing - opening }, (_, index) => opening + index);
const taipeiDate = new Intl.DateTimeFormat('en-CA', {
  timeZone: 'Asia/Taipei', year: 'numeric', month: '2-digit', day: '2-digit',
});
const today = todayInTaipei();
const dayFormat = new Intl.DateTimeFormat('zh-TW', { timeZone: 'UTC', weekday: 'short' });
const dateFormat = new Intl.DateTimeFormat('zh-TW', { timeZone: 'UTC', month: 'long', day: 'numeric' });
const monthFormat = new Intl.DateTimeFormat('zh-TW', { timeZone: 'UTC', year: 'numeric', month: 'long' });
const storageKey = 'badminton-court-prototype-v1';
const guideStorageKey = 'badminton-court-guide-accepted-v1';
const defaultContact = { name: '原型球友', phone: '' };
const sampleRates = { courtHour: 300, shoes: 50, coolingHour: 100 };
const amountFormat = new Intl.NumberFormat('zh-TW');
const demo = [
  { id: 'demo-1', name: '社區球友團', date: today, start: 17, end: 19, quantity: 2, status: 'confirmed', courts: [1, 2] },
  { id: 'demo-2', name: '林小姐', date: today, start: 19, end: 21, quantity: 2, status: 'pending', courts: [] },
  { id: 'demo-3', name: '下班羽球團', date: today, start: 20, end: 21, quantity: 2, status: 'confirmed', courts: [1, 2] },
];
const labels = { pending: '待確認', confirmed: '已確認', rejected: '未受理', cancelled: '已取消' };
const app = document.querySelector('#app');
const view = document.querySelector('#view');
const notice = document.querySelector('#notice');
const feeAnnouncement = document.querySelector('#fee-announcement');
const stored = load();
let bookings = stored.bookings;
let recurringBookings = stored.recurring ?? [];
let ownerView = 'owner';
let savedContact = stored.contact;
let contactName = savedContact.name;
let contactPhone = savedContact.phone;
let earliestBookingDate = shiftDay(today, 1);
let date = earliestBookingDate;
let calendarMonth = shiftMonth(date, 0);
let ownerDate = today;
let ownerWeekDate = today;
let guideAccepted = loadGuideAcceptance();
let guideChecked = false;
let quantity = 1;
let startHour = null;
let endHour = null;
let shoeRental = false;
let airConditioning = false;
let bookingJustSubmitted = false;
let bookingError = '';
let contactError = null;
let editingId = '';
let draftCourts = [];
let courtEditError = '';
let rejectingId = '';
let noticeTimer;

function load() {
  try {
    const value = JSON.parse(localStorage.getItem(storageKey));
    if (Array.isArray(value?.bookings)) {
      return { bookings: value.bookings, contact: value.contact ?? defaultContact, recurring: value.recurring };
    }
  } catch {
    // The prototype also works in a browser that blocks local storage.
  }
  return { bookings: demo, contact: defaultContact };
}

function save(next, contact = savedContact, recurring = recurringBookings) {
  bookings = next;
  recurringBookings = recurring;
  savedContact = contact;
  try {
    localStorage.setItem(storageKey, JSON.stringify({ bookings, contact, recurring }));
  } catch {
    // Keep the current session usable when browser storage is unavailable.
  }
}

function loadGuideAcceptance() {
  try {
    return localStorage.getItem(guideStorageKey) === 'true';
  } catch {
    return false;
  }
}

function acceptGuide() {
  guideAccepted = true;
  try {
    localStorage.setItem(guideStorageKey, 'true');
  } catch {
    // Continue in the current session when browser storage is unavailable.
  }
}

function notify(message) {
  clearTimeout(noticeTimer);
  notice.textContent = message;
  noticeTimer = setTimeout(() => { notice.textContent = ''; }, 3700);
}

function time(hour) { return `${String(hour).padStart(2, '0')}:00`; }
function money(amount) { return `NT$${amountFormat.format(amount)}`; }
function todayInTaipei() { return taipeiDate.format(new Date()); }
function day(value) { return new Date(`${value}T00:00:00Z`); }
function dateLabel(value) { return `${dateFormat.format(day(value))} ${dayFormat.format(day(value))}`; }
function shortDate(value) {
  const date = day(value);
  return `${date.getUTCMonth() + 1}/${date.getUTCDate()}（${dayFormat.format(date).replace('週', '')}）`;
}
function span(start, end) { return `${time(start)}–${time(end)}`; }
function overlap(first, second) { return first.date === second.date && first.start < second.end && second.start < first.end; }

function escapeHtml(value) {
  const entities = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
  return value.replace(/[&<>"']/g, character => entities[character]);
}

function shiftMonth(value, offset) {
  const month = day(value);
  month.setUTCMonth(month.getUTCMonth() + offset, 1);
  return month.toISOString().slice(0, 10);
}

function shiftDay(value, offset) {
  const date = day(value);
  date.setUTCDate(date.getUTCDate() + offset);
  return date.toISOString().slice(0, 10);
}

function refreshBookingDate() {
  earliestBookingDate = shiftDay(todayInTaipei(), 1);
  const earliestMonth = shiftMonth(earliestBookingDate, 0);
  if (calendarMonth < earliestMonth) calendarMonth = earliestMonth;
  if (date >= earliestBookingDate) return false;
  if (startHour !== null) {
    bookingError = '可預約日期已更新，請重新選擇時段。若要預約今天，請致電球館。';
  }
  date = earliestBookingDate;
  calendarMonth = earliestMonth;
  startHour = null;
  endHour = null;
  return true;
}

function startOfWeek(value) {
  return shiftDay(value, -((day(value).getUTCDay() + 6) % 7));
}

function monthDays(firstDay) {
  const lastDay = day(shiftMonth(firstDay, 1));
  lastDay.setUTCDate(0);
  return Array.from({ length: lastDay.getUTCDate() }, (_, index) =>
    `${firstDay.slice(0, 8)}${String(index + 1).padStart(2, '0')}`);
}

function newBookingId(prefix) {
  return `${prefix}-${globalThis.crypto?.randomUUID?.() ?? `${Date.now()}-${Math.random().toString(36).slice(2)}`}`;
}

function isActiveBooking(booking) {
  return booking.status === 'confirmed' || booking.status === 'pending';
}

function remaining(bookingDate, hour) {
  const slot = { date: bookingDate, start: hour, end: hour + 1 };
  const occupied = bookingsOn(bookingDate).filter(booking => isActiveBooking(booking) && overlap(booking, slot));
  return courtNumbers.length - occupied.reduce((total, booking) => total + booking.quantity, 0);
}

function conflicts(booking, court) {
  return bookingsOn(booking.date).some(other => other.id !== booking.id && other.status === 'confirmed'
    && overlap(other, booking) && other.courts.includes(court));
}

function selectedRange() {
  if (startHour === null || endHour === null) return [];
  return hours.filter(hour => hour >= startHour && hour < endHour);
}

function availableQuantity(range = selectedRange()) {
  return range.length ? Math.min(...range.map(hour => remaining(date, hour))) : 0;
}

function availableEndHours() {
  if (startHour === null) return [];
  const nextFullHour = hours.find(hour => hour >= startHour && remaining(date, hour) <= 0);
  return hours.map(hour => hour + 1).filter(hour => hour > startHour && hour <= (nextFullHour ?? closing));
}

function bookingPricing() {
  const range = selectedRange();
  const available = availableQuantity(range);
  const duration = range.length;
  if (!duration || quantity === null || quantity > available) return { available, duration, estimate: null };
  const court = duration * quantity * sampleRates.courtHour;
  const shoes = shoeRental ? sampleRates.shoes : 0;
  const cooling = airConditioning ? duration * sampleRates.coolingHour : 0;
  return { available, duration, estimate: { court, shoes, cooling, total: court + shoes + cooling } };
}

function renderFeeEstimate(estimate, duration) {
  const rows = estimate ? [
    ['場租', `${money(sampleRates.courtHour)} × ${duration} 小時 × ${quantity} 面`, money(estimate.court)],
    ...(estimate.shoes ? [['租鞋', '1 雙', money(estimate.shoes)]] : []),
    ...(estimate.cooling ? [['開冷氣', `${money(sampleRates.coolingHour)} × ${duration} 小時`, money(estimate.cooling)]] : []),
  ] : [
    ['場租', '每面每小時', money(sampleRates.courtHour)],
    ['租鞋', '每雙', money(sampleRates.shoes)],
    ['開冷氣', '每小時', money(sampleRates.coolingHour)],
  ];
  return `<section class="panel fee-panel" aria-labelledby="fee-title">
    <div class="heading-row"><h2 id="fee-title">費用試算</h2><span class="status">示例費率</span></div>
    <dl class="fee-items">${rows.map(([label, detail, amount]) =>
      `<div><dt>${label} <span>· ${detail}</span></dt><dd>${amount}</dd></div>`).join('')}</dl>
    ${estimate ? '' : '<p class="muted small">選好時段與面數後顯示合計。</p>'}
  </section>`;
}

function customerTabs(route) {
  const bookingRoute = route === 'guide' ? 'guide' : bookingEntry();
  return `<nav class="tabs" aria-label="預約功能">
    <a href="#mine" ${route === 'mine' ? 'aria-current="page"' : ''}>我的預約</a>
    <a href="#${bookingRoute}" ${route !== 'mine' ? 'aria-current="page"' : ''}>場地預約</a>
  </nav>`;
}

function customerHeader(route) {
  return `<header class="customer-heading heading-row"><h1>${route === 'guide' ? '預約須知' : '羽球場預約'}</h1>
    ${route === 'booking' ? '<a class="guide-link" href="#guide">預約須知</a>' : ''}
  </header>${customerTabs(route)}`;
}

function renderGuide() {
  return `${customerHeader('guide')}
    <section class="booking-guide" aria-label="訂場規則">
      <aside class="guide-important" aria-labelledby="shoe-rule-title">
        <h2 id="shoe-rule-title">下場請穿羽球鞋</h2>
        <p>球館更新了場地，希望讓大家打球時更舒適、更安全，也請大家一起維護。</p>
      </aside>
      <section class="panel" aria-labelledby="guide-rules-title">
        <h2 id="guide-rules-title">訂場規則</h2>
        <p class="guide-rule-intro">若未穿著羽球鞋，球館可停止當次場地租用，並請您離開球場。謝謝大家的配合！</p>
        <dl class="guide-rules">
          <div><dt>日期、時段與場地</dt><dd>網頁開放明天起預約，以一小時為單位，可連訂相鄰時段。選擇需要的場地面數，場號由球館安排。</dd></div>
          <div><dt>申請與確認</dt><dd>送出申請後會先保留場地，球館確認後才算預約成功。可到「我的預約」查進度，未受理的申請會釋出場地。</dd></div>
          <div><dt>聯絡資料與加選</dt><dd>請填寫預約人姓名和手機號碼。需要租鞋或開冷氣，可以在預約時勾選。</dd></div>
        </dl>
      </section>
      ${guideAccepted ? '' : `<label class="guide-acknowledgment"><input id="guide-acknowledgment" type="checkbox"${guideChecked ? ' checked' : ''}>我已閱讀並了解預約須知</label>`}
      <button type="button" class="action guide-start" data-start-booking${guideAccepted || guideChecked ? '' : ' disabled'}>開始預約</button>
    </section>`;
}

const dayStatuses = { open: '全日可訂', partial: '已有預約', full: '全日額滿' };

function dateStatus(value) {
  const capacity = hours.map(hour => remaining(value, hour));
  if (capacity.every(left => left <= 0)) return 'full';
  if (capacity.some(left => left < courtNumbers.length)) return 'partial';
  return 'open';
}

function renderCalendar() {
  const dates = monthDays(calendarMonth);
  const currentDate = shiftDay(earliestBookingDate, -1);
  const firstMonth = calendarMonth === shiftMonth(earliestBookingDate, 0);
  const leadingDays = '<span aria-hidden="true"></span>'.repeat((day(calendarMonth).getUTCDay() + 6) % 7);
  return `<section class="panel" aria-labelledby="calendar-month">
    <div class="month-header">
      <button type="button" class="month-button" aria-label="上一個月" aria-describedby="calendar-month" data-month-shift="-1"${firstMonth ? ' disabled' : ''}><span aria-hidden="true">‹</span></button>
      <h3 id="calendar-month" tabindex="-1">${monthFormat.format(day(calendarMonth))}</h3>
      <button type="button" class="month-button" aria-label="下一個月" aria-describedby="calendar-month" data-month-shift="1"><span aria-hidden="true">›</span></button>
    </div>
    <div class="month-weekdays" aria-hidden="true">${['一', '二', '三', '四', '五', '六', '日'].map(label => `<span>${label}</span>`).join('')}</div>
    <div class="month-days" role="group" aria-labelledby="calendar-month">${leadingDays}${dates.map(value => {
      const status = value >= earliestBookingDate ? dateStatus(value) : null;
      const detail = status ? dayStatuses[status] : value === currentDate ? '今天，請致電球館' : '不開放網頁預約';
      return `<button type="button" class="day" data-day="${value}" aria-label="${dateLabel(value)}，${detail}" aria-pressed="${value === date}"${status ? '' : ' disabled'}>
        <strong>${day(value).getUTCDate()}</strong>
        ${status ? `<span class="day-dot ${status}" aria-hidden="true"></span>` : ''}
      </button>`;
    }).join('')}</div>
    <ul class="month-legend" aria-label="月曆圖例">${['open', 'partial', 'full'].map(status =>
      `<li><span class="day-dot ${status}" aria-hidden="true"></span>${dayStatuses[status]}</li>`).join('')}</ul>
  </section>`;
}

function renderCustomer(route, pricing) {
  if (route === 'guide') return renderGuide();
  if (route === 'mine') {
    const mine = bookings.filter(booking => booking.mine).slice().reverse();
    return `${customerHeader(route)}
      ${bookingJustSubmitted ? '<section class="success-card" role="status"><h2>申請已送出</h2><p>已保留場地，等球館確認。</p></section>' : ''}
      <section class="list mine-list" aria-label="預約紀錄">
        ${mine.length ? mine.map(booking => record(booking)).join('') : `<div class="panel empty-state"><h2>你還沒有預約</h2><a class="action secondary" href="#${bookingEntry()}">前往場地預約</a></div>`}
      </section>`;
  }

  const dateStatusLabel = dayStatuses[dateStatus(date)];
  return `${customerHeader(route)}
    <div class="layout booking-layout">
      <div class="booking-date">
        <div class="date-summary"><strong>${date === earliestBookingDate ? '明天 · ' : ''}${shortDate(date)}</strong><span class="status">${dateStatusLabel}</span></div>
        ${renderCalendar()}
        <p class="calendar-notice small">網頁開放預約明天起的場地，預約今天請致電球館。</p>
      </div>
      ${renderBookingForm(pricing)}
    </div>`;
}

function renderBookingForm({ available, duration, estimate }) {
  const valid = Boolean(estimate);
  const fullDay = dateStatus(date) === 'full';
  const bookingHint = fullDay ? '這天已額滿，請改選日期。' : !duration ? '請選擇開始與結束時間。' : !valid ? '請選擇場地面數。' : '送出後會先保留場地，球館確認後預約成立。';
  return `<form id="booking-form" class="booking-form" aria-labelledby="booking-title" novalidate>
        <section class="panel" aria-labelledby="booking-title">
        <h2 id="booking-title">時段與面數</h2>
        <div class="booking-fields">
          <div class="time-field">
            <label for="start-hour">開始時間</label>
            <div class="time-select">
              <select id="start-hour"${fullDay ? ' disabled' : ''}>
                <option value="" ${startHour === null ? 'selected' : ''} disabled>請選擇</option>
                ${hours.map(hour => {
                  const left = remaining(date, hour);
                  return `<option value="${hour}"${hour === startHour ? ' selected' : ''}${left <= 0 ? ' disabled' : ''}>${time(hour)} · ${left > 0 ? `剩 ${left} 面` : '已額滿'}</option>`;
                }).join('')}
              </select>
            </div>
          </div>
          <div class="time-field">
            <label for="end-hour">結束時間</label>
            <div class="time-select">
              <select id="end-hour" ${startHour === null ? 'disabled' : ''}>
                ${startHour === null ? '<option value="">先選開始時間</option>' : availableEndHours().map(hour =>
                  `<option value="${hour}"${hour === endHour ? ' selected' : ''}>${time(hour)}</option>`).join('')}
              </select>
            </div>
          </div>
          <div class="time-field">
            <label for="court-quantity">場地面數</label>
            <div class="time-select">
              <select id="court-quantity"${available <= 0 ? ' disabled' : ''}>
                ${available <= 0 ? '<option value="">先選時段</option>' : `
                  ${quantity === null ? '<option value="" selected disabled>請選擇</option>' : ''}
                  ${courtNumbers.filter(number => number <= available).map(number =>
                    `<option value="${number}"${number === quantity ? ' selected' : ''}>${number} 面</option>`).join('')}`}
              </select>
            </div>
          </div>
        </div>
        <div id="booking-field-feedback">
          ${fullDay ? '<p class="muted small hint">這天已額滿，請選其他日期。</p>' : ''}
          ${available > 0 && quantity === null ? `<p class="error small" role="status">這段時間最多可訂 ${available} 面，請重新選擇面數。</p>` : ''}
        </div>
        <p class="muted small hint">場號由球館安排。</p>
        </section>
        <section class="panel" aria-labelledby="contact-title">
        <h2 id="contact-title">聯絡資料</h2>
        <div class="contact-fields">
          <div class="time-field">
            <label for="contact-name">預約人姓名 <span class="muted">（必填）</span></label>
            <input id="contact-name" name="contact-name" type="text" autocomplete="name" value="${escapeHtml(contactName)}" required${contactError?.field === 'contact-name' ? ' aria-invalid="true" aria-describedby="contact-error"' : ''}>
            ${contactError?.field === 'contact-name' ? `<p id="contact-error" class="error small" role="alert">${contactError.message}</p>` : ''}
          </div>
          <div class="time-field">
            <label for="contact-phone">手機號碼 <span class="muted">（必填）</span></label>
            <input id="contact-phone" name="contact-phone" type="tel" autocomplete="tel" value="${escapeHtml(contactPhone)}" placeholder="09xx xxx xxx" required${contactError?.field === 'contact-phone' ? ' aria-invalid="true" aria-describedby="contact-error"' : ''}>
            ${contactError?.field === 'contact-phone' ? `<p id="contact-error" class="error small" role="alert">${contactError.message}</p>` : ''}
          </div>
        </div>
        <div class="extras">
          <label><input id="shoe-rental" type="checkbox"${shoeRental ? ' checked' : ''}><span>租鞋 <span class="addon-fee">（+${money(sampleRates.shoes)}）</span></span></label>
          <label><input id="air-conditioning" type="checkbox"${airConditioning ? ' checked' : ''}><span>開冷氣 <span class="addon-fee">（+${money(sampleRates.coolingHour)}／小時）</span></span></label>
        </div>
        </section>
        ${renderFeeEstimate(estimate, duration)}
        <div id="booking-alert-slot"${bookingError ? '' : ' hidden'}>
          ${bookingError ? `<p class="booking-alert" role="alert">${bookingError}</p>` : ''}
        </div>
        <div class="booking-submit">
          <div class="booking-summary-row">
            <div>
              <p class="booking-selection">${shortDate(date)}${valid ? ` ${span(startHour, endHour)} · ${quantity} 面` : ''}</p>
              <p class="muted small" id="booking-hint">${bookingHint}</p>
            </div>
            ${estimate ? `<p class="fee-total"><strong id="fee-total">${money(estimate.total)}</strong><span>試算合計</span></p>` : ''}
          </div>
          <button type="submit" class="action primary-submit" aria-describedby="booking-hint"${valid ? '' : ' disabled'}>送出預約申請</button>
        </div>
      </form>`;
}

function record(booking, mode = 'customer') {
  const owner = mode !== 'customer';
  const assigned = booking.courts.length > 0;
  const datePrefix = mode === 'customer' || mode === 'requests' ? `${shortDate(booking.date)} ` : '';
  const heading = `${datePrefix}${span(booking.start, booking.end)}`;
  const extras = [booking.shoeRental && '需租鞋', booking.airConditioning && '需開冷氣'].filter(Boolean);
  return `<article class="record">
    <div class="record-top"><h3>${heading}${owner ? ` · ${booking.quantity} 面` : ''}</h3><span class="status ${booking.status}">${labels[booking.status]}</span></div>
    <p class="contact-record small">${escapeHtml(booking.name)}${booking.seriesId ? ' · 球團固定借場' : ''}${booking.phone ? ` · <a href="tel:${escapeHtml(booking.phone)}">${escapeHtml(booking.phone)}</a>` : ''}</p>
    ${!owner || extras.length ? `<p class="small muted">${[!owner && `${booking.quantity} 面`, ...extras].filter(Boolean).join(' · ')}</p>` : ''}
    ${booking.status === 'pending' && !owner ? '<p class="small muted">已保留場地，等待球館確認</p>' : ''}
    ${booking.status === 'confirmed' && owner ? `<p class="small muted">${assigned ? booking.courts.map(court => `${court} 號場`).join('、') : '尚未分配場號'}</p>` : ''}
    ${mode === 'requests' ? `<div class="record-actions">
      <button type="button" class="action secondary reject" data-reject="${booking.id}">拒絕申請</button>
      <button type="button" class="action" data-confirm="${booking.id}">確認預約</button>
    </div>` : ''}
    ${mode === 'history' ? recurringActions(booking) : ''}
    ${mode === 'courts' ? `<div class="record-actions court-actions">
      <button type="button" class="action${assigned ? ' secondary' : ''}" data-edit="${booking.id}">${assigned ? '調整場號' : '分配場號'}</button>
    </div>` : ''}
  </article>`;
}

function courtEditor(booking) {
  const assignable = courtNumbers.filter(court => !conflicts(booking, court)).length;
  return `<button type="button" class="owner-back" data-stop-edit>安排場地</button>
    <header class="owner-head"><h1>${booking.courts.length ? '調整場號' : '分配場號'}</h1></header>
    <div class="editor owner-layout">
    <div class="panel editor-summary">
      <strong>${shortDate(booking.date)} ${span(booking.start, booking.end)}</strong>
      <p>${escapeHtml(booking.name)} · 需分配 ${booking.quantity} 面</p>
      <p class="editor-count">已選 ${draftCourts.length} / ${booking.quantity} 面</p>
    </div>
    <div class="court-options" role="group" aria-label="可分配場號">${courtNumbers.map(court => {
      const busy = conflicts(booking, court);
      const picked = draftCourts.includes(court);
      return `<button type="button" class="court-choice" data-court="${court}" aria-pressed="${picked}" aria-label="${court} 號場${busy ? '，時段衝突' : ''}" ${busy ? 'disabled' : ''}>
        <strong>${court} 號場</strong><span>${busy ? '時段重疊' : picked ? '✓ 已選' : '可選'}</span>
      </button>`;
    }).join('')}</div>
    ${assignable < booking.quantity ? '<p class="booking-alert" role="status">這段時間無法分配同一組場號，請由球館人工安排。</p>' :
      draftCourts.length < booking.quantity ? `<p class="muted small hint">請選滿 ${booking.quantity} 面後儲存。</p>` : ''}
    ${courtEditError ? `<p class="booking-alert" role="alert">${courtEditError}</p>` : ''}
    <div class="record-actions">
      <button type="button" class="action secondary" data-stop-edit>取消</button>
      <button type="button" class="action" data-save-courts="${booking.id}"${draftCourts.length === booking.quantity && !draftCourts.some(court => conflicts(booking, court)) ? '' : ' disabled'}>儲存場號</button>
    </div>
  </div>`;
}

function rejectDialog(booking) {
  return `<dialog id="reject-dialog" aria-labelledby="reject-title" aria-describedby="reject-note">
    <h2 id="reject-title">拒絕這筆申請？</h2>
    <p class="dialog-booking">${shortDate(booking.date)} ${span(booking.start, booking.end)} · ${booking.quantity} 面</p>
    <p class="muted small" id="reject-note">拒絕後將釋出保留的場地。</p>
    <div class="record-actions">
      <button type="button" class="action secondary" data-cancel-reject autofocus>返回</button>
      <button type="button" class="action danger" data-confirm-reject="${booking.id}">拒絕申請</button>
    </div>
  </dialog>`;
}

function renderOwnerWeek() {
  const first = startOfWeek(ownerWeekDate);
  const last = shiftDay(first, 6);
  const active = Array.from({ length: 7 }, (_, index) => bookingsOn(shiftDay(first, index))).flat().filter(isActiveBooking);
  const selected = active.filter(booking => booking.date === ownerWeekDate).sort((a, b) => a.start - b.start);
  const range = `${dateFormat.format(day(first))}–${dateFormat.format(day(last))}`;
  return `<section class="panel owner-week" aria-labelledby="owner-week-title">
    <div class="owner-week-header heading-row"><h2 id="owner-week-title">${first === startOfWeek(today) ? '本週預約' : '一週預約'}</h2>
      <div class="week-browse">
        <button type="button" class="month-button week-step" aria-label="上一週" aria-describedby="owner-week-range" data-week-shift="-1"><span aria-hidden="true">‹</span></button>
        <span class="muted small" id="owner-week-range">${range}</span>
        <button type="button" class="month-button week-step" aria-label="下一週" aria-describedby="owner-week-range" data-week-shift="1"><span aria-hidden="true">›</span></button>
      </div>
    </div>
    <div class="week-grid" role="group" aria-label="每日預約">${Array.from({ length: 7 }, (_, index) => {
      const value = shiftDay(first, index);
      const items = active.filter(booking => booking.date === value);
      const pending = items.filter(booking => booking.status === 'pending').length;
      return `<button type="button" class="week-day${pending ? ' has-pending' : ''}" data-week-day="${value}" aria-pressed="${value === ownerWeekDate}"${value === today ? ' aria-current="date"' : ''} aria-label="${dateLabel(value)}，${items.length} 筆預約，${pending} 筆待確認">
        <span class="week-weekday">${dayFormat.format(day(value)).replace('週', '')}</span>
        <strong>${day(value).getUTCDate()}</strong>
        <span class="week-total">${items.length} 筆</span>
        ${pending ? `<span class="week-pending-count">待 ${pending}</span>` : ''}
      </button>`;
    }).join('')}</div>
    <div class="week-selection">
      <div class="heading-row"><h3>${shortDate(ownerWeekDate)} · ${selected.length} 筆</h3><button type="button" class="week-details" data-open-week-day>查看這天</button></div>
      ${selected.length ? `<ul class="week-bookings">${selected.slice(0, 3).map(booking => `<li>
        <span class="week-time">${span(booking.start, booking.end)}</span>
        <span class="week-customer">${escapeHtml(booking.name)} · ${booking.quantity} 面${booking.seriesId ? ' · 球團固定借場' : ''}</span>
        <span class="status ${booking.status}">${labels[booking.status]}</span>
      </li>`).join('')}</ul>` : '<p class="small muted">這天沒有有效預約。</p>'}
      ${selected.length > 3 ? `<p class="small muted hint">另有 ${selected.length - 3} 筆</p>` : ''}
    </div>
  </section>`;
}

function renderOwnerDashboard() {
  const pending = bookings.filter(booking => booking.status === 'pending').length;
  const todaysBookings = bookingsOn(today);
  const confirmed = todaysBookings.filter(booking => booking.status === 'confirmed');
  const unassigned = confirmed.filter(booking => !booking.courts.length).length;
  const tasks = [
    { route: 'owner-requests', title: '處理預約', detail: '確認或拒絕客人的申請', count: pending },
    { route: 'owner-courts', title: '安排場地', detail: '分配場號、查看場地排程', status: unassigned ? `今天 ${unassigned} 筆待排場` : confirmed.length ? '今天已排完' : '今天無已確認預約', attention: unassigned > 0 },
    { route: 'owner-bookings', title: '查看預約', detail: '依日期查看預約紀錄與聯絡資料', status: `今天 ${todaysBookings.length} 筆` },
    { route: 'owner-recurring', title: '球團固定借場', detail: '新增每週借場、取消或調整場次' },
  ];
  return `<header class="owner-head heading-row owner-dashboard-heading"><h1>球館管理</h1><span class="muted small">${dateLabel(today)}</span></header>
    ${renderOwnerWeek()}
    <nav class="owner-dashboard" aria-label="球館管理功能">
      ${tasks.map(task => `<a class="panel owner-task${task.count !== undefined ? ' with-count' : ''}" href="#${task.route}">
        <h2>${task.title}</h2><p class="muted small">${task.detail}</p>
        ${task.count !== undefined ? `<span class="task-count${task.count ? ' active' : ''}" aria-hidden="true">${task.count}</span>
          <span class="sr-only">${task.count ? `${task.count} 筆待確認` : '目前無待確認'}</span>` :
          task.status ? `<span class="status${task.attention ? ' pending' : ''}">${task.status}</span>` : ''}
      </a>`).join('')}
    </nav>`;
}

function renderOwnerHeader(title, canChooseDate = false) {
  return `<a class="owner-back" href="#owner">回管理首頁</a>
    <header class="owner-head"><h1>${title}</h1></header>
    ${canChooseDate ? `<div class="owner-date-picker">
      <button type="button" class="month-button" aria-label="前一天" data-owner-day-shift="-1"><span aria-hidden="true">‹</span></button>
      <label><span class="sr-only">查看日期</span><input id="owner-date" type="date" value="${ownerDate}"></label>
      <button type="button" class="month-button" aria-label="後一天" data-owner-day-shift="1"><span aria-hidden="true">›</span></button>
    </div>` : ''}`;
}

function renderSchedule(confirmed) {
  return `<section class="panel" aria-labelledby="schedule-title"><h2 id="schedule-title">場地排程</h2>
    <div class="schedule-scroll" tabindex="0" role="region" aria-label="場地排程，可橫向滑動"><table class="schedule" aria-labelledby="schedule-title">
      <thead><tr><th scope="col">時段</th>${courtNumbers.map(court => `<th scope="col">${court} 號場</th>`).join('')}</tr></thead>
      <tbody>${hours.map(hour => `<tr><th scope="row">${time(hour)}</th>${courtNumbers.map(court => {
        const booking = confirmed.find(item => item.courts.includes(court) && item.start <= hour && item.end > hour);
        return booking ? `<td class="used">${escapeHtml(booking.name)}</td>` : '<td>未排場</td>';
      }).join('')}</tr>`).join('')}</tbody>
    </table></div>
    <p class="small muted hint">待確認及已確認的預約都會保留面數。</p>
  </section>`;
}

function renderOwner(route) {
  if (route === 'owner') return renderOwnerDashboard();
  if (route === 'owner-recurring') return renderRecurring();
  if (route === 'owner-requests') {
    const pending = bookings.filter(booking => booking.status === 'pending')
      .sort((a, b) => a.date.localeCompare(b.date) || a.start - b.start);
    const rejecting = pending.find(booking => booking.id === rejectingId);
    return `${renderOwnerHeader('處理預約')}
      <section class="owner-layout" aria-labelledby="pending-title">
        <div class="heading-row"><h2 id="pending-title" tabindex="-1">待確認申請</h2><span class="status pending">共 ${pending.length} 筆</span></div>
        <div class="list">${pending.length ? pending.map(booking => record(booking, 'requests')).join('') : '<p class="muted">目前沒有待確認的申請。</p>'}</div>
      </section>${rejecting ? rejectDialog(rejecting) : ''}`;
  }

  const dayBookings = bookingsOn(ownerDate).sort((a, b) => a.start - b.start);
  if (route === 'owner-bookings') {
    return `${renderOwnerHeader('查看預約', true)}
      <section class="owner-layout" aria-labelledby="owner-bookings-title">
        <div class="heading-row"><h2 id="owner-bookings-title">${dateLabel(ownerDate)}</h2><span class="muted small">${dayBookings.length} 筆</span></div>
        <div class="list">${dayBookings.length ? dayBookings.map(booking => record(booking, 'history')).join('') : '<p class="muted">當天沒有預約。</p>'}</div>
      </section>`;
  }

  const confirmed = dayBookings.filter(booking => booking.status === 'confirmed');
  const editing = confirmed.find(booking => booking.id === editingId);
  if (editing) {
    dropConflictingCourts(editing);
    return courtEditor(editing);
  }
  confirmed.sort((a, b) => Number(Boolean(a.courts.length)) - Number(Boolean(b.courts.length)) || a.start - b.start);
  return `${renderOwnerHeader('安排場地', true)}
    <div class="layout owner-layout">
      <section aria-labelledby="confirmed-title">
        <div class="heading-row"><h2 id="confirmed-title">已確認</h2><span class="muted small">${confirmed.length} 筆</span></div>
        <div class="list">${confirmed.length ? confirmed.map(booking => record(booking, 'courts')).join('') : '<p class="muted">當天沒有已確認的預約。</p>'}</div>
      </section>
      ${renderSchedule(confirmed)}
    </div>`;
}

function bookingEntry() {
  return guideAccepted ? 'booking' : 'guide';
}

function routeName() {
  const route = location.hash.slice(1).split('?')[0];
  return ['owner', 'owner-requests', 'owner-courts', 'owner-bookings', 'owner-recurring', 'mine', 'guide'].includes(route) ? route : bookingEntry();
}

function render(focusSelector) {
  const route = routeName();
  if (route === 'booking') refreshBookingDate();
  const owner = route.startsWith('owner');
  const pricing = route === 'booking' ? bookingPricing() : null;
  view.value = owner ? ownerView : 'guide';
  app.innerHTML = owner ? renderOwner(route) : renderCustomer(route, pricing);
  announceFee(pricing);
  const dialog = app.querySelector('#reject-dialog');
  if (dialog) {
    dialog.addEventListener('cancel', event => {
      event.preventDefault();
      cancelRejection();
    });
    dialog.showModal();
  }
  if (focusSelector) app.querySelector(focusSelector)?.focus({ preventScroll: true });
}

function announceFee(pricing) {
  if (!feeAnnouncement) return;
  const announcement = pricing?.estimate ? `試算合計 ${money(pricing.estimate.total)}` : '';
  if (feeAnnouncement.textContent !== announcement) feeAnnouncement.textContent = announcement;
}

function updateBookingControls(changedId) {
  if (refreshBookingDate()) {
    render();
    return;
  }
  const form = app.querySelector('#booking-form');
  const pricing = bookingPricing();
  const next = document.createElement('template');
  next.innerHTML = renderBookingForm(pricing);

  // Keep the changed native select mounted while its picker finishes closing.
  const parts = ['#booking-field-feedback', '#booking-alert-slot', '.fee-panel', '.booking-submit'];
  if (changedId === 'start-hour') parts.push('#end-hour');
  if (changedId !== 'court-quantity') parts.push('#court-quantity');
  for (const selector of parts) {
    form.querySelector(selector).replaceWith(next.content.querySelector(selector));
  }
  announceFee(pricing);
}

function submitBooking(form) {
  contactName = form.elements.namedItem('contact-name').value;
  contactPhone = form.elements.namedItem('contact-phone').value;
  contactError = null;
  if (refreshBookingDate()) {
    render('#start-hour');
    return;
  }
  const available = availableQuantity();
  if (quantity === null || quantity > available) {
    bookingError = selectedRange().length && quantity !== null
      ? '這個時段的空場剛有變動，請重新選擇時段或面數。' : '請選擇可預約的時段和面數。';
    if (available > 0) quantity = null;
    else {
      startHour = null;
      endHour = null;
    }
    render(available > 0 ? '#court-quantity' : '#start-hour');
    return;
  }
  const name = contactName.trim();
  const phone = contactPhone.normalize('NFKC').replace(/[\s-]/g, '').replace(/^\+886/, '0');
  if (!name) {
    contactError = { field: 'contact-name', message: '請輸入預約人姓名。' };
  } else if (!/^09\d{8}$/.test(phone)) {
    contactError = {
      field: 'contact-phone', message: phone ? '請輸入有效的手機號碼，例如 0912 345 678。' : '請輸入手機號碼。',
    };
  }
  if (contactError) {
    render(`#${contactError.field}`);
    return;
  }
  save([...bookings, {
    id: newBookingId('request'), name, phone, mine: true, date,
    start: startHour, end: endHour, quantity, status: 'pending', courts: [],
    shoeRental, airConditioning,
  }], { name, phone });
  contactName = name;
  contactPhone = phone;
  ownerDate = date;
  startHour = null;
  endHour = null;
  quantity = 1;
  shoeRental = false;
  airConditioning = false;
  bookingJustSubmitted = true;
  location.hash = 'mine';
}

function changeStatus(id, status) {
  const booking = bookings.find(item => item.id === id);
  rejectingId = '';
  if (booking?.status !== 'pending') {
    render('#pending-title');
    notify('這筆預約已處理，申請列表已更新。');
    return;
  }
  save(bookings.map(item => item.id === id ? { ...item, status } : item));
  render('#pending-title');
  notify(status === 'confirmed' ? '預約已確認。' : '已拒絕申請並釋出場地。');
}

function cancelRejection() {
  const id = rejectingId;
  rejectingId = '';
  render(`[data-reject="${id}"]`);
}

function editCourts(id) {
  const booking = bookingsOn(ownerDate).find(item => item.id === id);
  if (booking?.status !== 'confirmed') return;
  editingId = id;
  draftCourts = [...booking.courts];
  courtEditError = '';
  render('.court-choice:not(:disabled)');
}

function toggleCourt(court) {
  const booking = bookingsOn(ownerDate).find(item => item.id === editingId);
  if (!booking || conflicts(booking, court)) return;
  courtEditError = '';
  dropConflictingCourts(booking);
  if (draftCourts.includes(court)) draftCourts = draftCourts.filter(value => value !== court);
  else if (draftCourts.length < booking.quantity) draftCourts = [...draftCourts, court];
  else {
    notify(`已選滿 ${booking.quantity} 面，請先取消一面。`);
    return;
  }
  render(`[data-court="${court}"]`);
}

function dropConflictingCourts(booking) {
  const available = draftCourts.filter(court => !conflicts(booking, court));
  if (available.length === draftCourts.length) return false;
  draftCourts = available;
  courtEditError = '場號剛有變動，請重新選擇。';
  return true;
}

function saveCourts(id) {
  const booking = bookingsOn(ownerDate).find(item => item.id === id);
  if (booking?.status !== 'confirmed' || editingId !== id || draftCourts.length !== booking.quantity) return;
  if (dropConflictingCourts(booking)) {
    render('.court-choice:not(:disabled)');
    return;
  }
  const courts = [...draftCourts].sort((a, b) => a - b);
  if (booking.seriesId) {
    save(bookings, savedContact, recurringBookings.map(series => series.id === booking.seriesId
      ? { ...series, courts: { ...series.courts, [booking.date]: courts } } : series));
  } else save(bookings.map(item => item.id === id ? { ...item, courts } : item));
  editingId = '';
  render(`[data-edit="${id}"]`);
  notify('場號已儲存。');
}

app.addEventListener('click', event => {
  const seriesCard = event.target.closest('[data-recurring-list-item]');
  if (seriesCard) {
    recurringListScroll = window.scrollY;
    recurringListItem = seriesCard.dataset.recurringListItem;
  }
  const button = event.target.closest('button');
  if (!button || button.disabled) return;
  const { day: pickedDay, monthShift, startBooking, confirm, reject, edit, court, saveCourts: saveId, stopEdit } = button.dataset;
  const { weekDay, weekShift, openWeekDay, ownerDayShift, cancelReject, confirmReject } = button.dataset;
  if (['recurringApplyCancel', 'recurringStop'].some(key => key in button.dataset)) {
    withLatestBookings(() => handleRecurringClick(button));
    return;
  }
  if (handleRecurringClick(button)) return;
  if (pickedDay) {
    refreshBookingDate();
    if (pickedDay >= earliestBookingDate && pickedDay !== date) {
      date = pickedDay;
      startHour = null;
      endHour = null;
      bookingError = '';
    }
    render(`[data-day="${pickedDay}"]`);
    if (pickedDay === date && event.detail > 0 && window.matchMedia('(max-width: 700px)').matches) {
      app.querySelector('#start-hour')?.scrollIntoView({ block: 'nearest' });
    }
  } else if (monthShift) {
    refreshBookingDate();
    const firstMonth = shiftMonth(earliestBookingDate, 0);
    const requestedMonth = shiftMonth(calendarMonth, Number(monthShift));
    if (requestedMonth >= firstMonth) calendarMonth = requestedMonth;
    render(calendarMonth === firstMonth ? '#calendar-month' : `[data-month-shift="${monthShift}"]`);
  } else if (weekDay) {
    ownerWeekDate = weekDay;
    render(`[data-week-day="${weekDay}"]`);
  } else if (weekShift) {
    ownerWeekDate = shiftDay(ownerWeekDate, 7 * Number(weekShift));
    render(`[data-week-shift="${weekShift}"]`);
  } else if (openWeekDay !== undefined) {
    ownerDate = ownerWeekDate;
    location.hash = 'owner-bookings';
  } else if (ownerDayShift) {
    ownerDate = shiftDay(ownerDate, Number(ownerDayShift));
    render(`[data-owner-day-shift="${ownerDayShift}"]`);
  } else if (startBooking !== undefined && (guideAccepted || guideChecked)) {
    if (!guideAccepted) acceptGuide();
    if (location.hash === '#booking') {
      render();
      window.scrollTo(0, 0);
    } else location.hash = 'booking';
  } else if (confirm) withLatestBookings(() => changeStatus(confirm, 'confirmed'));
  else if (reject) {
    rejectingId = reject;
    render();
  } else if (cancelReject !== undefined) cancelRejection();
  else if (confirmReject && confirmReject === rejectingId) withLatestBookings(() => changeStatus(confirmReject, 'rejected'));
  else if (edit) editCourts(edit);
  else if (court) toggleCourt(Number(court));
  else if (saveId) withLatestBookings(() => saveCourts(saveId));
  else if (stopEdit !== undefined) {
    const id = editingId;
    editingId = '';
    render(`[data-edit="${id}"]`);
  }
});

app.addEventListener('input', event => {
  const { id, value } = event.target;
  const recurringForm = event.target.form;
  const summary = app.querySelector('#recurring-summary');
  if (recurringForm?.id === 'recurring-form' && summary) {
    summary.innerHTML = recurringSummary(readRecurringForm(recurringForm));
  }
  if (id === 'contact-name') contactName = value;
  else if (id === 'contact-phone') contactPhone = value;
});

app.addEventListener('submit', event => {
  const form = event.target;
  if (form.id !== 'booking-form' && form.id !== 'recurring-form') return;
  event.preventDefault();
  withLatestBookings(() => {
    if (form.isConnected) {
      if (form.id === 'booking-form') submitBooking(form);
      else submitRecurring(form);
    }
  });
});

app.addEventListener('change', event => {
  const { id, value, checked } = event.target;
  if (id === 'guide-acknowledgment') guideChecked = checked;
  else if (id === 'shoe-rental') shoeRental = checked;
  else if (id === 'air-conditioning') airConditioning = checked;
  else if (id === 'start-hour' && hours.includes(Number(value)) && remaining(date, Number(value)) > 0) {
    startHour = Number(value);
    endHour = startHour + 1;
    bookingError = '';
  } else if (id === 'end-hour' && availableEndHours().includes(Number(value))) {
    endHour = Number(value);
    bookingError = '';
  } else if (id === 'court-quantity' && courtNumbers.includes(Number(value)) && Number(value) <= availableQuantity()) {
    quantity = Number(value);
    bookingError = '';
  } else if (id === 'owner-date' && value) {
    ownerDate = value;
    editingId = '';
    render();
    return;
  } else return;
  if ((id === 'start-hour' || id === 'end-hour') && quantity > availableQuantity()) quantity = null;
  if (['start-hour', 'end-hour', 'court-quantity'].includes(id)) updateBookingControls(id);
  else render(`#${id}`);
});

view.addEventListener('change', () => {
  if (view.value.startsWith('owner')) {
    ownerView = view.value;
    if (!routeName().startsWith('owner')) location.hash = 'owner';
  } else location.hash = bookingEntry();
});
window.addEventListener('hashchange', event => {
  editingId = '';
  rejectingId = '';
  const route = routeName();
  const recurringParams = recurringLocation();
  const returningToList = route === 'owner-recurring' && !recurringParams.has('series')
    && new URL(event.oldURL).hash.startsWith('#owner-recurring?series=');
  if (route !== 'mine') bookingJustSubmitted = false;
  if (route !== 'owner-recurring' || new URL(event.oldURL).hash.startsWith('#owner-recurring')) {
    recurringDraft = null;
    recurringPreview = null;
  }
  if (route !== 'owner-recurring' || recurringCancellation?.id !== recurringParams.get('series')
    || recurringCancellation?.date !== recurringParams.get('date')) recurringCancellation = null;
  if (route !== 'owner-recurring') {
    recurringListScroll = 0;
    recurringListItem = '';
  }
  const focus = returningToList && recurringListItem ? `[data-recurring-list-item="${CSS.escape(recurringListItem)}"]`
    : recurringDraft ? '#recurring-name'
    : recurringCancellation ? '[data-recurring-apply-cancel]'
    : route === 'owner-recurring' ? '#recurring-occurrence-title, #recurring-detail-title, #recurring-list-title' : undefined;
  render(focus);
  window.scrollTo(0, returningToList ? recurringListScroll : 0);
});
function refreshStoredBookings(value) {
  try {
    const updated = JSON.parse(value ?? localStorage.getItem(storageKey));
    if (Array.isArray(updated?.bookings)) {
      bookings = updated.bookings;
      recurringBookings = updated.recurring ?? [];
      savedContact = updated.contact ?? savedContact;
    }
  } catch {
    // Keep the most recent valid data in this tab.
  }
}

function withLatestBookings(action) {
  const update = () => {
    refreshStoredBookings();
    action();
  };
  if (navigator.locks) navigator.locks.request(storageKey, update).catch(() => notify('暫時無法儲存，請再試一次。'));
  else update();
}

window.addEventListener('storage', event => {
  if (event.key !== storageKey || !event.newValue) return;
  refreshStoredBookings(event.newValue);
  const route = routeName();
  if (route.startsWith('owner') && !recurringDraft && !editingId && !rejectingId) render();
});
if (window.visualViewport) {
  window.visualViewport.addEventListener('resize', () => {
    const inputFocused = ['contact-name', 'contact-phone'].includes(document.activeElement?.id);
    document.documentElement.classList.toggle('keyboard-open', inputFocused && window.innerHeight - window.visualViewport.height > 140);
  });
}
render();
