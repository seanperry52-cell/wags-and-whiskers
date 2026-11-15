// ── Nav links (now inside hero) ─────────────────────────────────────────────
const navLinks = document.querySelector('.nav-links');

// ── Scroll-reveal (3D) ──────────────────────────────────────────────────────
const revealEls = document.querySelectorAll('.reveal');

const revealObserver = new IntersectionObserver((entries) => {
  entries.forEach(entry => {
    if (entry.isIntersecting) {
      entry.target.classList.add('in-view');
      revealObserver.unobserve(entry.target);
    }
  });
}, { threshold: 0.15 });

revealEls.forEach(el => revealObserver.observe(el));

// Jumping straight to a section via an anchor link (e.g. the "Book Now" nav
// button) can land on a tall .reveal section before the IntersectionObserver
// fires, leaving it stuck at opacity:0. Reveal the target immediately instead.
function revealTarget(hash) {
  if (!hash || hash === '#') return;
  const target = document.querySelector(hash);
  if (!target) return;
  target.querySelectorAll('.reveal').forEach(el => {
    el.classList.add('in-view');
    revealObserver.unobserve(el);
  });
  if (target.classList.contains('reveal')) {
    target.classList.add('in-view');
    revealObserver.unobserve(target);
  }
}

document.querySelectorAll('a[href^="#"]').forEach(link => {
  link.addEventListener('click', () => revealTarget(link.getAttribute('href')));
});

if (window.location.hash) revealTarget(window.location.hash);

// ── Parallax floating paws ─────────────────────────────────────────────────
const paws = document.querySelectorAll('.paw');

window.addEventListener('scroll', () => {
  const scrollY = window.scrollY;
  paws.forEach((paw, i) => {
    const speed = 0.15 + (i % 3) * 0.08;
    paw.style.transform = `translate3d(0, ${scrollY * speed}px, 0)`;
  });
}, { passive: true });

// ── 3D tilt on service/review cards ────────────────────────────────────────
document.querySelectorAll('.tilt-inner').forEach(card => {
  card.addEventListener('mousemove', (e) => {
    const rect = card.getBoundingClientRect();
    const x = e.clientX - rect.left;
    const y = e.clientY - rect.top;
    const centerX = rect.width / 2;
    const centerY = rect.height / 2;
    const rotateX = ((y - centerY) / centerY) * -8;
    const rotateY = ((x - centerX) / centerX) * 8;
    card.style.transform = `perspective(1000px) rotateX(${rotateX}deg) rotateY(${rotateY}deg) scale3d(1.03,1.03,1.03)`;
  });

  card.addEventListener('mouseleave', () => {
    card.style.transform = 'perspective(1000px) rotateX(0) rotateY(0) scale3d(1,1,1)';
  });
});

// ── Availability calendar ───────────────────────────────────────────────────
const BOOKING_API = 'https://desktop-rac3kc3.tail27701f.ts.net/wags-booking';

// Auto-update: the page is served no-store, but an already-open tab can still
// be running an old script. Compare our version against the published one and
// reload if it's stale (once per version, to avoid loops). This is why earlier
// booking-calendar fixes "didn't work" — the tab was still on old code.
const SITE_VERSION = '20261107dropinrange';
(function watchSiteVersion() {
  async function check() {
    try {
      const r = await fetch('version.txt?t=' + Date.now(), { cache: 'no-store' });
      if (!r.ok) return;
      const v = (await r.text()).trim();
      const key = 'wags_reloaded_' + v;
      if (v && v !== SITE_VERSION && !sessionStorage.getItem(key)) {
        sessionStorage.setItem(key, '1');
        location.reload();
      }
    } catch { /* offline / not reachable — ignore */ }
  }
  document.addEventListener('visibilitychange', () => { if (!document.hidden) check(); });
  window.addEventListener('focus', check);
  check();
})();

function ymd(year, month, day) {
  return `${year}-${String(month + 1).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
}

const calMonth = new Date();
calMonth.setDate(1);

// Tracks which day(s) the client has actually picked, so the calendar can
// highlight the whole chosen range (start..end) and re-renders (e.g.
// switching service type) don't lose the selection.
let selectedCalendarDate = null;
let selectedCalendarEndDate = null;
// Declared up here because renderCalendar() (below, called at load) reads it.
let dropInPlan = []; // multi-day drop-in: [{ date, times: [] }]
// Drop-ins pick days one of two ways: 'single' (tap each day) or 'range'
// (tap the first and last day; every open day between is added). In range
// mode, dropInRangeAnchor holds the first tap until the second one lands.
let dropInMode = 'single';
let dropInRangeAnchor = null;
let dayCarePlan = []; // Day Care: multiple separate days ["YYYY-MM-DD", ...]
// When several days are picked: same time(s) for every day, or per-day times.
let dropInSameTimes = true;
let dropInSharedTimes = []; // the shared time(s) when dropInSameTimes is true

const calendarTimePanel = document.getElementById('calendarTimePanel');
const calendarTimePanelSummary = document.getElementById('calendarTimePanelSummary');

function formatCalendarDate(dateStr) {
  const [y, m, d] = dateStr.split('-').map(Number);
  return new Date(y, m - 1, d).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });
}

// Reflects the current start/end selection above the time picker, and is
// also what reveals the panel in the first place -- it stays hidden until
// a date has actually been picked.
function updateCalendarTimePanel() {
  updateClearDatesBtn();
  const start = startDateInput.value;
  const isDrop = DROP_IN_SERVICES.has(serviceTypeSelect.value);
  // Drop-ins: the panel shows a time grid per selected day, so keep it open
  // whenever any day is selected (tracked in dropInPlan, not start/end).
  if (isDrop) {
    if (!dropInPlan.length) {
      calendarTimePanel.hidden = true;
      return;
    }
    calendarTimePanel.hidden = false;
    calendarTimePanelSummary.textContent = dropInRangeAnchor
      ? `Starting ${formatCalendarDate(dropInRangeAnchor)} — now tap the last day of your range (or pick times for just this day below).`
      : `${dropInPlan.length} day${dropInPlan.length === 1 ? '' : 's'} selected — pick the time(s) for each below.`;
    return;
  }
  // Day Care: multiple separate days, one drop-off/pick-up time for all.
  if (serviceTypeSelect.value === 'Day Care') {
    if (!dayCarePlan.length) {
      calendarTimePanel.hidden = true;
      return;
    }
    calendarTimePanel.hidden = false;
    calendarTimePanelSummary.textContent =
      `${dayCarePlan.length} day${dayCarePlan.length === 1 ? '' : 's'} selected — the same drop-off & pick-up time applies to each.`;
    return;
  }
  if (!start) {
    calendarTimePanel.hidden = true;
    return;
  }
  calendarTimePanel.hidden = false;
  const end = endDateInput.value;
  calendarTimePanelSummary.textContent = (end && end !== start)
    ? `Selected: ${formatCalendarDate(start)} – ${formatCalendarDate(end)}`
    : `Selected: ${formatCalendarDate(start)}`;
}

// A "Clear dates" reset — a guaranteed way to undo any selection (works for
// both the drop-in plan and an overnight/day-care range).
const clearDatesBtn = document.getElementById('clearDatesBtn');
function updateClearDatesBtn() {
  if (clearDatesBtn) clearDatesBtn.hidden = !(dropInPlan.length > 0 || dayCarePlan.length > 0 || startDateInput.value);
}
function clearDateSelection() {
  dropInPlan = [];
  dropInRangeAnchor = null;
  dayCarePlan = [];
  startDateInput.value = '';
  endDateInput.value = '';
  selectedCalendarDate = null;
  selectedCalendarEndDate = null;
  renderCalendar();
  if (DROP_IN_SERVICES.has(serviceTypeSelect.value)) renderDropInTimes();
  updateCalendarTimePanel();
  updatePriceEstimate();
}
if (clearDatesBtn) clearDatesBtn.addEventListener('click', clearDateSelection);

// Clicking an available day drives the real (hidden) startDate/endDate
// fields and re-runs their change handlers, which load/refresh the drop-in
// time slots in the panel below -- the calendar is the picker, not a
// separate read-only view. A second click on a later date completes a
// date range; clicking the start date again clears a previously-set end
// date back to a single day; any other click starts a fresh selection.
async function selectCalendarDate(dateStr) {
  // Drop-ins: in 'single' mode tapping a day toggles it in the multi-day
  // plan; in 'range' mode two taps fill every open day between them. Each
  // selected day gets its own time grid below (so different days can have
  // different times).
  if (DROP_IN_SERVICES.has(serviceTypeSelect.value)) {
    if (dropInMode === 'range') {
      ({ plan: dropInPlan, anchor: dropInRangeAnchor } = await nextDropInRange(dropInPlan, dropInRangeAnchor, dateStr, []));
    } else {
      const i = dropInPlan.findIndex((p) => p.date === dateStr);
      if (i >= 0) dropInPlan.splice(i, 1);
      else {
        // inherit = use the first day's times (default on for every added day).
        dropInPlan.push({ date: dateStr, times: [], inherit: true });
        dropInPlan.sort((a, b) => a.date.localeCompare(b.date));
      }
    }
    // Keep the hidden (required) startDate satisfied for form submit + pricing.
    startDateInput.value = dropInPlan[0] ? dropInPlan[0].date : '';
    endDateInput.value = '';
    selectedCalendarDate = null;
    selectedCalendarEndDate = null;
    renderCalendar();
    renderDropInTimes();
    updateCalendarTimePanel();
    updatePriceEstimate();
    // No auto-scroll: keep the calendar in view so more days can be tapped.
    return;
  }
  // Day Care: tap to toggle separate days (they don't have to be
  // consecutive) — each becomes its own single-day booking. Same drop-off /
  // pick-up time applies to every day (from the fields below).
  if (serviceTypeSelect.value === 'Day Care') {
    const i = dayCarePlan.indexOf(dateStr);
    if (i >= 0) dayCarePlan.splice(i, 1);
    else {
      dayCarePlan.push(dateStr);
      dayCarePlan.sort((a, b) => a.localeCompare(b));
    }
    // Keep the hidden (required) startDate satisfied for form submit + pricing.
    startDateInput.value = dayCarePlan[0] || '';
    endDateInput.value = '';
    selectedCalendarDate = null;
    selectedCalendarEndDate = null;
    renderCalendar();
    updateCalendarTimePanel();
    updatePriceEstimate();
    return;
  }
  // Overnight: a contiguous date range. Clicking a day toggles its
  // membership — clicking a selected day removes it (trimming the range from
  // that end, e.g. clicking the 28 of 22–28 leaves 22–27); clicking an
  // unselected day grows/forms the range; clicking the only selected day clears.
  let start = selectedCalendarDate;
  let end = selectedCalendarEndDate || selectedCalendarDate; // single day: start===end

  if (!start) {
    start = end = dateStr; // nothing picked -> single day
  } else if (dateStr < start) {
    start = dateStr; // earlier than range -> extend start
  } else if (dateStr > end) {
    end = dateStr; // later than range -> extend end
  } else if (dateStr === start && dateStr === end) {
    start = end = null; // clicked the only selected day -> clear
  } else if (dateStr === start) {
    start = addDaysStr(start, 1); // remove first day
  } else if (dateStr === end) {
    end = addDaysStr(end, -1); // remove last day
  } else {
    end = addDaysStr(dateStr, -1); // middle day -> trim the stay to end before it
  }

  setOvernightRange(start, end);
  updateCalendarTimePanel();
  updatePriceEstimate();
}

// The days from lo..hi that are open for a drop-in -- every day except ones
// Misti has fully blocked (an overnight/day-care booking doesn't stop a
// drop-in). Checked against the server because a range can span months the
// calendar hasn't loaded. If the check fails, keep every day; Misti still
// approves each request.
async function openDropInDays(lo, hi) {
  const days = dateRangeArray(lo, hi);
  try {
    const res = await fetch(`${BOOKING_API}/api/availability?from=${lo}&to=${hi}`);
    if (!res.ok) return days;
    const blocked = new Set((await res.json()).blocked || []);
    return days.filter((d) => !blocked.has(d));
  } catch {
    return days;
  }
}

// One tap on the calendar in drop-in 'range' mode. The first tap starts a
// range on that day (anchor); the second fills every open day between the
// two, in either order; tapping the lone start again clears it. The first
// day's chosen times carry over, and later days follow them by default.
async function nextDropInRange(plan, anchor, dateStr, defaultTimes) {
  const firstTimes = plan[0] && plan[0].times.length ? plan[0].times : [...defaultTimes];
  if (anchor && dateStr === anchor) return { plan: [], anchor: null };
  if (!anchor) return { plan: [{ date: dateStr, times: firstTimes, inherit: true }], anchor: dateStr };
  const [lo, hi] = dateStr < anchor ? [dateStr, anchor] : [anchor, dateStr];
  const days = await openDropInDays(lo, hi);
  return {
    plan: days.map((d, i) => ({ date: d, times: i === 0 ? firstTimes : [...defaultTimes], inherit: true })),
    anchor: null,
  };
}

const DROP_IN_MODE_HINTS = {
  single: 'Tap a day on the calendar. Need more days? Tap each one.',
  range: 'Tap the first day, then the last day — every open day in between is added with the same time(s).',
};

// Wires a "Single date / Date range" toggle. Returns paint(mode) so callers
// can reset it (e.g. on a service change) without firing onChange.
function setupDropInModeToggle(groupId, hintId, onChange) {
  const group = document.getElementById(groupId);
  const hint = document.getElementById(hintId);
  if (!group) return () => {};
  const btns = [...group.querySelectorAll('[data-dropin-mode]')];
  const paint = (mode) => {
    btns.forEach((b) => {
      const on = b.dataset.dropinMode === mode;
      b.classList.toggle('slot-selected', on);
      b.classList.toggle('slot-available', !on);
      b.setAttribute('aria-pressed', String(on));
    });
    if (hint) hint.textContent = DROP_IN_MODE_HINTS[mode];
  };
  btns.forEach((b) => b.addEventListener('click', () => {
    paint(b.dataset.dropinMode);
    onChange(b.dataset.dropinMode);
  }));
  paint('single');
  return paint;
}

// Shift a YYYY-MM-DD string by n days.
function addDaysStr(dateStr, n) {
  const [y, m, d] = dateStr.split('-').map(Number);
  const dt = new Date(y, m - 1, d + n);
  return ymd(dt.getFullYear(), dt.getMonth(), dt.getDate());
}

// Apply an overnight/day-care range to the hidden inputs + selection state and
// re-render. `start`/`end` may be null (cleared); a single day has start===end.
function setOvernightRange(start, end) {
  if (!start) {
    startDateInput.value = '';
    endDateInput.value = '';
    selectedCalendarDate = null;
    selectedCalendarEndDate = null;
  } else {
    const single = !end || end === start;
    startDateInput.value = start;
    endDateInput.value = single ? '' : end;
    endDateInput.min = start;
    selectedCalendarDate = start;
    selectedCalendarEndDate = single ? null : end;
  }
  renderCalendar();
}

async function renderCalendar() {
  const calEl = document.getElementById('availabilityCalendar');
  const monthLabel = document.getElementById('calMonthLabel');
  const year = calMonth.getFullYear();
  const month = calMonth.getMonth();
  monthLabel.textContent = calMonth.toLocaleDateString('en-US', { month: 'long', year: 'numeric' });

  const daysInMonth = new Date(year, month + 1, 0).getDate();
  const firstWeekday = new Date(year, month, 1).getDay();
  const from = ymd(year, month, 1);
  const to = ymd(year, month, daysInMonth);

  let availability = { blocked: [], booked: [] };
  try {
    const res = await fetch(`${BOOKING_API}/api/availability?from=${from}&to=${to}`);
    if (res.ok) availability = await res.json();
  } catch (err) {
    // booking server unreachable — show calendar without availability data
  }

  const blockedSet = new Set(availability.blocked || []);
  const bookedSet = new Set(availability.booked || []);
  const todayStr = ymd(new Date().getFullYear(), new Date().getMonth(), new Date().getDate());

  // Overnight/Day Care bookings take up Misti's whole day, but a Drop-In
  // visit or walk only needs a short time slot, so those days still show
  // as available when Drop-In is the selected service.
  const serviceType = document.getElementById('serviceType').value;
  const isDropIn = DROP_IN_SERVICES.has(serviceType);

  calEl.innerHTML = '';
  ['S', 'M', 'T', 'W', 'T', 'F', 'S'].forEach(d => {
    const cell = document.createElement('div');
    cell.className = 'cal-weekday';
    cell.textContent = d;
    calEl.appendChild(cell);
  });
  for (let i = 0; i < firstWeekday; i++) calEl.appendChild(document.createElement('div'));
  for (let day = 1; day <= daysInMonth; day++) {
    const dateStr = ymd(year, month, day);
    const cell = document.createElement('div');
    cell.className = 'cal-day';
    cell.dataset.date = dateStr;
    if (dateStr === todayStr) cell.classList.add('cal-today');
    const unavailableForService = blockedSet.has(dateStr) || (bookedSet.has(dateStr) && !isDropIn);
    if (unavailableForService) cell.classList.add('cal-unavailable');
    else cell.classList.add('cal-available');
    // Highlight the whole chosen range so an overnight/day-care client can
    // see at a glance whether every night in between is actually open --
    // an unavailable day keeps its red/strikethrough styling instead of
    // being painted over, so it still stands out within the range.
    const inSelectedRange = !unavailableForService && selectedCalendarDate && (
      selectedCalendarEndDate
        ? dateStr >= selectedCalendarDate && dateStr <= selectedCalendarEndDate
        : dateStr === selectedCalendarDate
    );
    if (inSelectedRange) cell.classList.add('cal-selected');
    // Days already added to a multi-day drop-in / day-care request stay highlighted.
    if (!unavailableForService && (
      (isDropIn && dropInPlan.some((p) => p.date === dateStr)) ||
      (serviceType === 'Day Care' && dayCarePlan.includes(dateStr))
    )) {
      cell.classList.add('cal-planned');
    }
    cell.textContent = day;
    if (!unavailableForService) {
      cell.addEventListener('click', () => selectCalendarDate(dateStr));
    }
    calEl.appendChild(cell);
  }
}

document.getElementById('calPrev').addEventListener('click', () => {
  calMonth.setMonth(calMonth.getMonth() - 1);
  renderCalendar();
});
document.getElementById('calNext').addEventListener('click', () => {
  calMonth.setMonth(calMonth.getMonth() + 1);
  renderCalendar();
});
renderCalendar();

// ── Drop-in visit time slots ────────────────────────────────────────────
// Each drop-in visit books a single 30-minute slot.
const DROP_IN_SERVICES = new Set(['Drop-In Visit']);

const serviceTypeSelect = document.getElementById('serviceType');
const startDateInput = document.getElementById('startDate');
const startTimeGroup = document.getElementById('startTimeGroup');
const startTimeLabel = document.getElementById('startTimeLabel');
const startTimeInput = document.getElementById('startTime');
const endTimeGroup = document.getElementById('endTimeGroup');
const endTimeInput = document.getElementById('endTime');
const dropinSlotsGroup = document.getElementById('dropinSlotsGroup');
const dropinSlots = document.getElementById('dropinSlots');
const endDateInput = document.getElementById('endDate');
const scheduleFields = document.getElementById('scheduleFields');

// ── Add Pet Profile (multi-pet bookings) ────────────────────────────────
const PET_PROFILE_FIELDS = [
  'petName', 'petType', 'petBreed', 'petAge', 'petWeight', 'petVaccDate',
  'feeding', 'medications', 'petAllergies', 'petBehavior', 'petFavorites',
];

const petProfilesContainer = document.getElementById('petProfiles');
const addPetBtn = document.getElementById('addPetBtn');
const addPetBtnSchedule = document.getElementById('addPetBtnSchedule');
const schedulePetRows = document.getElementById('schedulePetRows');
let petProfileCount = 1;

// Removes both halves of an added pet (the Pet Profile tab block and its
// mirrored Name/Age row on the Date & Service tab) and refreshes the price
// estimate, since it depends on how many pets are currently on the form.
function removePet(index) {
  petProfilesContainer.querySelector(`[data-pet-index="${index}"]`)?.remove();
  schedulePetRows.querySelector(`[data-pet-index="${index}"]`)?.remove();
  updatePriceEstimate();
}

// Adds a new pet: a full field block on the Pet Profile tab, plus a
// lightweight Name/Age row right under the first pet on the Date & Service
// tab (mirrored into the Pet Profile block the same way the first pet's
// schedule-tab fields mirror into #petName/#petAge).
function addPetProfileBlock() {
  petProfileCount++;
  const index = petProfileCount;
  const template = petProfilesContainer.children[0];
  const block = template.cloneNode(true);
  block.dataset.petIndex = index;

  block.querySelectorAll('[id]').forEach(el => { el.id = `${el.id}_${index}`; });
  block.querySelectorAll('label[for]').forEach(label => {
    label.setAttribute('for', `${label.getAttribute('for')}_${index}`);
  });
  block.querySelectorAll('input, textarea, select').forEach(el => {
    el.name = `${el.name}_${index}`;
    if (el.tagName === 'SELECT') el.selectedIndex = 0;
    else el.value = '';
  });

  const heading = document.createElement('h4');
  heading.className = 'pet-profile-heading';
  heading.textContent = `Pet #${index}`;
  block.insertBefore(heading, block.firstChild);

  const removeBtn = document.createElement('button');
  removeBtn.type = 'button';
  removeBtn.className = 'btn btn-outline remove-pet-btn';
  removeBtn.textContent = 'Remove This Pet';
  removeBtn.addEventListener('click', () => removePet(index));
  block.appendChild(removeBtn);

  petProfilesContainer.appendChild(block);

  const row = document.createElement('div');
  row.className = 'form-row schedule-pet-row';
  row.dataset.petIndex = index;
  row.innerHTML = `
    <div class="form-group">
      <label for="schedulePetName_${index}">Pet's Name</label>
      <input type="text" id="schedulePetName_${index}" placeholder="e.g. Leo" />
    </div>
    <div class="form-group">
      <label for="schedulePetAge_${index}">Pet's Age</label>
      <input type="text" id="schedulePetAge_${index}" placeholder="e.g. 3 years, 8 months" />
    </div>`;
  const rowRemoveBtn = document.createElement('button');
  rowRemoveBtn.type = 'button';
  rowRemoveBtn.className = 'btn btn-outline remove-pet-btn';
  rowRemoveBtn.textContent = 'Remove This Pet';
  rowRemoveBtn.addEventListener('click', () => removePet(index));
  row.appendChild(rowRemoveBtn);
  schedulePetRows.appendChild(row);

  const nameInput = row.querySelector(`#schedulePetName_${index}`);
  const ageInput = row.querySelector(`#schedulePetAge_${index}`);
  const realNameInput = block.querySelector(`#petName_${index}`);
  const realAgeInput = block.querySelector(`#petAge_${index}`);
  nameInput.addEventListener('input', () => { realNameInput.value = nameInput.value; });
  ageInput.addEventListener('input', () => { realAgeInput.value = ageInput.value; });

  updatePriceEstimate();
}

addPetBtn.addEventListener('click', addPetProfileBlock);
addPetBtnSchedule.addEventListener('click', addPetProfileBlock);

// Gathers the additional pet profiles (index 2+) as an array of field
// objects, for inclusion in the booking payload alongside the primary
// pet's top-level petName/petType/etc fields.
function collectAdditionalPets() {
  const blocks = [...petProfilesContainer.children].slice(1);
  return blocks.map(block => {
    const pet = {};
    for (const field of PET_PROFILE_FIELDS) {
      const el = block.querySelector(`[name^="${field}_"]`);
      if (el) pet[field] = el.value;
    }
    return pet;
  });
}

// Enumerates every date from start to end (inclusive), both "YYYY-MM-DD" strings.
function dateRangeArray(startStr, endStr) {
  const dates = [];
  const cur = new Date(`${startStr}T00:00:00`);
  const end = new Date(`${endStr}T00:00:00`);
  while (cur <= end) {
    dates.push(ymd(cur.getFullYear(), cur.getMonth(), cur.getDate()));
    cur.setDate(cur.getDate() + 1);
  }
  return dates;
}

// Drop-off / pick-up time pickers offer the same 7:00 AM – 9:00 PM,
// 30-minute slot options as the drop-in time picker.
function populateTimeOptions(select) {
  select.innerHTML = '';
  const placeholder = document.createElement('option');
  placeholder.value = '';
  placeholder.disabled = true;
  placeholder.selected = true;
  placeholder.textContent = 'Select a time';
  select.appendChild(placeholder);
  for (let mins = 7 * 60; mins <= 21 * 60; mins += 30) {
    const h = String(Math.floor(mins / 60)).padStart(2, '0');
    const m = String(mins % 60).padStart(2, '0');
    const time = `${h}:${m}`;
    const opt = document.createElement('option');
    opt.value = time;
    opt.textContent = formatTime(time);
    select.appendChild(opt);
  }
}
populateTimeOptions(startTimeInput);
populateTimeOptions(endTimeInput);

// A drop-in visit can cover several check-ins on the same day, so the
// slot picker allows selecting more than one time slot.
let selectedSlots = new Set();

async function renderTimeSlots() {
  const date = startDateInput.value;

  if (!date) {
    dropinSlots.innerHTML = '<p class="slots-loading">Pick a date above to see open times.</p>';
    return;
  }

  dropinSlots.innerHTML = '<p class="slots-loading">Loading times…</p>';
  try {
    const res = await fetch(`${BOOKING_API}/api/availability/slots?date=${date}`);
    if (!res.ok) throw new Error(`Server returned ${res.status}`);
    const data = await res.json();
    dropinSlots.innerHTML = '';
    (data.slots || []).forEach(s => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = `slot-btn ${s.available ? 'slot-available' : 'slot-booked'}`;
      btn.textContent = formatTime(s.time);
      btn.disabled = !s.available;
      if (selectedSlots.has(s.time)) btn.classList.add('slot-selected');
      btn.addEventListener('click', () => {
        if (selectedSlots.has(s.time)) {
          selectedSlots.delete(s.time);
          btn.classList.remove('slot-selected');
        } else {
          selectedSlots.add(s.time);
          btn.classList.add('slot-selected');
        }
        updatePriceEstimate();
      });
      dropinSlots.appendChild(btn);
    });
  } catch (err) {
    dropinSlots.innerHTML = `<p class="slots-error">Could not load times (${err.message || err}) — <button type="button" id="retryTimeSlots" class="btn btn-outline">Try again</button></p>`;
    document.getElementById('retryTimeSlots')?.addEventListener('click', renderTimeSlots);
  }
}

// ── Multi-day drop-in plan ──────────────────────────────────────────────
// Each drop-in day is requested as its own booking row (the server has no
// per-day-times concept on one row); a generated group_id ties them so admin
// + the app show them as a single request. The plan lets a client stack up
// several days, each with its own time(s), before sending. (dropInPlan itself
// is declared near the top so renderCalendar can read it at load.)
const addDropInDayBtn = document.getElementById('addDropInDay');
const dropInPlanList = document.getElementById('dropInPlanList');

function genGroupId() {
  return `grp_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
}

// Add/replace a day's times in a plan, keeping it date-sorted.
function upsertPlanDay(plan, date, times) {
  const existing = plan.find((p) => p.date === date);
  if (existing) existing.times = times;
  else plan.push({ date, times });
  plan.sort((a, b) => a.date.localeCompare(b.date));
}

function renderPlanList(listEl, plan, onRemove) {
  if (!plan.length) {
    listEl.innerHTML = '';
    return;
  }
  listEl.innerHTML = '<p class="dropin-plan__title">Days in this request:</p>';
  plan.forEach((p) => {
    const row = document.createElement('div');
    row.className = 'dropin-plan__row';
    const label = document.createElement('span');
    label.className = 'dropin-plan__day';
    label.textContent = `${formatCalendarDate(p.date)} — ${p.times.map(formatTime).join(', ')}`;
    const rm = document.createElement('button');
    rm.type = 'button';
    rm.className = 'dropin-plan__remove';
    rm.textContent = 'Remove';
    rm.addEventListener('click', () => onRemove(p.date));
    row.appendChild(label);
    row.appendChild(rm);
    listEl.appendChild(row);
  });
}

// The old "Add this day" button + summary list aren't used by the per-day-grid
// model (each selected day shows its own grid). Hide them if present.
if (addDropInDayBtn) addDropInDayBtn.style.display = 'none';
if (dropInPlanList) dropInPlanList.style.display = 'none';

// Remove a day from the plan (used by the chips' remove buttons and the
// calendar toggle) and refresh everything that depends on the selection.
function removeDropInDay(date) {
  dropInPlan = dropInPlan.filter((p) => p.date !== date);
  dropInRangeAnchor = null; // a half-picked range ends once a day is removed
  startDateInput.value = dropInPlan[0] ? dropInPlan[0].date : '';
  endDateInput.value = '';
  renderCalendar();
  renderDropInTimes();
  updateCalendarTimePanel();
  updatePriceEstimate();
}

// Build a row of removable chips for the selected days, so a wrongly-picked
// day can always be deselected right here (not only on the calendar).
function buildDayChips(plan, onRemove) {
  const wrap = document.createElement('div');
  wrap.className = 'dropin-chips';
  plan.forEach((p) => {
    const chip = document.createElement('span');
    chip.className = 'dropin-chip';
    chip.textContent = formatCalendarDate(p.date);
    const x = document.createElement('button');
    x.type = 'button';
    x.className = 'dropin-chip__x';
    x.setAttribute('aria-label', `Remove ${p.date}`);
    x.textContent = '×';
    x.addEventListener('click', () => onRemove(p.date));
    chip.appendChild(x);
    wrap.appendChild(chip);
  });
  return wrap;
}

// The "same times for all days?" toggle, shown only when 2+ days are picked.
function buildSameTimesToggle(currentVal, onChange) {
  const wrap = document.createElement('div');
  wrap.className = 'same-times-toggle';
  const q = document.createElement('p');
  q.className = 'same-times-toggle__q';
  q.textContent = 'Use the same time(s) for every day?';
  wrap.appendChild(q);
  const opts = document.createElement('div');
  opts.className = 'same-times-toggle__opts';
  [['Yes — same times', true], ['No — pick per day', false]].forEach(([label, val]) => {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = `slot-btn ${currentVal === val ? 'slot-selected' : 'slot-available'}`;
    b.textContent = label;
    b.addEventListener('click', () => onChange(val));
    opts.appendChild(b);
  });
  wrap.appendChild(opts);
  return wrap;
}

// "Jul 29, Wed" heading; "Jul 29" short label for the inherit toggle.
function dayHeading(date) {
  const [y, m, d] = date.split('-').map(Number);
  const dt = new Date(y, m - 1, d);
  const md = dt.toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
  const wd = dt.toLocaleDateString('en-US', { weekday: 'short' });
  return `${md}, ${wd}`;
}
function shortDay(date) {
  const [y, m, d] = date.split('-').map(Number);
  return new Date(y, m - 1, d).toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
}

// A "Use same drop-in times as <first day>" on/off switch for a follow-on day.
function buildInheritToggle(day, firstLabel, onChange) {
  const row = document.createElement('label');
  row.className = 'inherit-toggle';
  const span = document.createElement('span');
  span.textContent = `Use same drop-in times as ${firstLabel}`;
  const input = document.createElement('input');
  input.type = 'checkbox';
  input.className = 'inherit-switch';
  input.checked = day.inherit !== false;
  input.addEventListener('change', () => {
    day.inherit = input.checked;
    onChange();
  });
  row.appendChild(span);
  row.appendChild(input);
  return row;
}

// One section per selected day. The first day picks times; each later day has
// a "use same times as the first day" toggle (on by default), and only shows
// its own horizontally-scrolling time chips when that toggle is off.
function renderDropInTimes() {
  if (!dropInPlan.length) {
    dropinSlots.innerHTML =
      '<p class="slots-loading">Tap one or more days on the calendar above to pick drop-in times.</p>';
    return;
  }
  dropinSlots.innerHTML = '';
  const firstLabel = shortDay(dropInPlan[0].date);
  dropInPlan.forEach((day, i) => {
    const section = document.createElement('div');
    section.className = 'dropin-day';

    const head = document.createElement('div');
    head.className = 'dropin-day__head';
    const title = document.createElement('span');
    title.className = 'dropin-day__date';
    title.textContent = dayHeading(day.date);
    const rm = document.createElement('button');
    rm.type = 'button';
    rm.className = 'dropin-plan__remove';
    rm.textContent = 'Remove';
    rm.addEventListener('click', () => removeDropInDay(day.date));
    head.appendChild(title);
    head.appendChild(rm);
    section.appendChild(head);

    const sub = document.createElement('p');
    sub.className = 'dropin-day__sub';
    sub.textContent = 'Add one or more drop-in times';
    section.appendChild(sub);

    if (i > 0) section.appendChild(buildInheritToggle(day, firstLabel, () => { renderDropInTimes(); updatePriceEstimate(); }));

    if (i === 0 || day.inherit === false) {
      const grid = document.createElement('div');
      grid.className = 'dropin-slots dropin-day__slots';
      grid.innerHTML = '<p class="slots-loading">Loading times…</p>';
      section.appendChild(grid);
      loadDropInDaySlots(day, grid);
    }
    dropinSlots.appendChild(section);
  });
}

// The effective times for a day within a plan: a follow-on day with its toggle
// on uses the first day's times; otherwise its own.
function effTimesFor(plan, day, i) {
  return i > 0 && day.inherit !== false ? plan[0].times : day.times;
}
function effectiveTimes(day, i) {
  return effTimesFor(dropInPlan, day, i);
}

// Render a slot grid backed by a times array; `availableTimes` (a Set) decides
// which slots are enabled. Tapping toggles the time in `times`.
function renderSlotGrid(grid, allTimes, availableTimes, times, onChange) {
  grid.innerHTML = '';
  allTimes.forEach((t) => {
    const ok = availableTimes.has(t);
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = `slot-btn ${ok ? 'slot-available' : 'slot-booked'}`;
    btn.textContent = formatTime(t);
    btn.disabled = !ok;
    if (times.includes(t)) btn.classList.add('slot-selected');
    btn.addEventListener('click', () => {
      const i = times.indexOf(t);
      if (i >= 0) {
        times.splice(i, 1);
        btn.classList.remove('slot-selected');
      } else {
        times.push(t);
        btn.classList.add('slot-selected');
      }
      if (onChange) onChange();
    });
    grid.appendChild(btn);
  });
}

async function loadDropInDaySlots(day, grid) {
  try {
    const res = await fetch(`${BOOKING_API}/api/availability/slots?date=${day.date}`);
    if (!res.ok) throw new Error(`Server returned ${res.status}`);
    const data = await res.json();
    const all = (data.slots || []).map((s) => s.time);
    const avail = new Set((data.slots || []).filter((s) => s.available).map((s) => s.time));
    renderSlotGrid(grid, all, avail, day.times, updatePriceEstimate);
  } catch (err) {
    grid.innerHTML = '<p class="slots-error">Could not load times — please try again.</p>';
  }
}

// Same-times mode: a slot is offered only if it's open on EVERY selected day.
async function loadSharedDropInSlots(grid) {
  try {
    const datasets = await Promise.all(
      dropInPlan.map((p) =>
        fetch(`${BOOKING_API}/api/availability/slots?date=${p.date}`).then((r) => {
          if (!r.ok) throw new Error('bad');
          return r.json();
        })
      )
    );
    const all = (datasets[0]?.slots || []).map((s) => s.time);
    const avail = new Set(
      all.filter((t) =>
        datasets.every((d) => (d.slots || []).some((s) => s.time === t && s.available))
      )
    );
    // Drop any shared picks that aren't open on every day.
    dropInSharedTimes = dropInSharedTimes.filter((t) => avail.has(t));
    renderSlotGrid(grid, all, avail, dropInSharedTimes, updatePriceEstimate);
  } catch (err) {
    grid.innerHTML = '<p class="slots-error">Could not load times — please try again.</p>';
  }
}

// Switching between Single date / Date range starts the day selection over.
const dropInModeGroup = document.getElementById('dropInModeGroup');
const paintDropInMode = setupDropInModeToggle('dropInModeGroup', 'dropInModeHint', (mode) => {
  dropInMode = mode;
  clearDateSelection();
});

function updateTimeFields() {
  const serviceType = serviceTypeSelect.value;
  const isDropIn = DROP_IN_SERVICES.has(serviceType);
  const isOvernight = serviceType === 'Overnight Stay';
  const isDayCare = serviceType === 'Day Care';

  // Every service change starts drop-ins back on Single date.
  if (dropInModeGroup) dropInModeGroup.hidden = !isDropIn;
  dropInMode = 'single';
  dropInRangeAnchor = null;
  paintDropInMode('single');

  if (isOvernight || isDayCare) {
    startTimeGroup.hidden = false;
    startTimeLabel.textContent = 'Drop-off Time';
    endTimeGroup.hidden = false;
    dropinSlotsGroup.hidden = true;
    dropinSlots.innerHTML = '';
    // Leaving drop-in: drop any drop-in day plan. Day Care keeps its own plan.
    dropInPlan = [];
    if (!isDayCare) dayCarePlan = [];
  } else if (isDropIn) {
    startTimeGroup.hidden = true;
    endTimeGroup.hidden = true;
    endTimeInput.value = '';
    dropinSlotsGroup.hidden = false;
    dropInPlan = [];
    dayCarePlan = [];
    dropInSameTimes = true;
    dropInSharedTimes = [];
    startDateInput.value = '';
    endDateInput.value = '';
    renderDropInTimes();
  } else {
    startTimeGroup.hidden = false;
    startTimeLabel.textContent = 'Preferred Time';
    endTimeGroup.hidden = true;
    endTimeInput.value = '';
    dropinSlotsGroup.hidden = true;
    dropinSlots.innerHTML = '';
    dropInPlan = [];
    dayCarePlan = [];
  }
}

serviceTypeSelect.addEventListener('change', () => {
  startTimeInput.value = '';
  // The three services pick dates differently (drop-in plan, day-care days,
  // overnight range), so start from a clean selection on every switch.
  dropInPlan = [];
  dayCarePlan = [];
  selectedCalendarDate = null;
  selectedCalendarEndDate = null;
  startDateInput.value = '';
  endDateInput.value = '';
  updateTimeFields();
  updateDistancePricing().then(updatePriceEstimate);
  renderCalendar();
  updateCalendarTimePanel();
});
startDateInput.addEventListener('change', () => {
  startTimeInput.value = '';
  selectedCalendarDate = startDateInput.value || null;
  // Keep the end-selection state in sync with the field. Without this, starting
  // a fresh single selection (which clears endDate) left a STALE
  // selectedCalendarEndDate behind, so the next click misbehaved and dates
  // couldn't be deselected/changed without refreshing the page.
  selectedCalendarEndDate = endDateInput.value || null;
  // End date can't be before the (possibly new) start date -- this also
  // nudges native date pickers to open showing the same month as the
  // start date instead of whatever month they last happened to be on.
  endDateInput.min = startDateInput.value || '';
  if (endDateInput.value && startDateInput.value && endDateInput.value < startDateInput.value) {
    endDateInput.value = '';
    selectedCalendarEndDate = null;
  }
  renderCalendar();
  if (DROP_IN_SERVICES.has(serviceTypeSelect.value)) {
    renderDropInTimes();
  }
  updatePriceEstimate();
  updateCalendarTimePanel();
});
endDateInput.addEventListener('change', () => {
  if (startDateInput.value && endDateInput.value && endDateInput.value < startDateInput.value) {
    alert('End date cannot be before the start date.');
    endDateInput.value = '';
    selectedCalendarEndDate = null;
    renderCalendar();
    updateCalendarTimePanel();
    return;
  }
  selectedCalendarEndDate = endDateInput.value || null;
  renderCalendar();
  updatePriceEstimate();
  updateCalendarTimePanel();
});
startTimeInput.addEventListener('change', updatePriceEstimate);
endTimeInput.addEventListener('change', updatePriceEstimate);
startDateInput.required = true;
updateTimeFields();

// ── Booking form -> email + pre-filled printable contract ──────────────────
const bookingForm = document.getElementById('bookingForm');

// ── Returning-client lookup ─────────────────────────────────────────────────
// Once both email and phone are filled in, check whether this is a returning
// client and pre-fill their saved vet/emergency/pet info so they don't have
// to re-enter it on every booking.
const ownerEmailInput = document.getElementById('ownerEmail');
const ownerPhoneInput = document.getElementById('ownerPhone');
const returningClientNote = document.getElementById('returningClientNote');
// Remember the last email|phone we looked up so we re-check when the client
// corrects their number, but don't hammer the endpoint on every blur.
let lastLookupKey = '';

// A prominent "you already have a profile — sign in" banner, injected once
// right after the phone field and shown when the entered phone matches an
// existing client.
let returningBanner = null;
function showReturningBanner(name, phone) {
  if (!returningBanner) {
    returningBanner = document.createElement('div');
    returningBanner.id = 'returningClientBanner';
    returningBanner.className = 'returning-banner';
    returningClientNote.insertAdjacentElement('afterend', returningBanner);
  }
  const who = name ? name.split(' ')[0] : 'there';
  returningBanner.innerHTML = '';
  const p = document.createElement('p');
  p.textContent = `Welcome back, ${who}! It looks like you already have a profile with us. Please sign in instead of filling this out again — your pets, address and details are already saved.`;
  const btn = document.createElement('button');
  btn.type = 'button';
  btn.className = 'btn btn-primary';
  btn.textContent = 'Sign in instead →';
  btn.addEventListener('click', () => {
    const signInPhone = document.getElementById('signInPhone');
    if (signInPhone) signInPhone.value = phone;
    closeBookingModal();
    showSignInStatus('');
    openPetSignInModal();
    const petNameEl = document.getElementById('signInPetName');
    if (petNameEl) petNameEl.focus();
  });
  returningBanner.appendChild(p);
  returningBanner.appendChild(btn);
  returningBanner.hidden = false;
}
function hideReturningBanner() {
  if (returningBanner) returningBanner.hidden = true;
}

async function tryReturningClientLookup() {
  const email = ownerEmailInput.value.trim();
  const phone = ownerPhoneInput.value.trim();
  // Phone alone is enough to recognise a returning client now — an existing
  // profile may have no email on file, or a different one.
  if (!phone) return;
  const key = email.toLowerCase() + '|' + phone.replace(/\D/g, '');
  if (key === lastLookupKey) return;
  lastLookupKey = key;

  try {
    const qs = new URLSearchParams({ phone });
    if (email) qs.set('email', email);
    const res = await fetch(`${BOOKING_API}/api/client-lookup?${qs.toString()}`);
    if (!res.ok) return;
    const data = await res.json();
    if (!data.found) { hideReturningBanner(); return; }

    const fillIfEmpty = (el, value) => {
      if (el && !el.value && value) el.value = value;
    };

    fillIfEmpty(addressInput, data.address);
    for (const [k, value] of Object.entries(data.fields || {})) {
      const el = bookingForm.elements[k];
      if (!el) continue;
      if (el.tagName === 'SELECT' || el.type === 'date') {
        if (!el.value) el.value = value;
      } else {
        fillIfEmpty(el, value);
      }
    }

    if (addressInput.value) updateDistancePricing();

    if (data.existingClient) {
      // They already have a saved profile — steer them to sign in rather than
      // creating a second one.
      returningClientNote.textContent = '';
      showReturningBanner(data.ownerName, phone);
    } else {
      hideReturningBanner();
      returningClientNote.textContent = "Welcome back! We've filled in your saved info — please review and update anything that's changed.";
    }
  } catch {
    // lookup is a convenience feature — fail silently
  }
}

ownerEmailInput.addEventListener('blur', tryReturningClientLookup);
ownerPhoneInput.addEventListener('blur', tryReturningClientLookup);

// Base rates, pulled from the Rates & Pricing section
const RATE_INFO = {
  'Drop-In Visit':             { rate: 16, unit: 'per visit (30 min, under 5 mi — see Rates & Pricing for other options)' },
  'Overnight Stay':            { rate: 45, unit: 'per night' },
  'Day Care':                  { rate: 40, unit: 'per day' },
};

// ── Distance-based drop-in pricing ──────────────────────────────────────────
const DROP_IN_RATES = { near: 16, far: 18 };
const DROP_IN_EXTENDED_RATES = { near: 15, far: 17 }; // 14+ visits / ongoing recurring clients
const PUPPY_ADDON = 4; // drop-in puppy add-on
const OVERNIGHT_PUPPY_RATE = 50;
const OVERNIGHT_OVER_24H_FEE = 20;
const MAX_SERVICE_MILES = 10;

// "Additional Dog" line items from the Rates & Pricing table -- each extra
// pet beyond the first adds this flat amount per night/day/visit on top of
// the base per-service rate (e.g. Overnight: $45 + $30 = $75 for 2 dogs).
const ADDITIONAL_DOG_ADDON = {
  'Overnight Stay': 30,
  'Day Care': 25,
};

// Pet Profile "Age" is free text (e.g. "8 weeks", "5 months", "2", "3 years") —
// treat anything under 1 year old as a puppy/kitten for pricing.
function isPuppyAge(ageText) {
  const text = String(ageText || '').toLowerCase().trim();
  if (!text) return false;
  if (text.includes('puppy') || text.includes('kitten')) return true;
  const match = text.match(/(\d+(?:\.\d+)?)/);
  if (!match) return false;
  const num = parseFloat(match[1]);
  if (text.includes('week')) return true;
  if (text.includes('month')) return num < 12;
  return num < 1; // bare number or "years"/"yr" — assume years
}

// Overnight stays beyond full 24-hour blocks (drop-off time earlier in the
// day than pick-up time) incur a flat over-24-hour fee.
function overnightExtraHours(d, nights) {
  if (!d.startTime || !d.endTime || !d.startDate || !d.endDate) return 0;
  const start = new Date(`${d.startDate}T${d.startTime}:00`);
  const end = new Date(`${d.endDate}T${d.endTime}:00`);
  const totalHours = (end - start) / 3600000;
  const extra = totalHours - nights * 24;
  return extra > 0.01 ? extra : 0;
}

const addressInput = document.getElementById('address');
const addressDistanceNote = document.getElementById('addressDistanceNote');
const distanceMilesInput = document.getElementById('distanceMiles');

let addressOutOfRange = false;

async function updateDistancePricing() {
  const address = addressInput.value.trim();
  addressOutOfRange = false;
  addressDistanceNote.classList.remove('distance-out-of-range');

  if (!DROP_IN_SERVICES.has(serviceTypeSelect.value)) {
    addressDistanceNote.textContent = '';
    distanceMilesInput.value = '';
    return;
  }

  if (!address) {
    addressDistanceNote.textContent = '';
    distanceMilesInput.value = '';
    return;
  }

  addressDistanceNote.textContent = 'Checking distance for drop-in pricing…';
  try {
    const res = await fetch(`${BOOKING_API}/api/distance?address=${encodeURIComponent(address)}`);
    const data = await res.json();
    if (!res.ok || data.miles == null) {
      addressDistanceNote.textContent = "Couldn't calculate driving distance — drop-in rate will be confirmed at booking.";
      distanceMilesInput.value = '';
      return;
    }
    const miles = data.miles;
    distanceMilesInput.value = miles.toFixed(2);

    if (miles > MAX_SERVICE_MILES) {
      addressOutOfRange = true;
      addressDistanceNote.textContent =
        `This address is approx. ${miles.toFixed(1)} mi from Misti's home, which is outside our ${MAX_SERVICE_MILES}-mile service area for drop-in visits. Please contact us directly to discuss options.`;
      addressDistanceNote.classList.add('distance-out-of-range');
      return;
    }

    const isFar = miles >= 5;
    const rate = isFar ? DROP_IN_RATES.far : DROP_IN_RATES.near;
    RATE_INFO['Drop-In Visit'] = {
      rate,
      unit: `per visit (30 min, ${isFar ? '5+' : 'under 5'} mi from Misti's home)`,
    };
    addressDistanceNote.textContent =
      `Approx. ${miles.toFixed(1)} mi from Misti's home — Drop-In rate: $${rate}/visit (30 min)`;
  } catch {
    addressDistanceNote.textContent = '';
    distanceMilesInput.value = '';
  }
}

addressInput.addEventListener('blur', async () => {
  await updateDistancePricing();
  updatePriceEstimate();
});

// ── Live price preview (Date & Service tab) ─────────────────────────────────
const schedulePetNameInput = document.getElementById('schedulePetName');
const schedulePetAgeInput = document.getElementById('schedulePetAge');
const priceEstimateEl = document.getElementById('priceEstimate');

// Lightweight live price preview shown right under the pet name/age fields
// on the Date & Service tab, as soon as there's enough info to compute one --
// mirrors buildContractHtml's pricing rules, including the additional-dog
// addon once a second (or third, etc.) pet has been added via the +Add
// Another Pet button here. The full, authoritative price is still computed
// at contract-build time once every Pet Profile field is filled in.
function updatePriceEstimate() {
  const serviceType = serviceTypeSelect.value;
  const startDate = startDateInput.value;
  const isDropInService = serviceType === 'Drop-In Visit';
  // Drop-ins can have a plan of days even with no "current" date selected.
  const isDayCareService = serviceType === 'Day Care';
  if (!serviceType || addressOutOfRange ||
      (!startDate && !(isDropInService && dropInPlan.length) && !(isDayCareService && dayCarePlan.length))) {
    priceEstimateEl.hidden = true;
    return;
  }
  const endDate = endDateInput.value;
  const isPuppy = isPuppyAge(schedulePetAgeInput.value);
  const nights = nightsBetween(startDate, endDate);
  const additionalDogCount = petProfilesContainer.children.length - 1;
  const additionalDogAddon = (ADDITIONAL_DOG_ADDON[serviceType] ?? 0) * additionalDogCount;
  const additionalDogNote = additionalDogAddon
    ? ` (incl. $${(ADDITIONAL_DOG_ADDON[serviceType] ?? 0).toFixed(2)} x ${additionalDogCount} additional dog${additionalDogCount > 1 ? 's' : ''})`
    : '';
  let text = '';

  if (serviceType === 'Overnight Stay') {
    const rate = (nights >= 10 ? 40 : (isPuppy ? OVERNIGHT_PUPPY_RATE : RATE_INFO['Overnight Stay'].rate)) + additionalDogAddon;
    const over24Fee = overnightExtraHours(
      { startDate, endDate, startTime: startTimeInput.value, endTime: endTimeInput.value }, nights
    ) > 0 ? OVERNIGHT_OVER_24H_FEE : 0;
    const over24Note = over24Fee ? ` (incl. $${over24Fee.toFixed(2)} over-24-hour fee)` : '';
    text = `Estimated total: $${rate}/night × ${nights} night${nights === 1 ? '' : 's'} = $${(rate * nights + over24Fee).toFixed(2)}${additionalDogNote}${over24Note}`;
  } else if (serviceType === 'Day Care') {
    const rate = (isPuppy ? 45 : RATE_INFO['Day Care'].rate) + additionalDogAddon;
    // Day Care is now a set of separate chosen days (dayCarePlan).
    const days = dayCarePlan.length || 1;
    text = `Estimated total: $${rate}/day × ${days} day${days === 1 ? '' : 's'} = $${(rate * days).toFixed(2)}${additionalDogNote}`;
  } else if (serviceType === 'Drop-In Visit') {
    if (!distanceMilesInput.value) {
      priceEstimateEl.hidden = true;
      return;
    }
    const isFar = parseFloat(distanceMilesInput.value) >= 5;
    // Total visits = every time across all days (a day inheriting the first
    // day's times counts those).
    const totalVisits = dropInPlan.reduce((sum, day, i) => sum + effectiveTimes(day, i).length, 0);
    if (totalVisits === 0) {
      priceEstimateEl.hidden = true;
      return;
    }
    const extended = totalVisits >= 14;
    const rates = extended ? DROP_IN_EXTENDED_RATES : DROP_IN_RATES;
    const rate = (isFar ? rates.far : rates.near) + (isPuppy ? PUPPY_ADDON : 0);
    text = `Estimated total: $${rate}/visit × ${totalVisits} visit${totalVisits === 1 ? '' : 's'} = $${(rate * totalVisits).toFixed(2)}`;
  }

  priceEstimateEl.textContent = text;
  priceEstimateEl.hidden = !text;
}

// Pet's name/age are entered once here and mirrored into the Pet Profile
// tab's matching fields so the client never has to type them twice.
const realPetNameInput = document.getElementById('petName');
const realPetAgeInput = document.getElementById('petAge');
schedulePetNameInput.addEventListener('input', () => {
  realPetNameInput.value = schedulePetNameInput.value;
});
schedulePetAgeInput.addEventListener('input', () => {
  realPetAgeInput.value = schedulePetAgeInput.value;
  updatePriceEstimate();
});

function formatDate(value) {
  if (!value) return '____________________';
  const [y, m, d] = value.split('-').map(Number);
  return new Date(y, m - 1, d).toLocaleDateString('en-US', { year: 'numeric', month: 'long', day: 'numeric' });
}

function formatTime(value) {
  if (!value) return '____________________';
  const [h, m] = value.split(':').map(Number);
  return new Date(2000, 0, 1, h, m).toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' });
}

function formatTimesList(value) {
  if (!value) return '____________________';
  return value.split(',').map(t => formatTime(t.trim())).join(', ');
}

function nightsBetween(start, end) {
  if (!start || !end) return 1;
  const diff = Math.round((new Date(end) - new Date(start)) / 86400000);
  return diff > 0 ? diff : 1;
}

function checkbox(checked) {
  return checked ? '☑' : '☐';
}

const LOGO_URL = 'https://seanperry52-cell.github.io/wags-and-whiskers/assets/logo.png';

const PACKET_STYLE = `
  * { box-sizing: border-box; }
  body { font-family: Georgia, 'Times New Roman', serif; color: #2a2018; line-height: 1.6; margin: 0; }
  .page { max-width: 760px; margin: 0 auto; padding: 2rem 1.5rem; }
  .page + .page { border-top: 1px dashed #ccc; }
  @media print {
    .page { page-break-after: always; border-top: none; padding: 1rem 0.4rem; }
    .page:last-child { page-break-after: auto; }
    .print-btn { display: none; }
  }
  .print-btn { display: block; margin: 1rem auto; padding: 0.6rem 1.6rem; font-size: 1rem; cursor: pointer; }
  .cover { text-align: center; padding-top: 4rem; }
  .cover img { max-width: 320px; }
  h1.doc-title { text-align: center; font-size: 1.6rem; margin: 0 0 0.2rem; }
  .doc-sub { text-align: center; color: #6b5645; margin-bottom: 1.5rem; }
  h2.section-h { color: #2a7fb0; font-size: 1.2rem; margin: 0 0 1rem; }
  h3.sub-h { font-size: 1.05rem; margin: 1.3rem 0 0.4rem; border-bottom: 1px solid #ccc; padding-bottom: 0.2rem; }
  .field { margin: 0.3rem 0; }
  .field label { font-weight: bold; }
  .checks div { margin: 0.25rem 0; }
  .sign-block { margin-top: 2rem; }
  .sign-line { display: inline-block; min-width: 240px; border-bottom: 1px solid #2a2018; }
  .blank-line { display: inline-block; min-width: 200px; border-bottom: 1px solid #999; }
  .blank-block { border-bottom: 1px solid #999; min-height: 1.4rem; margin-bottom: 0.9rem; }
  table.rates { width: 100%; border-collapse: collapse; margin-bottom: 1.2rem; font-size: 0.92rem; }
  table.rates caption { font-weight: bold; text-align: left; background: #f3ece1; padding: 0.4rem 0.6rem; border: 1px solid #ccc; caption-side: top; }
  table.rates th, table.rates td { border: 1px solid #ccc; padding: 0.4rem 0.6rem; text-align: left; }
  table.rates td:last-child, table.rates th:last-child { text-align: right; }
`;

function ratesTables() {
  return `
  <table class="rates">
    <caption>Drop-Ins at Owner's House</caption>
    <tr><td>Drop-In 30 minutes &lt; 5 miles</td><td>$16.00</td></tr>
    <tr><td>Drop-In 30 minutes &gt; 5 miles</td><td>$18.00</td></tr>
    <tr><td>Drop-In 60 minutes &lt; 5 miles</td><td>$26.00</td></tr>
    <tr><td>Drop-In 60 minutes &gt; 5 miles</td><td>$28.00</td></tr>
    <tr><td>Additional Dog</td><td>+$8.00</td></tr>
    <tr><td>Puppy</td><td>+$4.00 to rate above</td></tr>
    <tr><td>Extended Rate 30 minutes (14+ visits) &lt; 5 miles</td><td>$15.00</td></tr>
    <tr><td>Extended Rate 30 minutes (14+ visits) &gt; 5 miles</td><td>$17.00</td></tr>
  </table>

  <table class="rates">
    <caption>Day Care at Sitter's House</caption>
    <tr><td>One Dog per Day</td><td>$40.00</td></tr>
    <tr><td>Additional Dog</td><td>$25.00</td></tr>
    <tr><td>Puppy (Under 1 Year)</td><td>$45.00</td></tr>
  </table>

  <table class="rates">
    <caption>Boarding at Sitter's House</caption>
    <tr><td>Overnight (24 hours)</td><td>$45.00</td></tr>
    <tr><td>Additional Dog</td><td>$30.00</td></tr>
    <tr><td>Puppy</td><td>$50.00</td></tr>
    <tr><td>Extended Rate (10+ nights)</td><td>$40.00</td></tr>
    <tr><td>Over 24 Hours (Additional Flat Fee)</td><td>$20.00</td></tr>
  </table>

  <table class="rates">
    <caption>Add-Ons</caption>
    <tr><td>Litter Box Cleaning</td><td>No Charge</td></tr>
    <tr><td>Medication Administration</td><td>No Charge</td></tr>
    <tr><td>Water Plants</td><td>No Charge</td></tr>
    <tr><td>Bring Mail/Packages In</td><td>No Charge</td></tr>
    <tr><td>Bring Trash Bins In</td><td>No Charge</td></tr>
  </table>

  <p>We tailor each visit to your pet's needs!</p>`;
}

function petProfilePage(title, nameLabel, lastSectionLabel, x) {
  const blankLine = '<span class="blank-line"></span>';
  const blankBlock = '____________________________________________________________';
  return `
  <div class="page">
    <h2 class="section-h">${title}</h2>
    <div class="field"><label>${nameLabel}:</label> ${x.petName || blankLine}</div>
    <div class="field"><label>Breed:</label> ${x.petBreed || blankLine}</div>
    <div class="field"><label>Age:</label> ${x.petAge || blankLine} &nbsp;&nbsp; <label>Weight:</label> ${x.petWeight || blankLine}</div>
    <div class="field"><label>Date of Last Vaccinations:</label> ${x.petVaccDate ? formatDate(x.petVaccDate) : blankLine}</div>
    <h3 class="sub-h">Feeding Instructions</h3>
    <p>${x.feeding || blankBlock}</p>
    <h3 class="sub-h">Medications</h3>
    <p>${x.medications || blankBlock}</p>
    <h3 class="sub-h">Allergies or Health Concerns</h3>
    <p>${x.petAllergies || blankBlock}</p>
    <h3 class="sub-h">Behavior Notes (shy, anxious, aggressive, etc.)</h3>
    <p>${x.petBehavior || blankBlock}</p>
    <h3 class="sub-h">Favorite Toys/Activities</h3>
    <p>${x.petFavorites || blankBlock}</p>
    <h3 class="sub-h">${lastSectionLabel}</h3>
    <div class="blank-block"></div>
  </div>`;
}

function buildContractHtml(d) {
  const serviceType = d.serviceType;
  const isDropIn = serviceType === 'Drop-In Visit';
  const isOvernight = serviceType === 'Overnight Stay';
  const isDayCare = serviceType === 'Day Care';

  const dropInTimes = isDropIn ? String(d.startTime || '').split(',').map(t => t.trim()).filter(Boolean) : [];
  const visitCount = isDropIn ? Math.max(dropInTimes.length, 1) : 1;

  // Pet profiles 2+ (collected on the booking form) each add a flat
  // "Additional Dog" charge on top of the per-night/day/visit base rate.
  // Some bookings (e.g. a signed-in client's lightweight rebook request)
  // never collect explicit per-pet profile blocks at all, so also fall
  // back to counting names in the plain petInfo text (e.g. "Leo and
  // Lainey, dogs") and use whichever signal indicates more dogs.
  let additionalPetsForPricing = [];
  try { additionalPetsForPricing = JSON.parse(d.pets || '[]'); } catch { additionalPetsForPricing = []; }
  if (!Array.isArray(additionalPetsForPricing)) additionalPetsForPricing = [];
  const additionalDogCount = Math.max(additionalPetsForPricing.length, splitPetNames(d.petInfo).length - 1);
  const additionalDogAddon = (ADDITIONAL_DOG_ADDON[serviceType] ?? 0) * additionalDogCount;
  const additionalDogNote = additionalDogCount
    ? ` + $${(ADDITIONAL_DOG_ADDON[serviceType] ?? 0).toFixed(2)} x ${additionalDogCount} additional dog${additionalDogCount > 1 ? 's' : ''}`
    : '';

  const nights = nightsBetween(d.startDate, d.endDate);
  const isPuppy = isPuppyAge(d.petAge);
  let rate = RATE_INFO[serviceType]?.rate ?? 0;
  let unit = RATE_INFO[serviceType]?.unit ?? '';
  let dailyTotal = '';
  let visitTotal = '';
  let visitTotalNote = '';

  if (isOvernight) {
    if (nights >= 10) {
      rate = 40;
      unit = 'per night (extended rate, 10+ nights)';
    } else if (isPuppy) {
      rate = OVERNIGHT_PUPPY_RATE;
      unit = 'per night (puppy)';
    }
    rate += additionalDogAddon;
    unit += additionalDogNote;
    const over24Fee = overnightExtraHours(d, nights) > 0 ? OVERNIGHT_OVER_24H_FEE : 0;
    dailyTotal = `$${rate.toFixed(2)}`;
    visitTotal = `$${(rate * nights + over24Fee).toFixed(2)}`;
    if (over24Fee) visitTotalNote = ` (incl. $${over24Fee.toFixed(2)} over-24-hour fee)`;
  } else if (isDayCare) {
    if (isPuppy) {
      rate = 45;
      unit = 'per day (puppy)';
    }
    rate += additionalDogAddon;
    unit += additionalDogNote;
    const days = (d.endDate && d.endDate !== d.startDate) ? nights + 1 : 1;
    dailyTotal = `$${rate.toFixed(2)}`;
    visitTotal = `$${(rate * days).toFixed(2)}`;
  } else if (isDropIn) {
    const isFar = parseFloat(d.distanceMiles) >= 5;
    const daySpan = (d.endDate && d.endDate !== d.startDate) ? nights + 1 : 1;
    const totalVisits = visitCount * daySpan;
    const extended = totalVisits >= 14;
    const rates = extended ? DROP_IN_EXTENDED_RATES : DROP_IN_RATES;
    // Flat per-visit rate -- covers the whole household at that visit,
    // regardless of how many pets are there (per-dog addons only apply
    // to Overnight/Day Care, where each pet occupies its own space).
    rate = (isFar ? rates.far : rates.near) + (isPuppy ? PUPPY_ADDON : 0);
    unit = `per visit (30 min, ${isFar ? '5+' : 'under 5'} mi from Misti's home${extended ? ', extended rate (14+ visits in this request)' : ''}${isPuppy ? ' + puppy add-on' : ''})`;
    dailyTotal = daySpan > 1 ? `$${(rate * visitCount).toFixed(2)}` : '';
    visitTotal = `$${(rate * totalVisits).toFixed(2)}`;
  }

  const dateRange = d.clientType === 'Ongoing'
    ? `Ongoing &mdash; schedule based on availability<br><small>Preferred first date: ${formatDate(d.startDate)}</small>`
    : (d.endDate && d.endDate !== d.startDate
      ? `${formatDate(d.startDate)} &ndash; ${formatDate(d.endDate)}`
      : formatDate(d.startDate));

  const today = new Date().toLocaleDateString('en-US', { year: 'numeric', month: 'long', day: 'numeric' });

  const blankLine = '<span class="blank-line"></span>';

  const allPets = [d, ...additionalPetsForPricing];

  const serviceTypeChecks = `${checkbox(isDropIn)} Drop-in &nbsp;&nbsp; ${checkbox(isOvernight)} Overnight &nbsp;&nbsp; ${checkbox(isDayCare)} Daycare &nbsp;&nbsp; ${checkbox(false)} Other: <span class="blank-line"></span>`;

  const dropOffPickup = (isOvernight || isDayCare)
    ? `<div class="field"><label>Drop-off Time:</label> ${formatTime(d.startTime)} &nbsp;&nbsp; <label>Pick-up Time:</label> ${formatTime(d.endTime)}</div>`
    : `<div class="field"><label>Drop-off Time:</label> <span class="blank-line"></span> &nbsp;&nbsp; <label>Pick-up Time:</label> <span class="blank-line"></span></div>`;

  const dropInTimeRow = isDropIn
    ? `<div class="field"><label>Drop-in Time(s):</label> ${formatTimesList(d.startTime)} &nbsp;&nbsp; <label>Length of Drop-in:</label> 30 minutes each</div>`
    : `<div class="field"><label>Drop-in Time(s):</label> <span class="blank-line"></span> &nbsp;&nbsp; <label>Length of Drop-in:</label> <span class="blank-line"></span></div>`;

  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="UTF-8" />
<title>Service Packet — ${d.ownerName}</title>
<style>${PACKET_STYLE}</style>
</head>
<body>
  <button class="print-btn" onclick="window.print()">Print / Save as PDF</button>

  <div class="page cover">
    <img src="${LOGO_URL}" alt="Wags and Whiskers by Misti, LLC — Let us spoil your pets" />
  </div>

  <div class="page">
    <h2 class="section-h">Welcome Letter</h2>
    <p>Dear Pet Parent,</p>
    <p>Welcome to Wags and Whiskers by Misti, LLC!</p>
    <p>Thank you for trusting us to care for your beloved pet. We understand that your furry family members deserve love, attention, and dependable care when you're away. Our mission is to treat each pet as if they were our own &mdash; with gentle care, respect, and individualized attention.</p>
    <p>I have loved and owned animals as long as I can remember. I was raised with dogs, and other small animals! My daughter and I lost our Ollie in August 2022 at 4 years old to lung cancer and would love to care for your pet until we are ready for our next family member. I am comfortable taking care of pets of any age as well as administrating medications (including injectables).</p>
    <p>Whether it's daily walks, playtime, fresh meals, or snuggles while you're away, we're here to ensure your pet feels happy and secure.</p>
    <p>We're so excited to have you as part of the Wags and Whiskers by Misti, LLC family!</p>
    <p>Warmest wags and purrs,<br>Misti Anderson<br>Owner &amp; Pet Sitter<br>Wags and Whiskers by Misti, LLC</p>
  </div>

  <div class="page">
    <h2 class="section-h">Service Menu</h2>
    ${ratesTables()}
  </div>

  <div class="page">
    <h1 class="doc-title">Pet Sitting Contract</h1>
    <p class="doc-sub">Wags and Whiskers by Misti, LLC &mdash; "Let us spoil your pets"</p>

    <p>This agreement is entered into on <strong>${today}</strong>, by and between:</p>
    <div class="field"><label>Service Date(s):</label> ${dateRange}</div>

    <h3 class="sub-h">Pet Owner</h3>
    <div class="field"><label>Name:</label> ${d.ownerName}</div>
    <div class="field"><label>Address:</label> ${d.address}</div>
    <div class="field"><label>Phone:</label> ${d.ownerPhone} &nbsp;&nbsp; <label>Email:</label> ${d.ownerEmail}</div>

    <h3 class="sub-h">Pet Sitter / Walker (Service Provider)</h3>
    <div class="field">Wags and Whiskers by Misti, LLC, a Missouri limited liability company, by Misti Anderson, Managing Member</div>
    <div class="field"><label>Phone:</label> (816) 519-1012 &nbsp;&nbsp; <label>Email:</label> wagsandwhiskersbymistillc@gmail.com</div>

    <h3 class="sub-h">1. Dog(s)/Cat(s) Information</h3>
    <div class="field">${d.petInfo}</div>

    <h3 class="sub-h">2. Services Provided</h3>
    <div class="checks">
      <div>${checkbox(isDropIn)} Drop-in Visits (feeding, walks, litter box, medications, playtime, etc.)</div>
      <div>${checkbox(isOvernight)} Overnight at sitter's home (dogs only)</div>
      <div>${checkbox(isDayCare)} Day Care at sitter's home (dogs only)</div>
      <div>${checkbox(false)} Other: <span class="blank-line"></span></div>
    </div>

    <h3 class="sub-h">3. Payment</h3>
    <p>Due at end of visit or at last drop-in. Check or cash payment will be left at residence for drop-ins and held until the last drop-in.</p>
    <div class="field"><label>Rate per (visit/day):</label> $${rate.toFixed(2)} ${unit}</div>
    <div class="field"><label>Daily Total:</label> ${dailyTotal || '$__________'} &nbsp;&nbsp; <label>Visit Total:</label> ${visitTotal || '$__________'}${visitTotalNote}</div>
    <div class="field"><label>Payment Due:</label> ☐ ____________ (date) &nbsp; ☑ At time of visit &nbsp; ☐ Weekly &nbsp; ☐ Biweekly &nbsp; ☐ Monthly</div>
    <div class="field"><label>Late Payment Fee:</label> $______ after ______ days</div>
    <div class="field"><label>Payment Methods:</label> Cash, Venmo, Cash App, Check</div>

    <h3 class="sub-h">4. Liability &amp; Safety</h3>
    <p>Wags and Whiskers by Misti, LLC is not liable for illness/injury unless negligent. Owner confirms dog vaccinations and behavior disclosures.</p>

    <h3 class="sub-h">5. Emergency Vet Care</h3>
    <p>In emergencies, the sitter will contact the owner, then the emergency contact if the owner is unavailable, provide care, and be reimbursed 100% of all care within 24 hours.</p>

    <h3 class="sub-h">6. Additional Notes</h3>
    <p>${d.notes || '____________________________________________________________'}</p>

    <h3 class="sub-h">7. Agreement</h3>
    <p>Valid until canceled in writing.</p>
  </div>

  <div class="page">
    <h2 class="section-h">Client Intake Form</h2>
    <h3 class="sub-h">Client Information</h3>
    <div class="field"><label>Name:</label> ${d.ownerName} &nbsp;&nbsp; <label>Phone:</label> ${d.ownerPhone}</div>
    <div class="field"><label>Alternate Phone:</label> ${d.altPhone || blankLine}</div>
    <div class="field"><label>Vet Name:</label> ${d.vetName || blankLine} &nbsp;&nbsp; <label>Vet Phone:</label> ${d.vetPhone || blankLine}</div>
    <div class="field"><label>Emergency Contact Name:</label> ${d.emergencyName || blankLine} &nbsp;&nbsp; <label>Phone:</label> ${d.emergencyPhone || blankLine}</div>

    <h3 class="sub-h">Service Preferences</h3>
    <div class="field">Days Needed: ${checkbox(false)} M &nbsp; ${checkbox(false)} T &nbsp; ${checkbox(false)} W &nbsp; ${checkbox(false)} Th &nbsp; ${checkbox(false)} F &nbsp; ${checkbox(false)} Sa &nbsp; ${checkbox(false)} Su</div>
    <div class="field"><label>Dates Needed:</label> ${dateRange}</div>
    <div class="field">Service Type: ${serviceTypeChecks}</div>
    ${dropOffPickup}
    ${dropInTimeRow}
    <div class="field"><label>Additional Instructions:</label> ${d.notes || blankLine}</div>

    <h3 class="sub-h">Household Info (Drop-Ins Only)</h3>
    <div class="field">Others in home during visits? ${checkbox(!!d.othersHome)} Yes &nbsp; ${checkbox(!d.othersHome)} No &nbsp; If yes: ${d.othersHome || blankLine}</div>
    <div class="field">Access Type: ${checkbox(d.accessType === 'Key')} Key &nbsp; ${checkbox(d.accessType === 'Code')} Code &nbsp; ${checkbox(d.accessType === 'Other')} Other</div>
    <div class="field">Access Instructions: ${d.accessInstructions || blankLine}</div>
    <div class="field">Key Return: ${checkbox(d.keyReturn === 'After Final Visit')} After Final Visit &nbsp; ${checkbox(d.keyReturn === 'Retained')} Sitter Keeps a Copy &nbsp; ${checkbox(!d.keyReturn)} N/A</div>
    <div class="field">Restricted areas? ${checkbox(!!d.restrictedAreas)} Yes &nbsp; ${checkbox(!d.restrictedAreas)} No &nbsp; If yes: ${d.restrictedAreas || blankLine}</div>
  </div>

  ${allPets.map(pet => {
    const petType = (pet.petType || '').trim();
    const petShowDog = !petType || petType === 'Dog' || petType === 'Both';
    const petShowCat = !petType || petType === 'Cat' || petType === 'Both';
    return `
      ${petShowDog ? petProfilePage('Dog Profile Sheet (One Per Dog)', "Dog's Name", 'Additional Notes', pet) : ''}
      ${petShowCat ? petProfilePage('Cat Profile Sheet (One Per Cat)', "Cat's Name", 'Anything Else We Should Know', pet) : ''}
    `;
  }).join('')}

  <div class="page">
    <h2 class="section-h">Cancellation Policy</h2>
    <p>Cancellations made 5 or more days in advance will be refunded 100% of any money prepaid.</p>
    <p>Cancellations made 3 days in advance will be charged 50% of the total scheduled service fee.</p>
    <p>Cancellations made 24 hours or less in advance will be charged 100% of the total scheduled service fee.</p>
    <p>No-shows will be charged the full rate.</p>
    <p>Emergencies by the sitter will be communicated as soon as possible and alternate plans will be made as available.</p>
    <p>We understand that plans change and will do our best to work with you when possible.</p>
  </div>

  <div class="page">
    <h2 class="section-h">Client Agreement &amp; Signatures</h2>
    <p>By signing below, I acknowledge that I have reviewed and agree to the terms outlined in this service packet from Wags and Whiskers by Misti, LLC, including:</p>
    <ul>
      <li>Service offerings and rates</li>
      <li>Cancellation and refund policy</li>
      <li>Access and emergency procedures</li>
    </ul>
    <p>I understand that Wags and Whiskers by Misti, LLC will make every reasonable effort to care for my pet(s) safely and responsibly. I agree to inform the sitter of any changes to my pet's health, behavior, or care needs.</p>

    <div class="sign-block">
      <div class="field"><label>Client Name:</label> ${d.ownerName}</div>
      <div class="field"><label>Signature:</label> <span class="sign-line">&nbsp;</span> &nbsp;&nbsp; <label>Date:</label> ____________________</div>
    </div>

    <div class="sign-block">
      <div class="field">Wags and Whiskers by Misti, LLC, a Missouri limited liability company,</div>
      <div class="field"><label>By:</label> <span class="sign-line">&nbsp;</span> Misti Anderson, Managing Member &nbsp;&nbsp; <label>Date:</label> ____________________</div>
    </div>
  </div>

  <div class="page">
    <h2 class="section-h">Thank You!</h2>
    <p>We're so grateful to have you as a client of Wags and Whiskers by Misti, LLC.</p>
    <p>Every tail wag and happy purr reminds us why we do what we do &mdash; provide loving, professional pet care you can rely on.</p>
    <p>If you were happy with our service, the best way to thank us is by telling a friend or leaving a review!</p>
    <p>From our pack to yours, thank you for supporting a local small business.</p>
    <p>With gratitude,<br>Wags and Whiskers by Misti, LLC<br>"Let us spoil your pets"</p>
  </div>
</body>
</html>`;
}

const bookingStatus = document.getElementById('bookingStatus');

function showBookingStatus(message, type) {
  bookingStatus.textContent = message;
  bookingStatus.className = `booking-status ${type}`;
  bookingStatus.hidden = false;
}

bookingForm.addEventListener('submit', async (e) => {
  e.preventDefault();
  bookingStatus.hidden = true;

  // A required field can sit on a tab that isn't currently active (and is
  // therefore `inert`/unfocusable) -- e.g. a second pet added via the +Add
  // Another Pet shortcut only has its Name/Age filled in until the rest of
  // that pet's fields are filled in on the Pet Profile tab. The browser's
  // native validation can't focus an inert field, so the submit just does
  // nothing with no visible error. Switch to that field's tab first so the
  // native "please fill out this field" bubble can actually appear.
  if (!bookingForm.checkValidity()) {
    const firstInvalid = bookingForm.querySelector(':invalid');
    const tabContent = firstInvalid?.closest('[data-booking-tab-content]');
    if (tabContent) showBookingTab(tabContent.dataset.bookingTabContent);
    firstInvalid?.reportValidity();
    return;
  }

  if (addressOutOfRange) {
    showBookingStatus(`Sorry, your address is outside our ${MAX_SERVICE_MILES}-mile service area. Please contact us directly to discuss options.`, 'error');
    return;
  }

  const data = new FormData(bookingForm);
  const d = Object.fromEntries(data.entries());
  const ongoing = d.clientType === 'Ongoing';

  const additionalPets = collectAdditionalPets();
  if (additionalPets.length) d.pets = JSON.stringify(additionalPets);

  // petInfo is no longer a separate field — build it from the pet profile(s).
  const petSummary = (name, type, breed, age) =>
    [name, type, breed, age].filter(Boolean).join(', ');
  const petSummaries = [petSummary(d.petName, d.petType, d.petBreed, d.petAge)];
  for (const pet of additionalPets) {
    petSummaries.push(petSummary(pet.petName, pet.petType, pet.petBreed, pet.petAge));
  }
  d.petInfo = petSummaries.filter(Boolean).join('; ');
  // Drop the raw per-pet field copies (petName_2, petType_2, ...) — they're
  // already captured in d.pets above.
  for (const key of Object.keys(d)) {
    if (/_\d+$/.test(key)) delete d[key];
  }

  let requestDates = [d.startDate];
  // For a multi-date drop-in, each date carries its own times (perDayTimes)
  // and the rows are tied by a shared group_id.
  let perDayTimes = null;
  let groupId = null;
  if (ongoing) {
    d.endDate = '';
    d.startTime = '';
  } else if (DROP_IN_SERVICES.has(d.serviceType)) {
    if (!dropInPlan.length) {
      showBookingStatus('Please tap at least one day on the calendar.', 'error');
      return;
    }
    // A day with its "same times as the first day" toggle on inherits the
    // first day's times; otherwise it uses its own.
    if (dropInPlan.some((day, i) => effectiveTimes(day, i).length === 0)) {
      showBookingStatus('Please pick at least one time for each day you selected.', 'error');
      return;
    }
    perDayTimes = {};
    dropInPlan.forEach((day, i) => { perDayTimes[day.date] = [...effectiveTimes(day, i)].sort().join(','); });
    requestDates = dropInPlan.map((p) => p.date);
    d.startDate = requestDates[0];
    d.endDate = '';
    d.startTime = [...new Set(dropInPlan.flatMap((day, i) => effectiveTimes(day, i)))].sort().join(',');
    if (requestDates.length > 1) groupId = genGroupId();
  } else if (d.serviceType === 'Day Care') {
    // Day Care: one booking per chosen day, each with the same drop-off /
    // pick-up time, tied by a shared group_id when there's more than one.
    if (!dayCarePlan.length) {
      showBookingStatus('Please tap at least one day on the calendar.', 'error');
      return;
    }
    requestDates = [...dayCarePlan].sort();
    d.startDate = requestDates[0];
    d.endDate = '';
    if (requestDates.length > 1) groupId = genGroupId();
  }
  const dateResults = [];
  let networkFailed = false;

  // Reserve the request(s) with the booking system first — for overnight/day
  // care this checks the dates are still available before we proceed.
  try {
    for (const requestDate of requestDates) {
      const body = { ...d, startDate: requestDate };
      // Each drop-in day carries its own time(s); the rows share a group_id.
      if (perDayTimes) body.startTime = perDayTimes[requestDate];
      if (groupId) body.groupId = groupId;
      // A multi-date request creates one booking row per date, but should
      // only notify Misti once (see notify-multi call below), not once per
      // date -- suppress the server's automatic per-booking email here.
      if (requestDates.length > 1) body.suppressEmail = true;
      const res = await fetch(`${BOOKING_API}/api/bookings`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      });
      if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        dateResults.push({ date: requestDate, ok: false, error: err.error || 'Something went wrong.' });
        continue;
      }
      const { id: bookingId } = await res.json();
      dateResults.push({ date: requestDate, ok: true, bookingId });

      const photoFiles = document.getElementById('petPhotos').files;
      if (bookingId && photoFiles.length > 0) {
        const photoData = new FormData();
        for (const file of photoFiles) photoData.append('photos', file);
        try {
          await fetch(`${BOOKING_API}/api/bookings/${bookingId}/photos`, { method: 'POST', body: photoData });
        } catch (err) {
          // photo upload failure shouldn't block the booking request
        }
      }
    }

    if (requestDates.length > 1) {
      const successDates = dateResults.filter((r) => r.ok).map((r) => r.date);
      if (successDates.length) {
        try {
          await fetch(`${BOOKING_API}/api/bookings/notify-multi`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              ownerName: d.ownerName, ownerPhone: d.ownerPhone, ownerEmail: d.ownerEmail,
              serviceType: d.serviceType, petInfo: d.petInfo,
              // Per-day drop-ins differ by day, so omit a single time line.
              startTime: perDayTimes ? '' : d.startTime,
              dates: successDates,
            }),
          });
        } catch {
          // notification failure shouldn't block the booking flow
        }
      }
    }

    renderCalendar();
    if (DROP_IN_SERVICES.has(d.serviceType)) {
      dropInPlan = [];
      dropInRangeAnchor = null;
      dropInSameTimes = true;
      dropInSharedTimes = [];
      startDateInput.value = '';
      endDateInput.value = '';
      renderDropInTimes();
      updateCalendarTimePanel();
    } else if (d.serviceType === 'Day Care') {
      dayCarePlan = [];
      startDateInput.value = '';
      endDateInput.value = '';
      updateCalendarTimePanel();
    }
  } catch (err) {
    // The booking system itself never confirmed the request (network error,
    // CORS rejection, etc.) -- nothing was saved server-side, so this must
    // NOT be reported as success. The mailto fallback below still opens,
    // but the status message has to make clear the client needs to actually
    // send that email themselves, or the request is simply lost.
    networkFailed = true;
  }

  const subject = `Booking Request: ${d.serviceType} - ${d.ownerName}`;
  const lines = [
    `Name: ${d.ownerName}`,
    `Email: ${d.ownerEmail}`,
    `Phone: ${d.ownerPhone || 'N/A'}`,
    `Service Type: ${d.serviceType}`,
    `Booking Type: ${d.clientType === 'Ongoing' ? 'Ongoing / recurring (schedule based on availability)' : 'One-time'}`,
    `${d.clientType === 'Ongoing' ? 'Preferred First Date' : 'Start Date'}: ${d.startDate}`,
    `End Date: ${d.endDate || 'N/A'}`,
    ...(requestDates.length > 1 ? [`Other Dates Requested: ${requestDates.slice(1).join(', ')}`] : []),
    `Preferred Time: ${d.startTime ? (DROP_IN_SERVICES.has(d.serviceType) ? formatTimesList(d.startTime) : formatTime(d.startTime)) : 'N/A'}`,
    `Pet(s) Info: ${d.petInfo}`,
    `Address: ${d.address}`,
    `Notes: ${d.notes || 'N/A'}`,
    `Emergency Contact: ${d.emergencyName || 'N/A'} ${d.emergencyPhone || ''}`.trim(),
    `Vet: ${d.vetName || 'N/A'} ${d.vetPhone || ''}`.trim(),
    `Photo/Review Consent: ${d.photoConsent ? 'Yes' : 'No'}`,
  ];
  const body = lines.join('\n');
  const mailtoLink = `mailto:wagsandwhiskersbymistillc@gmail.com?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`;

  // The pre-filled contract is intentionally NOT shown to the client here --
  // they cannot view it until Misti reviews and approves the request.

  const failedDates = dateResults.filter((r) => !r.ok);
  let statusMessage;
  let statusType;
  if (networkFailed) {
    statusMessage = "We couldn't reach our booking system just now, so your request was NOT saved. " +
      'An email is opening below — please make sure you actually hit Send on it, or contact us directly, so your request isn\'t lost.';
    statusType = 'error';
  } else if (failedDates.length) {
    statusMessage = `Request sent for ${dateResults.length - failedDates.length} of ${dateResults.length} date(s). ` +
      `Couldn't book: ${failedDates.map((f) => `${formatDate(f.date)} (${f.error})`).join('; ')}. Please try those dates again or contact us.`;
    statusType = failedDates.length === dateResults.length ? 'error' : 'success';
  } else {
    statusMessage = 'Booking submitted!';
    statusType = 'success';
  }
  showBookingStatus(statusMessage, statusType);
  if (networkFailed) {
    // The server never received the request -- keep the pre-filled email as a
    // fallback so the booking isn't silently lost.
    window.location.href = mailtoLink;
  } else if (!failedDates.length) {
    // Full success: the booking is saved and the server emails Misti
    // automatically, so show a clear confirmation screen (no email draft).
    bookingForm.hidden = true;
    bookingConfirmation.hidden = false;
  }
});

// ── Footer year ─────────────────────────────────────────────────────────────
document.getElementById('year').textContent = new Date().getFullYear();

// ── Booking modal ────────────────────────────────────────────────────────────
const bookingModal = document.getElementById('bookingModal');
const bookingModalClose = document.getElementById('bookingModalClose');
const bookingConfirmation = document.getElementById('bookingConfirmation');
document.getElementById('bookingConfirmationDone')?.addEventListener('click', () => location.reload());

function openBookingModal() {
  if (bookingConfirmation) bookingConfirmation.hidden = true;
  bookingForm.hidden = false;
  bookingModal.hidden = false;
  document.body.style.overflow = 'hidden';
  showBookingTab('details');
}

function closeBookingModal() {
  // After a successful submission the confirmation screen is showing -- reload
  // so the next booking starts from a clean, empty form.
  if (bookingConfirmation && !bookingConfirmation.hidden) { location.reload(); return; }
  bookingModal.hidden = true;
  document.body.style.overflow = '';
}

bookingModalClose.addEventListener('click', closeBookingModal);
// Deliberately no click-outside-to-close here -- this is a long multi-tab
// form, and an accidental click on the overlay while filling it out used to
// discard everything with no confirmation. The X button is the only way out.

for (const id of ['heroBookBtn', 'navBookBtn']) {
  const el = document.getElementById(id);
  if (el) {
    el.addEventListener('click', (e) => {
      e.preventDefault();
      navLinks.classList.remove('open');
      openBookingModal();
    });
  }
}

// ── Booking form tabs ───────────────────────────────────────────────────────
const bookingTabs = document.querySelectorAll('.booking-tab');
const bookingTabContents = document.querySelectorAll('.booking-tab-content');
const bookingTabsTrack = document.querySelector('.booking-tabs-track');
const bookingTabOrder = ['details', 'schedule', 'pets', 'emergency', 'access'];

function showBookingTab(name) {
  bookingTabs.forEach(tab => tab.classList.toggle('active', tab.dataset.bookingTab === name));
  bookingTabContents.forEach(content => {
    const isActive = content.dataset.bookingTabContent === name;
    // `hidden` (display:none) guarantees no overlap regardless of any
    // transform/overflow/zoom quirk on a given browser -- relying purely on
    // the translateX slide + overflow:hidden trick was the cause of tab
    // panels visibly overlapping on a real phone (each panel still took up
    // layout space even off-screen, so anything that nudged the transform
    // math even slightly let two panels show at once).
    content.hidden = !isActive;
    content.toggleAttribute('inert', !isActive);
  });
}

bookingTabs.forEach(tab => {
  tab.addEventListener('click', () => showBookingTab(tab.dataset.bookingTab));
});

document.querySelectorAll('.booking-next').forEach(btn => {
  btn.addEventListener('click', () => {
    const current = document.querySelector('.booking-tab.active').dataset.bookingTab;
    const next = bookingTabOrder[bookingTabOrder.indexOf(current) + 1];
    if (next) {
      showBookingTab(next);
      const modalBox = document.querySelector('#bookingModal .modal-box');
      if (modalBox) modalBox.scrollTop = 0;
    }
  });
});

document.querySelectorAll('.booking-prev').forEach(btn => {
  btn.addEventListener('click', () => {
    const current = document.querySelector('.booking-tab.active').dataset.bookingTab;
    const prev = bookingTabOrder[bookingTabOrder.indexOf(current) - 1];
    if (prev) showBookingTab(prev);
  });
});

// ── Rates modal ──────────────────────────────────────────────────────────────
const ratesModal = document.getElementById('ratesModal');
const ratesModalClose = document.getElementById('ratesModalClose');
const ratesNavBtn = document.getElementById('ratesNavBtn');

function openRatesModal() {
  ratesModal.hidden = false;
  document.body.style.overflow = 'hidden';
}

function closeRatesModal() {
  ratesModal.hidden = true;
  document.body.style.overflow = '';
}

ratesModalClose.addEventListener('click', closeRatesModal);
ratesModal.addEventListener('click', (e) => {
  if (e.target === ratesModal) closeRatesModal();
});

ratesNavBtn.addEventListener('click', (e) => {
  e.preventDefault();
  navLinks.classList.remove('open');
  openRatesModal();
});

// ── Returning-client sign-in / Welcome Back portal ──────────────────────────
const petSignInForm = document.getElementById('petSignInForm');
const signInStatus = document.getElementById('petSignInStatus');
const petSignInModal = document.getElementById('petSignInModal');
const petSignInModalClose = document.getElementById('petSignInModalClose');
const signInBtn = document.getElementById('signInBtn');
const newClientBtn = document.getElementById('newClientBtn');
const welcomeModal = document.getElementById('welcomeModal');
const welcomeModalClose = document.getElementById('welcomeModalClose');
const welcomeTitle = document.getElementById('welcomeTitle');
const welcomeSince = document.getElementById('welcomeSince');
const welcomeAvatar = document.getElementById('welcomeAvatar');
const portalOverviewBody = document.getElementById('portalOverviewBody');
const portalBookingsBody = document.getElementById('portalBookingsBody');
const editProfileBtn = document.getElementById('editProfileBtn');
const editProfileActions = document.getElementById('editProfileActions');
const saveProfileBtn = document.getElementById('saveProfileBtn');
const cancelEditProfileBtn = document.getElementById('cancelEditProfileBtn');
const editProfileStatus = document.getElementById('editProfileStatus');

function openWelcomeModal() {
  welcomeModal.hidden = false;
  document.body.style.overflow = 'hidden';
}

function closeWelcomeModal() {
  welcomeModal.hidden = true;
  document.body.style.overflow = '';
}

// Unlike other modals, this one only closes via its explicit close button --
// clients can have unsaved profile edits or an in-progress rebook request
// open, so an accidental backdrop click shouldn't lose that.
welcomeModalClose.addEventListener('click', closeWelcomeModal);

// ── "Book a Visit" tab (signed-in portal) ──────────────────────────────────
// Returning clients are already identified (pet name + phone got them into
// this modal), so this tab only asks for the new request's service/dates —
// everything else (owner info, address, pet info, vet/emergency details) is
// carried over server-side from their saved profile, not re-typed here.
const rebookForm = document.getElementById('rebookForm');
const rebookPetGroup = document.getElementById('rebookPetGroup');
const rebookPetName = document.getElementById('rebookPetName');
const rebookServiceType = document.getElementById('rebookServiceType');
const rebookStatus = document.getElementById('rebookStatus');
const rebookStartDateInput = document.getElementById('rebookStartDate');
const rebookEndDateInput = document.getElementById('rebookEndDate');
const rebookDropinSlots = document.getElementById('rebookDropinSlots');
const rebookStartTimeInput = document.getElementById('rebookStartTime');
const rebookEndTimeInput = document.getElementById('rebookEndTime');
// Same 7:00 AM-9:00 PM, 30-min options as the main booking form -- a plain
// <input type="time"> let a stray scroll/click land on something like
// "8:08 AM" for an overnight drop-off, which is exactly the kind of bad
// data this avoids.
populateTimeOptions(rebookStartTimeInput);
populateTimeOptions(rebookEndTimeInput);
const rebookPresetTimesGroup = document.getElementById('rebookPresetTimesGroup');
const rebookPresetTimes = document.getElementById('rebookPresetTimes');

// The returning-client "Book a Visit" tab uses the same visual availability
// calendar as new clients (not a native date input). rebookCalMonth is the
// month on screen; rebookSelStart/End hold an overnight range's endpoints.
let rebookCalMonth = new Date();
rebookCalMonth.setDate(1);
let rebookSelStart = null;
let rebookSelEnd = null;

// Holds the signed-in client's portal data (profile, sections, bookings).
// Declared here (rather than down by the rest of the portal-rendering code)
// because updateRebookFieldVisibility() below runs once unconditionally at
// load time, before sign-in -- a `let` declared later would still be in
// its temporal dead zone at that point and throw.
let currentPortalData = null;

// Same idea as the main booking form's slot picker (selectedSlots above) --
// a drop-in visit can cover more than one check-in on the same day.
let selectedRebookSlots = new Set();

// Which pet(s) this rebook request is for -- a multi-pet household can pick
// either pet alone or both together. Defaults to all pets (the whole
// household) each time the selector is (re)rendered.
let selectedRebookPets = new Set();

// Some clients (set by Misti via the admin client directory's "Drop-In
// Presets" tab) have a handful of usual drop-in times -- show those as
// one-tap quick-select buttons above the full slot grid so picking them
// doesn't mean hunting through 7am-9pm every time. Purely a convenience
// shortcut into the same selectedRebookSlots set the real grid uses.
function renderRebookPresetTimes() {
  const presetTimes = String(currentPortalData?.sections?.['Drop-In Presets']?.times || '')
    .split(',').map((t) => t.trim()).filter(Boolean);
  if (rebookServiceType.value !== 'Drop-In Visit' || !presetTimes.length) {
    rebookPresetTimesGroup.hidden = true;
    rebookPresetTimes.innerHTML = '';
    return;
  }
  rebookPresetTimesGroup.hidden = false;
  rebookPresetTimes.innerHTML = '';
  presetTimes.forEach((time) => {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = `slot-btn ${selectedRebookSlots.has(time) ? 'slot-selected' : 'slot-available'}`;
    btn.textContent = formatTime(time);
    btn.addEventListener('click', () => {
      if (selectedRebookSlots.has(time)) selectedRebookSlots.delete(time);
      else selectedRebookSlots.add(time);
      renderRebookPresetTimes();
      renderRebookTimeSlots();
    });
    rebookPresetTimes.appendChild(btn);
  });
}

async function renderRebookTimeSlots() {
  const date = rebookStartDateInput.value;
  if (!date) {
    rebookDropinSlots.innerHTML = '<p class="slots-loading">Pick a date above to see open times.</p>';
    return;
  }
  rebookDropinSlots.innerHTML = '<p class="slots-loading">Loading times…</p>';
  try {
    const res = await fetch(`${BOOKING_API}/api/availability/slots?date=${date}&clientId=${encodeURIComponent(currentPortalData?.clientId || '')}`);
    if (!res.ok) throw new Error('bad response');
    const data = await res.json();
    rebookDropinSlots.innerHTML = '';
    (data.slots || []).forEach(s => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = `slot-btn ${s.available ? 'slot-available' : 'slot-booked'}`;
      btn.textContent = formatTime(s.time);
      btn.disabled = !s.available;
      if (selectedRebookSlots.has(s.time)) btn.classList.add('slot-selected');
      btn.addEventListener('click', () => {
        if (selectedRebookSlots.has(s.time)) {
          selectedRebookSlots.delete(s.time);
          btn.classList.remove('slot-selected');
        } else {
          selectedRebookSlots.add(s.time);
          btn.classList.add('slot-selected');
        }
      });
      rebookDropinSlots.appendChild(btn);
    });
  } catch {
    rebookDropinSlots.innerHTML = '<p class="slots-error">Could not load times — please try again.</p>';
  }
}

// Returning-client version of the multi-day drop-in plan (see dropInPlan).
let rebookPlan = []; // [{ date, times: [] }]
// Single date / Date range, as on the new-client form (see dropInMode).
let rebookDropInMode = 'single';
let rebookRangeAnchor = null;
let rebookSameTimes = true;
let rebookSharedTimes = [];
const addRebookDayBtn = document.getElementById('addRebookDay');
const rebookPlanList = document.getElementById('rebookPlanList');
const rebookDayCareList = document.getElementById('rebookDayCareList');

// The per-day-grid model adds a day when a date is picked and shows each day's
// own time grid, so the old "add this day" button + summary list aren't used.
if (addRebookDayBtn) addRebookDayBtn.style.display = 'none';
if (rebookPlanList) rebookPlanList.style.display = 'none';

// Day Care (rebook): rebookPlan holds plain { date } entries — no per-visit
// times — rendered as a simple removable list.
function renderRebookDayCareList() {
  if (!rebookDayCareList) return;
  if (!rebookPlan.length) {
    rebookDayCareList.innerHTML =
      '<p class="slots-loading">Pick a date above to add a day. Pick another date to add more.</p>';
    return;
  }
  rebookDayCareList.innerHTML = '';
  rebookPlan.forEach((day) => {
    const row = document.createElement('div');
    row.className = 'dropin-plan__row';
    const label = document.createElement('span');
    label.textContent = dayHeading(day.date);
    const rm = document.createElement('button');
    rm.type = 'button';
    rm.className = 'dropin-plan__remove';
    rm.textContent = 'Remove';
    rm.addEventListener('click', () => {
      rebookPlan = rebookPlan.filter((p) => p.date !== day.date);
      renderRebookDayCareList();
    });
    row.appendChild(label);
    row.appendChild(rm);
    rebookDayCareList.appendChild(row);
  });
}

// A client's "usual" drop-in times (set by Misti) pre-fill each newly added
// day — they're then pruned to whatever's actually open that day.
function getRebookPresetTimes() {
  return String(currentPortalData?.sections?.['Drop-In Presets']?.times || '')
    .split(',').map((t) => t.trim()).filter(Boolean);
}

function removeRebookDay(date) {
  rebookPlan = rebookPlan.filter((p) => p.date !== date);
  rebookRangeAnchor = null;
  renderRebookTimes();
  renderRebookCalendar();
}

// One section per selected day (same per-day model as the public form): the
// first day picks times; each later day has a "use same drop-in times as
// <first day>" toggle (on by default) and only shows its own chips when off.
function renderRebookTimes() {
  if (!rebookPlan.length) {
    rebookDropinSlots.innerHTML =
      '<p class="slots-loading">Pick a date above to add a day, then choose its time(s). Pick another date to add more days.</p>';
    return;
  }
  rebookDropinSlots.innerHTML = '';
  const firstLabel = shortDay(rebookPlan[0].date);
  rebookPlan.forEach((day, i) => {
    const section = document.createElement('div');
    section.className = 'dropin-day';

    const head = document.createElement('div');
    head.className = 'dropin-day__head';
    const title = document.createElement('span');
    title.className = 'dropin-day__date';
    title.textContent = dayHeading(day.date);
    const rm = document.createElement('button');
    rm.type = 'button';
    rm.className = 'dropin-plan__remove';
    rm.textContent = 'Remove';
    rm.addEventListener('click', () => removeRebookDay(day.date));
    head.appendChild(title);
    head.appendChild(rm);
    section.appendChild(head);

    const sub = document.createElement('p');
    sub.className = 'dropin-day__sub';
    sub.textContent = 'Add one or more drop-in times';
    section.appendChild(sub);

    if (i > 0) section.appendChild(buildInheritToggle(day, firstLabel, () => renderRebookTimes()));

    if (i === 0 || day.inherit === false) {
      const grid = document.createElement('div');
      grid.className = 'dropin-slots dropin-day__slots';
      grid.innerHTML = '<p class="slots-loading">Loading times…</p>';
      section.appendChild(grid);
      loadRebookDaySlots(day, grid);
    }
    rebookDropinSlots.appendChild(section);
  });
}

async function loadRebookDaySlots(day, grid) {
  try {
    const res = await fetch(`${BOOKING_API}/api/availability/slots?date=${day.date}&clientId=${encodeURIComponent(currentPortalData?.clientId || '')}`);
    if (!res.ok) throw new Error('bad response');
    const data = await res.json();
    const available = new Set((data.slots || []).filter((s) => s.available).map((s) => s.time));
    // Drop any preset-prefilled times that aren't actually open this day.
    day.times = day.times.filter((t) => available.has(t));
    grid.innerHTML = '';
    (data.slots || []).forEach((s) => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = `slot-btn ${s.available ? 'slot-available' : 'slot-booked'}`;
      btn.textContent = formatTime(s.time);
      btn.disabled = !s.available;
      if (day.times.includes(s.time)) btn.classList.add('slot-selected');
      btn.addEventListener('click', () => {
        const i = day.times.indexOf(s.time);
        if (i >= 0) {
          day.times.splice(i, 1);
          btn.classList.remove('slot-selected');
        } else {
          day.times.push(s.time);
          btn.classList.add('slot-selected');
        }
      });
      grid.appendChild(btn);
    });
  } catch {
    grid.innerHTML = '<p class="slots-error">Could not load times — please try again.</p>';
  }
}

// Same-times mode: a slot is offered only if open on EVERY selected day.
async function loadSharedRebookSlots(grid) {
  try {
    const cid = encodeURIComponent(currentPortalData?.clientId || '');
    const datasets = await Promise.all(
      rebookPlan.map((p) =>
        fetch(`${BOOKING_API}/api/availability/slots?date=${p.date}&clientId=${cid}`).then((r) => {
          if (!r.ok) throw new Error('bad');
          return r.json();
        })
      )
    );
    const all = (datasets[0]?.slots || []).map((s) => s.time);
    const avail = new Set(
      all.filter((t) =>
        datasets.every((d) => (d.slots || []).some((s) => s.time === t && s.available))
      )
    );
    rebookSharedTimes = rebookSharedTimes.filter((t) => avail.has(t));
    renderSlotGrid(grid, all, avail, rebookSharedTimes, null);
  } catch {
    grid.innerHTML = '<p class="slots-error">Could not load times — please try again.</p>';
  }
}

// Renders the returning-client month calendar — same look/behaviour as the
// new-client one (renderCalendar), just bound to the rebook state and element.
async function renderRebookCalendar() {
  const calEl = document.getElementById('rebookAvailabilityCalendar');
  if (!calEl) return;
  const monthLabel = document.getElementById('rebookCalMonthLabel');
  const year = rebookCalMonth.getFullYear();
  const month = rebookCalMonth.getMonth();
  monthLabel.textContent = rebookCalMonth.toLocaleDateString('en-US', { month: 'long', year: 'numeric' });

  const daysInMonth = new Date(year, month + 1, 0).getDate();
  const firstWeekday = new Date(year, month, 1).getDay();
  const from = ymd(year, month, 1);
  const to = ymd(year, month, daysInMonth);

  let availability = { blocked: [], booked: [] };
  try {
    const res = await fetch(`${BOOKING_API}/api/availability?from=${from}&to=${to}`);
    if (res.ok) availability = await res.json();
  } catch (err) { /* show calendar without shading if the server is unreachable */ }

  const blockedSet = new Set(availability.blocked || []);
  const bookedSet = new Set(availability.booked || []);
  const todayStr = ymd(new Date().getFullYear(), new Date().getMonth(), new Date().getDate());
  const type = rebookServiceType.value;
  const isDropIn = DROP_IN_SERVICES.has(type);

  calEl.innerHTML = '';
  ['S', 'M', 'T', 'W', 'T', 'F', 'S'].forEach(d => {
    const cell = document.createElement('div');
    cell.className = 'cal-weekday';
    cell.textContent = d;
    calEl.appendChild(cell);
  });
  for (let i = 0; i < firstWeekday; i++) calEl.appendChild(document.createElement('div'));
  for (let day = 1; day <= daysInMonth; day++) {
    const dateStr = ymd(year, month, day);
    const cell = document.createElement('div');
    cell.className = 'cal-day';
    cell.dataset.date = dateStr;
    if (dateStr === todayStr) cell.classList.add('cal-today');
    const unavailable = blockedSet.has(dateStr) || (bookedSet.has(dateStr) && !isDropIn);
    cell.classList.add(unavailable ? 'cal-unavailable' : 'cal-available');
    // Overnight shows a highlighted range; drop-in/day-care highlight each
    // separately-picked day.
    const inRange = !unavailable && rebookSelStart && (
      rebookSelEnd ? (dateStr >= rebookSelStart && dateStr <= rebookSelEnd) : dateStr === rebookSelStart
    );
    if (inRange) cell.classList.add('cal-selected');
    if (!unavailable && type !== 'Overnight Stay' && rebookPlan.some((p) => p.date === dateStr)) {
      cell.classList.add('cal-planned');
    }
    cell.textContent = day;
    if (!unavailable) cell.addEventListener('click', () => handleRebookDayClick(dateStr));
    calEl.appendChild(cell);
  }
}

// A day tapped on the rebook calendar. Drop-in/Day-Care toggle the day in
// rebookPlan (each its own booking); Overnight builds a contiguous range.
async function handleRebookDayClick(dateStr) {
  const type = rebookServiceType.value;
  if (type === 'Drop-In Visit') {
    if (rebookDropInMode === 'range') {
      ({ plan: rebookPlan, anchor: rebookRangeAnchor } =
        await nextDropInRange(rebookPlan, rebookRangeAnchor, dateStr, getRebookPresetTimes()));
    } else {
      const i = rebookPlan.findIndex((p) => p.date === dateStr);
      if (i >= 0) rebookPlan.splice(i, 1);
      else {
        upsertPlanDay(rebookPlan, dateStr, [...getRebookPresetTimes()]);
        const added = rebookPlan.find((p) => p.date === dateStr);
        if (added && added.inherit === undefined) added.inherit = true;
      }
    }
    rebookPlan.sort((a, b) => a.date.localeCompare(b.date));
    rebookStartDateInput.value = rebookPlan[0] ? rebookPlan[0].date : '';
    renderRebookTimes();
    renderRebookCalendar();
    showRebookStatus('', '');
    return;
  }
  if (type === 'Day Care') {
    const i = rebookPlan.findIndex((p) => p.date === dateStr);
    if (i >= 0) rebookPlan.splice(i, 1);
    else { rebookPlan.push({ date: dateStr }); rebookPlan.sort((a, b) => a.date.localeCompare(b.date)); }
    rebookStartDateInput.value = rebookPlan[0] ? rebookPlan[0].date : '';
    renderRebookDayCareList();
    renderRebookCalendar();
    showRebookStatus('', '');
    return;
  }
  // Overnight Stay: a contiguous range (mirrors the new-client selectCalendarDate).
  let start = rebookSelStart;
  let end = rebookSelEnd || rebookSelStart;
  if (!start) { start = end = dateStr; }
  else if (dateStr < start) { start = dateStr; }
  else if (dateStr > end) { end = dateStr; }
  else if (dateStr === start && dateStr === end) { start = end = null; }
  else if (dateStr === start) { start = addDaysStr(start, 1); }
  else if (dateStr === end) { end = addDaysStr(end, -1); }
  else { end = addDaysStr(dateStr, -1); }
  setRebookOvernightRange(start, end);
  renderRebookCalendar();
  showRebookStatus('', '');
}

function setRebookOvernightRange(start, end) {
  if (!start) {
    rebookStartDateInput.value = '';
    rebookEndDateInput.value = '';
    rebookSelStart = null;
    rebookSelEnd = null;
  } else {
    const single = !end || end === start;
    rebookStartDateInput.value = start;
    rebookEndDateInput.value = single ? '' : end;
    rebookSelStart = start;
    rebookSelEnd = single ? null : end;
  }
}

document.getElementById('rebookCalPrev')?.addEventListener('click', () => {
  rebookCalMonth.setMonth(rebookCalMonth.getMonth() - 1);
  renderRebookCalendar();
});
document.getElementById('rebookCalNext')?.addEventListener('click', () => {
  rebookCalMonth.setMonth(rebookCalMonth.getMonth() + 1);
  renderRebookCalendar();
});

// Switching between Single date / Date range starts the day selection over.
const paintRebookDropInMode = setupDropInModeToggle('rebookDropInModeGroup', 'rebookDropInModeHint', (mode) => {
  rebookDropInMode = mode;
  rebookPlan = [];
  rebookRangeAnchor = null;
  rebookStartDateInput.value = '';
  renderRebookTimes();
  renderRebookCalendar();
});

function updateRebookFieldVisibility() {
  const type = rebookServiceType.value;
  document.querySelectorAll('[data-rebook-for]').forEach(el => {
    el.hidden = !el.dataset.rebookFor.split(',').includes(type);
  });
  rebookDropInMode = 'single';
  rebookRangeAnchor = null;
  paintRebookDropInMode('single');
  rebookPlan = [];
  rebookSameTimes = true;
  rebookSharedTimes = [];
  rebookSelStart = null;
  rebookSelEnd = null;
  rebookStartDateInput.value = '';
  rebookEndDateInput.value = '';
  if (type === 'Drop-In Visit') {
    renderRebookTimes();
    rebookPresetTimesGroup.hidden = true;
    rebookPresetTimes.innerHTML = '';
  } else if (type === 'Day Care') {
    renderRebookDayCareList();
  } else {
    selectedRebookSlots.clear();
    rebookDropinSlots.innerHTML = '';
    renderRebookPresetTimes();
  }
  renderRebookCalendar();
}
rebookServiceType.addEventListener('change', updateRebookFieldVisibility);
rebookStartDateInput.addEventListener('change', () => {
  if (!isPlausibleDateValue(rebookStartDateInput.value)) return;
  if (rebookServiceType.value === 'Drop-In Visit') {
    // Picking a date adds that day (pre-filled with the client's usual times).
    // The field keeps the last-picked date (it's a required field); pick a
    // different date to add another day.
    const date = rebookStartDateInput.value;
    if (date && !rebookPlan.some((p) => p.date === date)) {
      const presets = getRebookPresetTimes();
      upsertPlanDay(rebookPlan, date, [...presets]);
      // New days inherit the first day's times by default (toggle on).
      const added = rebookPlan.find((p) => p.date === date);
      if (added && added.inherit === undefined) added.inherit = true;
      renderRebookTimes();
    }
    showRebookStatus('', '');
    return;
  }
  if (rebookServiceType.value === 'Day Care') {
    // Picking a date adds that day; pick another date to add more.
    const date = rebookStartDateInput.value;
    if (date && !rebookPlan.some((p) => p.date === date)) {
      rebookPlan.push({ date });
      rebookPlan.sort((a, b) => a.date.localeCompare(b.date));
      renderRebookDayCareList();
    }
    showRebookStatus('', '');
    return;
  }
  // End date can't be before the (possibly new) start date -- also nudges
  // native date pickers to open showing the start date's month.
  rebookEndDateInput.min = rebookStartDateInput.value || '';
  if (rebookEndDateInput.value && rebookEndDateInput.value < rebookStartDateInput.value) {
    rebookEndDateInput.value = '';
  }
});
// A native <input type="date">'s `change` event can fire mid-typing once a
// segment looks "complete" -- e.g. typing just the first digit of a year
// briefly forms a zero-padded date like 0002-07-01, which is technically a
// valid complete date and is *always* before the start date. Without this
// guard, that fires the alert and wipes the field before the user finishes
// typing the year they actually meant. Treat a year far from "now" as still
// mid-edit rather than a deliberate value.
function isPlausibleDateValue(value) {
  if (!value) return false;
  const year = Number(value.slice(0, 4));
  return year >= new Date().getFullYear() - 1;
}
rebookEndDateInput.addEventListener('change', () => {
  if (!isPlausibleDateValue(rebookEndDateInput.value)) return;
  if (rebookStartDateInput.value && rebookEndDateInput.value < rebookStartDateInput.value) {
    alert('End date cannot be before the start date.');
    rebookEndDateInput.value = '';
  }
});
updateRebookFieldVisibility();

function showRebookStatus(message, type) {
  rebookStatus.textContent = message;
  rebookStatus.className = `booking-status ${type || ''}`;
  rebookStatus.hidden = !message;
}

rebookForm.addEventListener('submit', async (e) => {
  e.preventDefault();
  if (!currentPortalData?.clientId) {
    showRebookStatus('Something went wrong — please sign in again.', 'error');
    return;
  }
  const data = new FormData(rebookForm);
  const body = Object.fromEntries(data.entries());
  // Only send petNames when it's a strict subset of the household (one pet,
  // or some-but-not-all of a larger household) -- selecting all of them is
  // the same as not filtering at all, which is what the server already does
  // by default for a whole-household visit.
  const allPetNames = splitPetNames(currentPortalData?.petInfo);
  if (!rebookPetGroup.hidden && selectedRebookPets.size < allPetNames.length) {
    body.petNames = [...selectedRebookPets].join(',');
  }
  let requestDates = [body.startDate];
  let perDayTimes = null;
  let groupId = null;
  if (body.serviceType === 'Drop-In Visit') {
    if (!rebookPlan.length) {
      showRebookStatus('Please pick a date to add at least one day.', 'error');
      return;
    }
    // A day with its "same times as the first day" toggle on inherits the
    // first day's times; otherwise it uses its own.
    if (rebookPlan.some((day, i) => effTimesFor(rebookPlan, day, i).length === 0)) {
      showRebookStatus('Please pick at least one time for each day you added.', 'error');
      return;
    }
    perDayTimes = {};
    rebookPlan.forEach((day, i) => { perDayTimes[day.date] = [...effTimesFor(rebookPlan, day, i)].sort().join(','); });
    requestDates = rebookPlan.map((p) => p.date);
    body.startDate = requestDates[0];
    body.endDate = '';
    body.startTime = [...new Set(rebookPlan.flatMap((day, i) => effTimesFor(rebookPlan, day, i)))].sort().join(',');
    if (requestDates.length > 1) groupId = genGroupId();
  } else if (body.serviceType === 'Day Care') {
    // Day Care: one booking per chosen day, same drop-off/pick-up time for all.
    if (!rebookPlan.length) {
      showRebookStatus('Please pick a date to add at least one day.', 'error');
      return;
    }
    requestDates = rebookPlan.map((p) => p.date);
    body.startDate = requestDates[0];
    body.endDate = '';
    if (requestDates.length > 1) groupId = genGroupId();
  } else if (!body.startDate) {
    // Overnight Stay: the calendar sets the hidden startDate (and endDate for a
    // range). No date picked yet -> nothing to submit.
    showRebookStatus('Please tap a date on the calendar.', 'error');
    return;
  }

  showRebookStatus('Sending your request...', '');
  try {
    const results = [];
    for (const requestDate of requestDates) {
      // A multi-date request creates one booking row per date, but should
      // only notify Misti once (see notify-multi call below), not once per
      // date -- suppress the server's automatic per-booking email here.
      const reqBody = { ...body, startDate: requestDate };
      if (perDayTimes) reqBody.startTime = perDayTimes[requestDate];
      if (groupId) reqBody.groupId = groupId;
      if (requestDates.length > 1) reqBody.suppressEmail = true;
      const res = await fetch(`${BOOKING_API}/api/client-portal/${currentPortalData.clientId}/rebook`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(reqBody),
      });
      const result = await res.json();
      results.push({ date: requestDate, ok: res.ok, error: result.error });
    }
    if (requestDates.length > 1) {
      const successDates = results.filter((r) => r.ok).map((r) => r.date);
      if (successDates.length) {
        try {
          await fetch(`${BOOKING_API}/api/bookings/notify-multi`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              ownerName: currentPortalData.ownerName, ownerPhone: currentPortalData.ownerPhone,
              ownerEmail: currentPortalData.ownerEmail, serviceType: body.serviceType,
              petInfo: currentPortalData.petInfo,
              startTime: perDayTimes ? '' : body.startTime,
              dates: successDates,
            }),
          });
        } catch {
          // notification failure shouldn't block the booking flow
        }
      }
    }
    const failed = results.filter((r) => !r.ok);
    if (failed.length === results.length) {
      showRebookStatus(failed[0].error || 'Something went wrong — please try again.', 'error');
      return;
    }
    showRebookStatus(
      failed.length
        ? `Request sent for ${results.length - failed.length} of ${results.length} date(s). Couldn't book: ${failed.map((f) => `${formatDate(f.date)} (${f.error})`).join('; ')}`
        : "Request sent! We'll confirm it shortly.",
      failed.length ? 'error' : 'success'
    );
    rebookForm.reset();
    updateRebookFieldVisibility();
    // Refresh the My Bookings tab so the new request shows up immediately.
    // Some paper-contract clients have no email on file -- fall back to the
    // same pet-name lookup that got them into this portal in the first place.
    const phone = currentPortalData.ownerPhone;
    const lookupQuery = currentPortalData.ownerEmail
      ? `email=${encodeURIComponent(currentPortalData.ownerEmail)}&phone=${encodeURIComponent(phone)}`
      : `petName=${encodeURIComponent((currentPortalData.petInfo || '').split(';')[0].split(',')[0].trim())}&phone=${encodeURIComponent(phone)}`;
    {
      const res2 = await fetch(`${BOOKING_API}/api/client-portal?${lookupQuery}`);
      const fresh = await res2.json();
      if (fresh.found) {
        currentPortalData.bookings = fresh.bookings;
        renderPortalBookings(fresh.bookings);
      }
    }
  } catch {
    showRebookStatus('Something went wrong — please try again.', 'error');
  }
});

function showSignInStatus(message) {
  signInStatus.textContent = message;
  signInStatus.hidden = !message;
}

function formatClientSince(unixSeconds) {
  if (!unixSeconds) return '';
  const since = new Date(unixSeconds * 1000);
  const now = new Date();
  let months = (now.getFullYear() - since.getFullYear()) * 12 + (now.getMonth() - since.getMonth());
  if (now.getDate() < since.getDate()) months--;
  if (months < 0) months = 0;
  const years = Math.floor(months / 12);
  const remMonths = months % 12;
  const parts = [];
  if (years) parts.push(`${years} year${years === 1 ? '' : 's'}`);
  if (remMonths || !years) parts.push(`${remMonths} month${remMonths === 1 ? '' : 's'}`);
  const dateLabel = since.toLocaleDateString('en-US', { month: 'long', year: 'numeric' });
  return `Client since ${dateLabel} — that's ${parts.join(', ')}! 🐾`;
}

const PROFILE_FIELDS = [
  ['ownerName', 'Name', 'text'],
  ['ownerEmail', 'Email', 'email'],
  ['ownerPhone', 'Phone', 'tel'],
  ['address', 'Address', 'text'],
  ['petInfo', 'Pet(s)', 'text'],
];

let isEditingProfile = false;

function escapeAttr(value) {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/"/g, '&quot;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

// Section titles matching this pattern hold admin-locked rate/contract
// terms and cannot be edited from the client portal.
const LOCKED_SECTION_RE = /contract|rate|fee/i;

function renderSectionValue(value) {
  if (value && typeof value === 'object') {
    return Object.entries(value)
      .filter(([, v]) => v)
      .map(([label, v]) => `<div class="portal-booking-row"><span>${label}</span><span>${v}</span></div>`)
      .join('');
  }
  return `<p>${value}</p>`;
}

function renderSectionEditFields(sectionTitle, value) {
  if (!value || typeof value !== 'object') return '';
  return Object.entries(value)
    .map(([label, v]) => `<div class="portal-booking-row portal-edit-row"><span>${label}</span><input type="text" data-section="${escapeAttr(sectionTitle)}" data-field="${escapeAttr(label)}" value="${escapeAttr(v)}" /></div>`)
    .join('');
}

let activeOverviewSection = 'Your Information';

function renderOverviewBody() {
  const data = currentPortalData;
  const sections = data.sections || {};
  const sectionKeys = ['Your Information', ...Object.keys(sections).filter((k) => sections[k])];

  if (!sectionKeys.includes(activeOverviewSection)) {
    activeOverviewSection = 'Your Information';
  }
  const activeKey = activeOverviewSection;
  const isLockedSection = activeKey !== 'Your Information' && LOCKED_SECTION_RE.test(activeKey);

  let tabsHtml = '';
  if (!isEditingProfile && sectionKeys.length > 1) {
    tabsHtml = '<div class="overview-sub-tabs">' + sectionKeys.map((key) =>
      `<button type="button" class="overview-sub-tab${key === activeKey ? ' active' : ''}" data-section="${escapeAttr(key)}">${key}</button>`
    ).join('') + '</div>';
  }

  let contentHtml;
  if (activeKey === 'Your Information') {
    contentHtml = '<div class="portal-section"><h4>Your Information</h4>';
    contentHtml += renderProfilePicHtml();
    for (const [key, label, type] of PROFILE_FIELDS) {
      const value = data[key] || '';
      if (!value && !isEditingProfile) continue;
      if (isEditingProfile) {
        contentHtml += `<div class="portal-booking-row portal-edit-row"><span>${label}</span><input type="${type}" data-field="${key}" value="${escapeAttr(value)}" /></div>`;
      } else {
        contentHtml += `<div class="portal-booking-row"><span>${label}</span><span>${value}</span></div>`;
      }
    }
    contentHtml += '</div>';
    // The client's own rates: a price per service + the drop-in tier, and
    // nothing else about pricing (the server sends no other pricing data).
    const r = data.rates;
    if (r && !isEditingProfile) {
      const tier = r.dropIn.tier ? ` · ${escapeAttr(r.dropIn.tier)}` : '';
      contentHtml += '<div class="portal-section"><h4>Your Rates</h4>' +
        `<div class="portal-booking-row"><span>Drop-in visit</span><span>$${Number(r.dropIn.rate)} per visit${tier}</span></div>` +
        `<div class="portal-booking-row"><span>Overnight stay</span><span>$${Number(r.overnight.rate)} per night</span></div>` +
        `<div class="portal-booking-row"><span>Day care</span><span>$${Number(r.dayCare.rate)} per day</span></div>` +
        '</div>';
    }
  } else if (isEditingProfile && !isLockedSection) {
    contentHtml = `<div class="portal-section"><h4>${activeKey}</h4>${renderSectionEditFields(activeKey, sections[activeKey])}</div>`;
    if (isPetProfileSection(activeKey)) contentHtml += renderPhotosHtml();
  } else {
    contentHtml = `<div class="portal-section"><h4>${activeKey}</h4>${renderSectionValue(sections[activeKey])}</div>`;
    if (isPetProfileSection(activeKey)) contentHtml += renderPhotosHtml();
  }

  portalOverviewBody.innerHTML = tabsHtml + contentHtml;
  editProfileBtn.hidden = isEditingProfile || isLockedSection;
}

function isPetProfileSection(sectionTitle) {
  return /dog profile|pet profile|cat profile/i.test(sectionTitle);
}

function updateWelcomeAvatar() {
  const data = currentPortalData;
  const avatar = data?.profilePhoto || data?.photos?.[0];
  if (avatar) {
    welcomeAvatar.src = `${BOOKING_API}/uploads/${avatar}`;
    welcomeAvatar.hidden = false;
  } else {
    welcomeAvatar.hidden = true;
    welcomeAvatar.src = '';
  }
}

function renderProfilePicHtml() {
  const data = currentPortalData;
  if (!data?.clientId) return '';
  const profilePhoto = data.profilePhoto;
  const fallback = data.photos?.[0];
  const avatar = profilePhoto || fallback;
  const imgHtml = avatar
    ? `<img src="${BOOKING_API}/uploads/${avatar}" alt="Profile picture" class="portal-avatar-img" />`
    : `<span class="portal-avatar-placeholder">🐾</span>`;
  const removeHtml = profilePhoto
    ? `<button type="button" id="portalProfilePicRemove" class="btn btn-outline">Remove</button>`
    : '';
  return `
    <div class="portal-avatar-row">
      ${imgHtml}
      <div class="portal-avatar-actions">
        <label class="btn btn-outline" for="portalProfilePicInput">Set Profile Picture</label>
        <input type="file" accept="image/*" hidden id="portalProfilePicInput" />
        ${removeHtml}
      </div>
    </div>
    <p id="portalProfilePicStatus" class="booking-status" hidden></p>
  `;
}

async function uploadProfilePic(file) {
  if (!file || !currentPortalData?.clientId) return;
  const formData = new FormData();
  formData.append('photo', file);
  const status = document.getElementById('portalProfilePicStatus');
  if (status) { status.textContent = 'Uploading...'; status.hidden = false; }
  try {
    const res = await fetch(`${BOOKING_API}/api/client-portal/${currentPortalData.clientId}/profile-photo`, {
      method: 'POST',
      body: formData,
    });
    if (!res.ok) throw new Error('bad response');
    const result = await res.json();
    currentPortalData.profilePhoto = result.profilePhoto;
    updateWelcomeAvatar();
    renderOverviewBody();
  } catch {
    if (status) { status.textContent = 'Upload failed — please try again.'; status.hidden = false; }
  }
}

async function removeProfilePic() {
  if (!currentPortalData?.clientId) return;
  try {
    const res = await fetch(`${BOOKING_API}/api/client-portal/${currentPortalData.clientId}/profile-photo`, {
      method: 'DELETE',
    });
    if (!res.ok) throw new Error('bad response');
    const result = await res.json();
    currentPortalData.profilePhoto = result.profilePhoto;
    updateWelcomeAvatar();
    renderOverviewBody();
  } catch {}
}

function renderPhotosHtml() {
  const data = currentPortalData;
  if (!data.clientId) return '';
  const photos = data.photos || [];
  const limit = data.photoLimit || 2;
  const photosHtml = photos.map((p) => `
    <div class="portal-photo">
      <img src="${BOOKING_API}/uploads/${p}" alt="Pet photo" />
      <button type="button" class="portal-photo-remove" data-path="${escapeAttr(p)}">&times;</button>
    </div>
  `).join('');
  const addHtml = photos.length < limit
    ? `<label class="portal-photo-add">+<input type="file" accept="image/*" multiple hidden id="portalPhotoInput" /></label>`
    : '';
  return `
    <div class="portal-section">
      <h4>Pet Photos</h4>
      <div class="portal-photos">${photosHtml}${addHtml}</div>
      <p id="portalPhotoStatus" class="booking-status" hidden></p>
    </div>
  `;
}

async function uploadClientPhotos(files) {
  if (!files || !files.length || !currentPortalData?.clientId) return;
  const formData = new FormData();
  for (const file of files) formData.append('photos', file);
  const status = document.getElementById('portalPhotoStatus');
  if (status) { status.textContent = 'Uploading...'; status.hidden = false; }
  try {
    const res = await fetch(`${BOOKING_API}/api/client-portal/${currentPortalData.clientId}/photos`, {
      method: 'POST',
      body: formData,
    });
    if (!res.ok) throw new Error('bad response');
    const result = await res.json();
    currentPortalData.photos = result.photos;
    if (result.limit) currentPortalData.photoLimit = result.limit;
    renderOverviewBody();
  } catch {
    if (status) { status.textContent = 'Upload failed — please try again.'; status.hidden = false; }
  }
}

async function removeClientPhoto(path) {
  if (!currentPortalData?.clientId) return;
  try {
    const res = await fetch(`${BOOKING_API}/api/client-portal/${currentPortalData.clientId}/photos`, {
      method: 'DELETE',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ path }),
    });
    if (!res.ok) throw new Error('bad response');
    const result = await res.json();
    currentPortalData.photos = result.photos;
    renderOverviewBody();
  } catch {}
}

portalOverviewBody.addEventListener('click', (e) => {
  const tabBtn = e.target.closest('.overview-sub-tab');
  if (tabBtn) {
    activeOverviewSection = tabBtn.dataset.section;
    renderOverviewBody();
    return;
  }
  const removeBtn = e.target.closest('.portal-photo-remove');
  if (removeBtn) {
    removeClientPhoto(removeBtn.dataset.path);
    return;
  }
  if (e.target.closest('#portalProfilePicRemove')) {
    removeProfilePic();
  }
});

portalOverviewBody.addEventListener('change', (e) => {
  if (e.target.id === 'portalPhotoInput') {
    uploadClientPhotos(e.target.files);
  }
  if (e.target.id === 'portalProfilePicInput') {
    uploadProfilePic(e.target.files?.[0]);
  }
});

function renderPortalOverview(data) {
  currentPortalData = data;
  isEditingProfile = false;
  activeOverviewSection = 'Your Information';
  editProfileActions.hidden = true;
  showEditProfileStatus('');
  updateWelcomeAvatar();
  renderOverviewBody();
  renderRebookPetOptions();
  selectedRebookSlots.clear();
  renderRebookPresetTimes();
}

// Best-effort split of a free-text pet_info string into individual pet
// names, so multi-pet clients can pick which pet(s) a new visit is for.
// Handles "Name (Type, Age), Name2 (...)", "Name, Type; Name2, Type2", and
// plain "Name1 and Name2, Type" where the name field itself joins multiple
// pets with "and"/"&" (e.g. "Leo and Lainey, dogs" or "Sadie & Ellie, Pug &
// Puggle, ...") -- common enough in freeform-entered records to split on.
function splitPetNames(petInfo) {
  const str = String(petInfo || '').trim();
  if (!str) return [];
  if (str.includes('(')) {
    return [...str.matchAll(/([^,()]+?)\s*\([^)]*\)/g)].map((m) => m[1].trim()).filter(Boolean);
  }
  if (str.includes(';')) {
    return str.split(';').map((s) => s.split(',')[0].trim()).filter(Boolean);
  }
  const nameField = str.split(',')[0].trim();
  const names = nameField.split(/\s+(?:and|&)\s+/i).map((n) => n.trim()).filter(Boolean);
  return names.length ? names : [str].filter(Boolean);
}

// Multi-pet households can request a visit for either pet alone or both
// together -- toggle buttons (same pattern as the time-slot picker) default
// to all pets selected (the whole household).
function renderRebookPetOptions() {
  const names = splitPetNames(currentPortalData?.petInfo);
  if (names.length < 2) {
    rebookPetGroup.hidden = true;
    rebookPetName.innerHTML = '';
    selectedRebookPets = new Set();
    return;
  }
  if (selectedRebookPets.size === 0) selectedRebookPets = new Set(names);
  rebookPetName.innerHTML = '';
  names.forEach((name) => {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = `slot-btn ${selectedRebookPets.has(name) ? 'slot-selected' : 'slot-available'}`;
    btn.textContent = name;
    btn.addEventListener('click', () => {
      if (selectedRebookPets.has(name)) selectedRebookPets.delete(name);
      else selectedRebookPets.add(name);
      // Never let it drop to zero pets selected -- that's not a valid choice.
      if (selectedRebookPets.size === 0) selectedRebookPets.add(name);
      renderRebookPetOptions();
    });
    rebookPetName.appendChild(btn);
  });
  rebookPetGroup.hidden = false;
}

// Mirrors the published Cancellation Policy on the Forms & Policies page.
function cancellationPolicyInfo(startDateStr) {
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  const daysUntil = Math.round((new Date(`${startDateStr}T00:00:00`) - today) / 86400000);
  if (daysUntil >= 5) {
    return 'This appointment is 5 or more days away, so per our Cancellation Policy any money you\'ve prepaid will be fully refunded (100%).';
  } else if (daysUntil >= 1) {
    return 'This appointment is less than 5 days away. Per our Cancellation Policy, 50% of the total scheduled service fee applies — you\'ll be refunded 50% of any prepayment.';
  } else {
    return 'This appointment is within 24 hours (or has already started). Per our Cancellation Policy, 100% of the total scheduled service fee applies and no refund will be issued.';
  }
}

const CANCELLABLE_STATUSES = new Set(['pending', 'approved']);

function bookingCardHtml(b) {
  const dates = b.end_date && b.end_date !== b.start_date
    ? `${formatDate(b.start_date)} – ${formatDate(b.end_date)}`
    : formatDate(b.start_date);
  const cancelUi = CANCELLABLE_STATUSES.has(b.status) ? `
    <div class="portal-cancel-actions">
      <button type="button" class="btn btn-outline btn-cancel-reservation" data-booking-id="${b.id}" data-start-date="${b.start_date}">Cancel Reservation</button>
    </div>
    <div class="portal-cancel-confirm" data-booking-id="${b.id}" hidden></div>
  ` : '';
  return `
    <div class="portal-booking-card">
      <div class="portal-booking-row">
        <span><strong>${b.service_type}</strong><br />${dates}</span>
        <span class="portal-status portal-status-${b.status}">${b.status}</span>
      </div>
      ${cancelUi}
    </div>
  `;
}

// Server already returns every booking on file for the client (no date or
// status filter) -- this just groups them so upcoming/in-progress visits
// are clearly separated from history instead of one undifferentiated list.
function renderPortalBookings(bookings) {
  if (!bookings || !bookings.length) {
    portalBookingsBody.innerHTML = '<p>No bookings yet.</p>';
    return;
  }
  const today = new Date().toISOString().slice(0, 10);
  const isUpcoming = (b) => (b.end_date || b.start_date) >= today;
  const upcoming = bookings.filter(isUpcoming).sort((a, b) => a.start_date.localeCompare(b.start_date));
  const past = bookings.filter((b) => !isUpcoming(b)).sort((a, b) => b.start_date.localeCompare(a.start_date));

  let html = '';
  if (upcoming.length) {
    html += '<h4 class="portal-bookings-heading">Upcoming &amp; Current</h4>' + upcoming.map(bookingCardHtml).join('');
  }
  if (past.length) {
    html += '<h4 class="portal-bookings-heading">Past</h4>' + past.map(bookingCardHtml).join('');
  }
  portalBookingsBody.innerHTML = html;
}

portalBookingsBody.addEventListener('click', async (e) => {
  const cancelBtn = e.target.closest('.btn-cancel-reservation');
  if (cancelBtn) {
    const { bookingId, startDate } = cancelBtn.dataset;
    const confirmPanel = portalBookingsBody.querySelector(`.portal-cancel-confirm[data-booking-id="${bookingId}"]`);
    if (!confirmPanel) return;
    confirmPanel.hidden = false;
    cancelBtn.hidden = true;
    confirmPanel.innerHTML = `
      <p>${cancellationPolicyInfo(startDate)}</p>
      <div class="portal-cancel-confirm-actions">
        <button type="button" class="btn btn-outline btn-keep-reservation">No, keep my reservation</button>
        <button type="button" class="btn btn-primary btn-confirm-cancel" data-booking-id="${bookingId}">Yes, cancel reservation</button>
      </div>
    `;
    return;
  }

  const keepBtn = e.target.closest('.btn-keep-reservation');
  if (keepBtn) {
    const confirmPanel = keepBtn.closest('.portal-cancel-confirm');
    const cancelActions = confirmPanel.previousElementSibling;
    confirmPanel.hidden = true;
    confirmPanel.innerHTML = '';
    cancelActions.querySelector('.btn-cancel-reservation').hidden = false;
    return;
  }

  const confirmBtn = e.target.closest('.btn-confirm-cancel');
  if (confirmBtn) {
    const { bookingId } = confirmBtn.dataset;
    const confirmPanel = confirmBtn.closest('.portal-cancel-confirm');
    confirmPanel.innerHTML = '<p>Cancelling…</p>';
    try {
      const res = await fetch(`${BOOKING_API}/api/client-portal/bookings/${bookingId}/cancel`, { method: 'POST' });
      if (!res.ok) throw new Error('bad response');
      const result = await res.json();
      confirmPanel.innerHTML = `<p>${result.policyNote}</p>`;
      if (currentPortalData?.bookings) {
        const booking = currentPortalData.bookings.find(b => String(b.id) === String(bookingId));
        if (booking) booking.status = 'cancelled';
        renderPortalBookings(currentPortalData.bookings);
      }
    } catch (err) {
      confirmPanel.innerHTML = '<p>Something went wrong cancelling this reservation. Please try again or contact us directly.</p>';
    }
  }
});

function showEditProfileStatus(message) {
  editProfileStatus.textContent = message;
  editProfileStatus.hidden = !message;
}

editProfileBtn.addEventListener('click', () => {
  if (!currentPortalData) return;
  isEditingProfile = true;
  showEditProfileStatus('');
  editProfileActions.hidden = false;
  renderOverviewBody();
});

cancelEditProfileBtn.addEventListener('click', () => {
  isEditingProfile = false;
  showEditProfileStatus('');
  editProfileActions.hidden = true;
  renderOverviewBody();
});

saveProfileBtn.addEventListener('click', async () => {
  if (!currentPortalData) return;

  const updates = { clientId: currentPortalData.clientId };
  const sectionUpdates = {};
  portalOverviewBody.querySelectorAll('[data-field]').forEach((input) => {
    const section = input.dataset.section;
    if (section) {
      sectionUpdates[section] = sectionUpdates[section] || {};
      sectionUpdates[section][input.dataset.field] = input.value.trim();
    } else {
      updates[input.dataset.field] = input.value.trim();
    }
  });
  if (Object.keys(sectionUpdates).length) updates.sections = sectionUpdates;

  showEditProfileStatus('Saving...');
  try {
    const res = await fetch(`${BOOKING_API}/api/client-portal`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(updates),
    });
    if (!res.ok) throw new Error('bad response');
    const result = await res.json();

    currentPortalData = {
      ...currentPortalData,
      ...updates,
      clientId: result.clientId ?? currentPortalData.clientId,
    };

    if (Object.keys(sectionUpdates).length) {
      const mergedSections = { ...(currentPortalData.sections || {}) };
      for (const [title, fields] of Object.entries(sectionUpdates)) {
        mergedSections[title] = { ...(mergedSections[title] || {}), ...fields };
      }
      currentPortalData.sections = mergedSections;
    }

    reviewOwnerName = currentPortalData.ownerName;
    reviewOwnerEmail = currentPortalData.ownerEmail;
    reviewOwnerPhone = currentPortalData.ownerPhone;

    const firstName = (currentPortalData.ownerName || '').split(' ')[0] || 'there';
    welcomeTitle.textContent = `Welcome Back, ${firstName}! 🐾`;

    isEditingProfile = false;
    editProfileActions.hidden = true;
    showEditProfileStatus('');
    renderOverviewBody();
  } catch {
    showEditProfileStatus('Something went wrong — please try again.');
  }
});

function openPetSignInModal() {
  petSignInModal.hidden = false;
  document.body.style.overflow = 'hidden';
}

function closePetSignInModal() {
  petSignInModal.hidden = true;
  document.body.style.overflow = '';
}

signInBtn.addEventListener('click', () => {
  showSignInStatus('');
  openPetSignInModal();
});

newClientBtn.addEventListener('click', () => {
  openBookingModal();
});

petSignInModalClose.addEventListener('click', closePetSignInModal);
petSignInModal.addEventListener('click', (e) => {
  if (e.target === petSignInModal) closePetSignInModal();
});

petSignInForm.addEventListener('submit', async (e) => {
  e.preventDefault();
  const petName = document.getElementById('signInPetName').value.trim();
  const phone = document.getElementById('signInPhone').value.trim();
  if (!petName || !phone) return;

  showSignInStatus('Looking you up...');
  try {
    const res = await fetch(`${BOOKING_API}/api/client-portal?petName=${encodeURIComponent(petName)}&phone=${encodeURIComponent(phone)}`);
    const data = await res.json();
    if (!data.found) {
      showSignInStatus("We couldn't find an account with that pet name and phone.");
      return;
    }

    showSignInStatus('');
    const firstName = (data.ownerName || '').split(' ')[0] || 'there';
    welcomeTitle.textContent = `Welcome Back, ${firstName}! 🐾`;
    welcomeSince.textContent = formatClientSince(data.clientSince);

    renderPortalOverview(data);
    renderPortalBookings(data.bookings);

    reviewOwnerName = data.ownerName || '';
    reviewOwnerEmail = data.ownerEmail || '';
    reviewOwnerPhone = data.ownerPhone || '';

    switchClientTab('overview');
    closePetSignInModal();
    openWelcomeModal();
  } catch {
    showSignInStatus('Something went wrong — please try again.');
  }
});

// ── Welcome modal tabs ───────────────────────────────────────────────────────
const clientTabs = document.querySelectorAll('.client-tab');
const clientTabContents = {
  overview: document.getElementById('portalTabOverview'),
  book: document.getElementById('portalTabBook'),
  bookings: document.getElementById('portalTabBookings'),
  review: document.getElementById('portalTabReview'),
};

function switchClientTab(name) {
  clientTabs.forEach(tab => tab.classList.toggle('active', tab.dataset.tab === name));
  for (const [key, el] of Object.entries(clientTabContents)) {
    el.hidden = key !== name;
  }
  // The rebook calendar renders empty if it was built while its tab was hidden
  // (some browsers skip layout for display:none) — (re)render when it's shown.
  if (name === 'book') renderRebookCalendar();
}

clientTabs.forEach(tab => tab.addEventListener('click', () => switchClientTab(tab.dataset.tab)));

// ── Leave a Review ───────────────────────────────────────────────────────────
let reviewOwnerName = '';
let reviewOwnerEmail = '';
let reviewOwnerPhone = '';

const reviewStars = document.querySelectorAll('.review-star');
const reviewRatingInput = document.getElementById('reviewRating');
const reviewForm = document.getElementById('reviewForm');
const reviewStatus = document.getElementById('reviewStatus');

reviewStars.forEach(star => {
  star.addEventListener('click', () => {
    const value = Number(star.dataset.value);
    reviewRatingInput.value = value;
    reviewStars.forEach(s => s.classList.toggle('selected', Number(s.dataset.value) <= value));
  });
});

reviewForm.addEventListener('submit', async (e) => {
  e.preventDefault();
  const rating = Number(reviewRatingInput.value);
  const text = document.getElementById('reviewText').value.trim();

  if (!rating) {
    reviewStatus.textContent = 'Please select a star rating.';
    reviewStatus.hidden = false;
    return;
  }

  reviewStatus.textContent = 'Submitting...';
  reviewStatus.hidden = false;

  try {
    const res = await fetch(`${BOOKING_API}/api/reviews`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        ownerName: reviewOwnerName,
        ownerEmail: reviewOwnerEmail,
        ownerPhone: reviewOwnerPhone,
        rating,
        text,
      }),
    });
    if (!res.ok) throw new Error('failed');

    reviewStatus.textContent = "Thank you! Your review has been submitted for approval. 🐾";
    reviewForm.reset();
    reviewRatingInput.value = 0;
    reviewStars.forEach(s => s.classList.remove('selected'));
  } catch {
    reviewStatus.textContent = 'Something went wrong submitting your review — please try again.';
  }
});

// ── Approved site reviews ────────────────────────────────────────────────────
async function loadSiteReviews() {
  const track = document.getElementById('reviewsTrack');
  if (!track) return;
  try {
    const res = await fetch(`${BOOKING_API}/api/reviews`);
    if (!res.ok) return;
    const reviews = await res.json();
    track.insertAdjacentHTML('beforeend', reviews.map(r => `
      <div class="review-card reveal in-view">
        <div class="stars">${'★'.repeat(r.rating)}${'☆'.repeat(5 - r.rating)}</div>
        <p>"${r.review_text}"</p>
        <span class="review-name">— ${r.owner_name}</span>
      </div>
    `).join(''));
  } catch {
    // reviews unavailable — leave the static testimonials as-is
  }
}

loadSiteReviews();

// ── Reviews & photos card stacks ─────────────────────────────────────────────
// Each stack shows one card at a time. Every tick either flips the front
// card to its back (revealing the full review) or, if already flipped,
// unflips it and sends it to the bottom of the stack so the next card rises
// to the top showing its front.
const STACK_TICK_MS = 6000;
// Written reviews need time to read -- they rotate at half the photo speed.
const REVIEW_TICK_MS = 12000;

function setupStack(stack, prevBtn, nextBtn, { flip = true, tickMs = STACK_TICK_MS } = {}) {
  if (!stack) return;
  const cards = [...stack.querySelectorAll('.review-card')];
  if (!cards.length) return;
  let order = cards.map((_, i) => i);
  let showingBack = false;

  function render() {
    cards.forEach(card => card.classList.remove('active'));
    order.forEach((cardIndex, pos) => {
      const card = cards[cardIndex];
      card.style.setProperty('--stack-pos', pos);
      card.style.zIndex = cards.length - pos;
      if (pos === 0) card.classList.add('active');
    });
  }

  function advance() {
    cards[order[0]].classList.remove('flipped');
    order.push(order.shift());
    showingBack = false;
    render();
  }

  function tick() {
    if (!flip) {
      advance();
      return;
    }
    if (showingBack) {
      advance();
    } else {
      cards[order[0]].classList.add('flipped');
      showingBack = true;
    }
  }

  render();
  let timer = setInterval(tick, tickMs);

  if (flip) {
    cards.forEach(card => {
      card.addEventListener('click', () => {
        if (!card.classList.contains('active')) return;
        card.classList.toggle('flipped');
        showingBack = card.classList.contains('flipped');
      });
    });
  }

  if (prevBtn) prevBtn.addEventListener('click', () => {
    cards[order[0]].classList.remove('flipped');
    order.unshift(order.pop());
    showingBack = false;
    render();
  });
  if (nextBtn) nextBtn.addEventListener('click', () => advance());

  [prevBtn, nextBtn].forEach(btn => {
    if (!btn) return;
    btn.addEventListener('click', () => {
      clearInterval(timer);
      timer = setInterval(tick, tickMs);
    });
  });
}

setupStack(document.getElementById('reviewsTrack'), document.querySelector('.reviews-prev'), document.querySelector('.reviews-next'), { flip: false, tickMs: REVIEW_TICK_MS });
// ── Happy Clients photos ─────────────────────────────────────────────────────
// Swap the static placeholder cards for the photos Misti has featured in the
// admin (/api/site-photos). If the feed is empty or unreachable, the
// placeholders stay. The stack is set up only after the swap, since
// setupStack captures its cards once.
async function loadSitePhotos() {
  const track = document.getElementById('photosTrack');
  if (!track) return;
  try {
    const res = await fetch(`${BOOKING_API}/api/site-photos`);
    if (!res.ok) return;
    const photos = await res.json();
    if (!Array.isArray(photos) || !photos.length) return;
    const esc = s => String(s || '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
    track.innerHTML = photos.map((p, i) => {
      const name = esc(p.petName);
      return `
      <div class="review-card photo-card">
        <div class="review-card-inner">
          <div class="review-card-front photo-real">
            <img src="${esc(BOOKING_API + p.url)}" alt="${name ? `${name}, a happy Wags and Whiskers client` : 'A happy Wags and Whiskers client'}" ${i > 1 ? 'loading="lazy"' : ''} decoding="async" />
            <span class="review-flip-hint">Tap for details</span>
          </div>
          <div class="review-card-back photo-placeholder">
            <span class="photo-icon">🐾</span>
            <p>${name ? `Meet ${name}! One of our happy, spoiled clients.` : 'One of our happy, spoiled clients!'}</p>
          </div>
        </div>
      </div>`;
    }).join('');
  } catch {
    // photos unavailable — leave the placeholder cards as-is
  }
}

loadSitePhotos().finally(() => {
  setupStack(document.getElementById('photosTrack'), document.querySelector('.photos-prev'), document.querySelector('.photos-next'));
});
