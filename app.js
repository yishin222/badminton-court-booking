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
const demo = [
  { id: 'demo-1', name: '社區球友團', date: today, start: 17, end: 19, quantity: 2, status: 'confirmed', courts: [1, 2] },
  { id: 'demo-2', name: '林小姐', date: today, start: 19, end: 21, quantity: 2, status: 'pending', courts: [] },
  { id: 'demo-3', name: '下班羽球團', date: today, start: 20, end: 21, quantity: 2, status: 'confirmed', courts: [1, 2] },
];
const labels = { pending: '待確認', confirmed: '已確認', rejected: '未受理' };
const app = document.querySelector('#app');
const view = document.querySelector('#view');
const notice = document.querySelector('#notice');
const stored = load();
let bookings = stored.bookings;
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
let bookingError = '';
let contactError = null;
let editingId = '';
let draftCourts = [];
let noticeTimer;

function load() {
  try {
    const value = JSON.parse(localStorage.getItem(storageKey));
    if (Array.isArray(value?.bookings)) {
      return { bookings: value.bookings, contact: value.contact ?? defaultContact };
    }
  } catch {
    // The prototype also works in a browser that blocks local storage.
  }
  return { bookings: demo, contact: defaultContact };
}

function save(next, contact = savedContact) {
  bookings = next;
  savedContact = contact;
  try {
    localStorage.setItem(storageKey, JSON.stringify({ bookings, contact }));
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
function todayInTaipei() { return taipeiDate.format(new Date()); }
function day(value) { return new Date(`${value}T00:00:00Z`); }
function dateLabel(value) { return `${dateFormat.format(day(value))} ${dayFormat.format(day(value))}`; }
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

function remaining(bookingDate, hour) {
  const slot = { date: bookingDate, start: hour, end: hour + 1 };
  const occupied = bookings.filter(booking => booking.status !== 'rejected' && overlap(booking, slot));
  return courtNumbers.length - occupied.reduce((total, booking) => total + booking.quantity, 0);
}

function conflicts(booking, court) {
  return bookings.some(other => other.id !== booking.id && other.status === 'confirmed'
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

function hero(title, description, kicker) {
  return `<section class="hero">
    <div class="court-art" aria-hidden="true"></div>
    <div class="hero-copy"><p class="kicker">${kicker}</p><h1>${title}</h1>${description ? `<p>${description}</p>` : ''}</div>
  </section>`;
}

function customerTabs(route) {
  const bookingRoute = route === 'guide' ? 'guide' : bookingEntry();
  return `<nav class="tabs" aria-label="預約功能">
    <a href="#mine" ${route === 'mine' ? 'aria-current="page"' : ''}>我的預約</a>
    <a href="#${bookingRoute}" ${route !== 'mine' ? 'aria-current="page"' : ''}>場地預約</a>
    ${route === 'booking' ? '<a class="guide-link" href="#guide">預約須知</a>' : ''}
  </nav>`;
}

function renderGuide() {
  return `${hero('預約須知', '', '單一球館 · 四面場')}${customerTabs('guide')}
    <section class="panel booking-guide" aria-label="訂場規則">
      <aside class="guide-important" aria-labelledby="shoe-rule-title">
        <h2 id="shoe-rule-title">下場請穿羽球鞋</h2>
        <p>球館更新了場地，希望讓大家打球時更舒適、更安全，也請大家一起維護。</p>
        <p>若未穿著羽球鞋，球館可停止當次場地租用，並請您離開球場。謝謝大家的配合！</p>
      </aside>
      <dl class="guide-rules">
        <div><dt>時段與場地</dt><dd>以一小時為單位，可連訂相鄰時段。選擇需要的場地面數，場號由球館安排。</dd></div>
        <div><dt>申請與確認</dt><dd>送出申請後會先保留場地，球館確認後才算預約成功。可到「我的預約」查進度，未受理的申請會釋出場地。</dd></div>
        <div><dt>聯絡資料與加選</dt><dd>請填寫預約人姓名和手機號碼。需要租鞋或開冷氣，可以在預約時勾選。</dd></div>
      </dl>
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
  const leadingDays = '<span aria-hidden="true"></span>'.repeat(day(calendarMonth).getUTCDay());
  return `<section class="panel" aria-labelledby="date-title">
    <h2 id="date-title">選擇日期</h2>
    <p class="calendar-notice small">網頁開放預約明天起的場地，預約今天請致電球館。</p>
    <div class="month-header">
      <button type="button" class="month-button" aria-label="上一個月" aria-describedby="calendar-month" data-month-shift="-1"${firstMonth ? ' disabled' : ''}><span aria-hidden="true">‹</span></button>
      <h3 id="calendar-month" tabindex="-1">${monthFormat.format(day(calendarMonth))}</h3>
      <button type="button" class="month-button" aria-label="下一個月" aria-describedby="calendar-month" data-month-shift="1"><span aria-hidden="true">›</span></button>
    </div>
    <div class="month-weekdays" aria-hidden="true">${['日', '一', '二', '三', '四', '五', '六'].map(label => `<span>${label}</span>`).join('')}</div>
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

function renderCustomer(route) {
  if (route === 'guide') return renderGuide();
  if (route === 'mine') {
    const mine = bookings.filter(booking => booking.mine).slice().reverse();
    return `${hero('我的預約', '查看申請進度與確認結果。', '球友預約')}${customerTabs(route)}
      <section class="panel" aria-labelledby="mine-title"><h2 id="mine-title">預約紀錄</h2><div class="list">
        ${mine.length ? mine.map(booking => record(booking)).join('') : `<p class="muted">你還沒有預約。</p><div><a class="action" href="#${bookingEntry()}">前往場地預約</a></div>`}
      </div></section>`;
  }

  const range = selectedRange();
  const available = availableQuantity(range);
  const valid = quantity !== null && quantity <= available;
  const fullDay = dateStatus(date) === 'full';
  return `${hero('預約羽球場', '', '單一球館 · 四面場')}${customerTabs(route)}
    <div class="layout booking-layout">
      ${renderCalendar()}
      <form id="booking-form" class="panel" aria-labelledby="booking-title" novalidate>
        <div class="heading-row"><h2 id="booking-title">預約內容</h2><span class="muted small">${dateLabel(date)}</span></div>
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
        ${fullDay ? '<p class="muted small hint">這天已額滿，請選其他日期。</p>' : ''}
        ${available > 0 && quantity === null ? `<p class="error small" role="status">這段時間最多可訂 ${available} 面，請重新選擇面數。</p>` : ''}
        <div class="extras">
          <label><input id="shoe-rental" type="checkbox"${shoeRental ? ' checked' : ''}>租鞋</label>
          <label><input id="air-conditioning" type="checkbox"${airConditioning ? ' checked' : ''}>開冷氣</label>
        </div>
        <div class="contact-fields">
          <div class="time-field">
            <label for="contact-name">預約人姓名 <span class="muted">（必填）</span></label>
            <input id="contact-name" name="contact-name" type="text" autocomplete="name" value="${escapeHtml(contactName)}" required${contactError?.field === 'contact-name' ? ' aria-invalid="true" aria-describedby="contact-error"' : ''}>
          </div>
          <div class="time-field">
            <label for="contact-phone">手機號碼 <span class="muted">（必填）</span></label>
            <input id="contact-phone" name="contact-phone" type="tel" autocomplete="tel" value="${escapeHtml(contactPhone)}" placeholder="09xx xxx xxx" required${contactError?.field === 'contact-phone' ? ' aria-invalid="true" aria-describedby="contact-error"' : ''}>
          </div>
        </div>
        ${contactError ? `<p id="contact-error" class="error small" role="alert">${contactError.message}</p>` : ''}
        <div class="booking-submit">
          ${valid ? `<p class="booking-selection">${span(startHour, endHour)} · ${quantity} 面</p>` : ''}
          <p class="muted small">送出即保留，等球館確認。</p>
          <button type="submit" class="action primary-submit" ${valid ? '' : 'disabled'}>送出預約申請</button>
          ${bookingError ? `<p class="error small" role="status">${bookingError}</p>` : ''}
        </div>
      </form>
    </div>`;
}

function record(booking, mode = 'customer') {
  const owner = mode !== 'customer';
  const assigned = booking.courts.length > 0;
  const heading = owner ? booking.name : dateLabel(booking.date);
  const isEditing = mode === 'courts' && editingId === booking.id;
  const extras = [booking.shoeRental && '需租鞋', booking.airConditioning && '需開冷氣'].filter(Boolean);
  return `<article class="record">
    <div class="record-top"><h3>${escapeHtml(heading)}</h3><span class="status ${booking.status}">${labels[booking.status]}</span></div>
    <p>${mode === 'requests' ? `${dateLabel(booking.date)} · ` : ''}${span(booking.start, booking.end)} · ${booking.quantity} 面</p>
    ${booking.phone ? `<p class="contact-record small muted">${owner ? '' : `${escapeHtml(booking.name)} · `}<a href="tel:${escapeHtml(booking.phone)}">${escapeHtml(booking.phone)}</a></p>` : ''}
    ${extras.length ? `<p class="small muted">${extras.join(' · ')}</p>` : ''}
    ${booking.status === 'pending' && !owner ? '<p class="small muted">已保留場地，等待球館確認</p>' : ''}
    ${booking.status === 'confirmed' && owner ? `<p class="small muted">${assigned ? booking.courts.map(court => `${court} 號場`).join('、') : '尚未分配場號'}</p>` : ''}
    ${mode === 'requests' ? `<div class="record-actions">
      <button type="button" class="action" data-confirm="${booking.id}">確認預約</button>
      <button type="button" class="action secondary reject" data-reject="${booking.id}">拒絕申請</button>
    </div>` : ''}
    ${mode === 'courts' && !isEditing ? `<div class="record-actions">
      <button type="button" class="action secondary" data-edit="${booking.id}">${assigned ? '調整場號' : '分配場號'}</button>
    </div>` : ''}
    ${isEditing ? courtEditor(booking) : ''}
  </article>`;
}

function courtEditor(booking) {
  return `<div class="editor">
    <p class="small muted">選擇 ${booking.quantity} 面場地，適用於整段預約。</p>
    <div class="court-options" role="group" aria-label="可分配場號">${courtNumbers.map(court => {
      const busy = conflicts(booking, court);
      return `<button type="button" class="court-choice" data-court="${court}" aria-pressed="${draftCourts.includes(court)}" aria-label="${court} 號場${busy ? '，時段衝突' : ''}" ${busy ? 'disabled' : ''}>${court} 號</button>`;
    }).join('')}</div>
    <div class="record-actions">
      <button type="button" class="action" data-save-courts="${booking.id}" ${draftCourts.length === booking.quantity ? '' : 'disabled'}>儲存場號</button>
      <button type="button" class="action secondary" data-stop-edit>返回</button>
    </div>
  </div>`;
}

function renderOwnerWeek() {
  const first = startOfWeek(ownerWeekDate);
  const last = shiftDay(first, 6);
  const active = bookings.filter(booking => booking.status !== 'rejected' && booking.date >= first && booking.date <= last);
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
      return `<button type="button" class="week-day" data-week-day="${value}" aria-pressed="${value === ownerWeekDate}"${value === today ? ' aria-current="date"' : ''} aria-label="${dateLabel(value)}，${items.length} 筆預約，${pending} 筆待確認">
        <span class="week-weekday">${dayFormat.format(day(value)).replace('週', '')}</span>
        <strong>${day(value).getUTCDate()}</strong>
        <span class="week-total${pending ? ' has-pending' : ''}">${items.length} 筆</span>
      </button>`;
    }).join('')}</div>
    <p class="week-legend small"><span class="week-total has-pending">有待確認</span></p>
    <div class="week-selection">
      <div class="heading-row"><h3>${dateLabel(ownerWeekDate)}</h3><button type="button" class="week-details" data-open-week-day>查看這天</button></div>
      ${selected.length ? `<ul class="week-bookings">${selected.slice(0, 3).map(booking => `<li>
        <span class="week-time">${span(booking.start, booking.end)}</span>
        <span class="week-customer">${escapeHtml(booking.name)} · ${booking.quantity} 面</span>
        <span class="status ${booking.status}">${labels[booking.status]}</span>
      </li>`).join('')}</ul>` : '<p class="small muted">這天沒有有效預約。</p>'}
      ${selected.length > 3 ? `<p class="small muted hint">另有 ${selected.length - 3} 筆</p>` : ''}
    </div>
  </section>`;
}

function renderOwnerDashboard() {
  const pending = bookings.filter(booking => booking.status === 'pending').length;
  const todaysBookings = bookings.filter(booking => booking.date === today);
  const confirmed = todaysBookings.filter(booking => booking.status === 'confirmed');
  const unassigned = confirmed.filter(booking => !booking.courts.length).length;
  const tasks = [
    { route: 'owner-requests', title: '處理預約', detail: '確認或拒絕客人的申請', count: pending },
    { route: 'owner-courts', title: '安排場地', detail: '分配場號、查看場地排程', status: unassigned ? `今天 ${unassigned} 筆待排場` : confirmed.length ? '今天已排完' : '今天無已確認預約', attention: unassigned > 0 },
    { route: 'owner-bookings', title: '查看預約', detail: '依日期查看預約紀錄與聯絡資料', status: `今天 ${todaysBookings.length} 筆` },
  ];
  return `<header class="owner-head heading-row owner-dashboard-heading"><h1>球館管理</h1><span class="muted small">${dateLabel(today)}</span></header>
    ${renderOwnerWeek()}
    <nav class="owner-dashboard" aria-label="球館管理功能">
      ${tasks.map(task => `<a class="panel owner-task${task.count !== undefined ? ' with-count' : ''}" href="#${task.route}">
        <h2>${task.title}</h2><p class="muted small">${task.detail}</p>
        ${task.count !== undefined ? `<span class="task-count${task.count ? ' active' : ''}" aria-hidden="true">${task.count}</span>
          <span class="sr-only">${task.count ? `${task.count} 筆待確認` : '目前無待確認'}</span>` :
          `<span class="status${task.attention ? ' pending' : ''}">${task.status}</span>`}
      </a>`).join('')}
    </nav>`;
}

function renderOwnerHeader(title, canChooseDate = false) {
  return `<a class="owner-back" href="#owner">回管理首頁</a>
    <header class="owner-head heading-row"><h1>${title}</h1>
      ${canChooseDate ? `<label><span class="sr-only">查看日期</span><input id="owner-date" type="date" value="${ownerDate}"></label>` : ''}
    </header>`;
}

function renderSchedule(confirmed) {
  return `<section class="panel" aria-labelledby="schedule-title"><h2 id="schedule-title">場地排程</h2>
    <table class="schedule" aria-labelledby="schedule-title">
      <thead><tr><th scope="col">時段</th>${courtNumbers.map(court => `<th scope="col">${court} 號</th>`).join('')}</tr></thead>
      <tbody>${hours.map(hour => `<tr><th scope="row">${time(hour)}</th>${courtNumbers.map(court => {
        const booking = confirmed.find(item => item.courts.includes(court) && item.start <= hour && item.end > hour);
        return booking ? `<td class="used">${escapeHtml(booking.name)}</td>` : '<td><span aria-label="未排場">—</span></td>';
      }).join('')}</tr>`).join('')}</tbody>
    </table>
  </section>`;
}

function renderOwner(route) {
  if (route === 'owner') return renderOwnerDashboard();
  if (route === 'owner-requests') {
    const pending = bookings.filter(booking => booking.status === 'pending')
      .sort((a, b) => a.date.localeCompare(b.date) || a.start - b.start);
    return `${renderOwnerHeader('處理預約')}
      <section class="panel owner-layout" aria-labelledby="pending-title">
        <div class="heading-row"><h2 id="pending-title" tabindex="-1">待確認</h2><span class="muted small">${pending.length} 筆</span></div>
        <div class="list">${pending.length ? pending.map(booking => record(booking, 'requests')).join('') : '<p class="muted">目前沒有待確認的申請。</p>'}</div>
      </section>`;
  }

  const dayBookings = bookings.filter(booking => booking.date === ownerDate).sort((a, b) => a.start - b.start);
  if (route === 'owner-bookings') {
    return `${renderOwnerHeader('查看預約', true)}
      <section class="panel owner-layout" aria-labelledby="owner-bookings-title">
        <div class="heading-row"><h2 id="owner-bookings-title">${dateLabel(ownerDate)}</h2><span class="muted small">${dayBookings.length} 筆</span></div>
        <div class="list">${dayBookings.length ? dayBookings.map(booking => record(booking, 'history')).join('') : '<p class="muted">當天沒有預約。</p>'}</div>
      </section>`;
  }

  const confirmed = dayBookings.filter(booking => booking.status === 'confirmed');
  return `${renderOwnerHeader('安排場地', true)}
    <div class="layout owner-layout">
      <section class="panel" aria-labelledby="confirmed-title">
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
  const route = location.hash.slice(1);
  return ['owner', 'owner-requests', 'owner-courts', 'owner-bookings', 'mine', 'guide'].includes(route) ? route : bookingEntry();
}

function render(focusSelector) {
  const route = routeName();
  if (route === 'booking') refreshBookingDate();
  const owner = route.startsWith('owner');
  view.value = owner ? 'owner' : 'guide';
  app.innerHTML = owner ? renderOwner(route) : renderCustomer(route);
  if (focusSelector) app.querySelector(focusSelector)?.focus({ preventScroll: true });
}

function submitBooking(form) {
  contactName = form.elements.namedItem('contact-name').value;
  contactPhone = form.elements.namedItem('contact-phone').value;
  contactError = null;
  if (refreshBookingDate()) {
    render('#start-hour');
    return;
  }
  if (quantity === null || quantity > availableQuantity()) {
    bookingError = '請選擇可預約的時段和面數。';
    render();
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
    id: `request-${Date.now()}`, name, phone, mine: true, date,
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
  location.hash = 'mine';
  notify('申請已送出，場地已保留。');
}

function changeStatus(id, status) {
  const booking = bookings.find(item => item.id === id);
  if (booking?.status !== 'pending') return;
  save(bookings.map(item => item.id === id ? { ...item, status } : item));
  render('#pending-title');
  notify(status === 'confirmed' ? '預約已確認。' : '已拒絕申請並釋出場地。');
}

function editCourts(id) {
  const booking = bookings.find(item => item.id === id);
  editingId = id;
  draftCourts = [...booking.courts];
  render('.court-choice:not(:disabled)');
}

function toggleCourt(court) {
  const booking = bookings.find(item => item.id === editingId);
  if (!booking || conflicts(booking, court)) return;
  if (draftCourts.includes(court)) draftCourts = draftCourts.filter(value => value !== court);
  else if (draftCourts.length < booking.quantity) draftCourts = [...draftCourts, court];
  else {
    notify(`已選滿 ${booking.quantity} 面，請先取消一面。`);
    return;
  }
  render(`[data-court="${court}"]`);
}

function saveCourts(id) {
  const booking = bookings.find(item => item.id === id);
  if (booking?.status !== 'confirmed' || editingId !== id || draftCourts.length !== booking.quantity
    || draftCourts.some(court => conflicts(booking, court))) return;
  const courts = [...draftCourts].sort((a, b) => a - b);
  save(bookings.map(item => item.id === id ? { ...item, courts } : item));
  editingId = '';
  render(`[data-edit="${id}"]`);
  notify('場號已儲存。');
}

app.addEventListener('click', event => {
  const button = event.target.closest('button');
  if (!button || button.disabled) return;
  const { day: pickedDay, monthShift, startBooking, confirm, reject, edit, court, saveCourts: saveId, stopEdit } = button.dataset;
  const { weekDay, weekShift, openWeekDay } = button.dataset;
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
  } else if (startBooking !== undefined && (guideAccepted || guideChecked)) {
    if (!guideAccepted) acceptGuide();
    if (location.hash === '#booking') {
      render();
      window.scrollTo(0, 0);
    } else location.hash = 'booking';
  } else if (confirm) changeStatus(confirm, 'confirmed');
  else if (reject) changeStatus(reject, 'rejected');
  else if (edit) editCourts(edit);
  else if (court) toggleCourt(Number(court));
  else if (saveId) saveCourts(saveId);
  else if (stopEdit !== undefined) {
    const id = editingId;
    editingId = '';
    render(`[data-edit="${id}"]`);
  }
});

app.addEventListener('input', event => {
  const { id, value } = event.target;
  if (id === 'contact-name') contactName = value;
  else if (id === 'contact-phone') contactPhone = value;
});

app.addEventListener('submit', event => {
  if (event.target.id !== 'booking-form') return;
  event.preventDefault();
  submitBooking(event.target);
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
  } else return;
  if ((id === 'start-hour' || id === 'end-hour') && quantity > availableQuantity()) quantity = null;
  render(`#${id}`);
});

view.addEventListener('change', () => { location.hash = view.value === 'owner' ? 'owner' : bookingEntry(); });
window.addEventListener('hashchange', () => {
  editingId = '';
  render();
  window.scrollTo(0, 0);
});
render();
