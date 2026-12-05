# Sprint 6 review fixes — 5 December 2026

This report covers the changes made after the Sprint 6 walkthrough. It lists what was reported, what changed, and how it was checked.

## Summary

| # | Reported problem | Story | Change |
| --- | --- | --- | --- |
| 1 | The client's event schedule still showed **In progress** after staff marked the activity done | 11.1 / 17.2 | The client schedule now returns each activity's staff progress and shows Done as soon as staff finish |
| 2 | The manager's Execution tab did not update until the menu was reopened | 11.1 / 11.2 | Brief progress refreshes every 5 seconds and when the window regains focus |
| 3 | After the manager finalizes the schedule, the client should see a different status, and **Ready to start** once everything is done | 11.1 | New order stages: Finalized / Schedule ready / Sent to staff / Ready to start / Staff declined |
| 4 | Staff need a way to cancel an assignment | 11.2 | Staff can decline a brief before starting it; the manager is alerted and reassigns it |
| 5 | Managers need a separate archive of closed orders | 15.2 | Orders list split into **Active orders** and **Archive**; the client tab is renamed **Archive** |
| 6 | Year + half-year selectors are awkward for picking a period | 18.1 | Calendar date-range picker with presets |
| 7 | It was not clear how busy periods are analysed; the first chart did not look serious | 18.1 | New **Busy periods** panel: weekday × time-of-day heatmap, trend line, key figures and a generated summary |
| 8 | Reviews should be browsable one by one with search, filters and sorting | 19.2 | New **Client reviews** browser with search, star/venue/service filters, sorting and paging |

## Details

### 1–2. Live execution progress (11.1)

- `GET /api/orders/{id}/schedule` now returns `progress` (`sent`, `acknowledged`, `in-progress`, `completed`, `declined`) and `completedAt` per activity. Staff identity and brief contents remain private.
- The client timeline uses staff progress before the clock: an activity finished early shows **Done**, one still running after its slot shows **In progress**. When everything is done before the rental ends, the timeline says “All activities are done — the team has finished.”
- The client schedule refreshes every 10 seconds. The manager's Execution panel re-reads only the plan every 5 seconds (no loading flash, edits untouched) and on window focus. A new plan version reloads the whole panel.

### 3. Order stages after payment (11.1)

| Stage | Client sees | Team sees |
| --- | --- | --- |
| Paid, no plan / plan in progress | Confirmed | Paid / Planning |
| Schedule finalized | **Schedule ready** | **Finalized** |
| Sent, not every brief confirmed | Schedule ready | Sent to staff |
| Payment, plan and every staff confirmation in place | **Ready to start** | **Ready to start** |
| Staff working | In progress | In progress |
| All briefs done | Completed | Completed |
| A brief was declined | Schedule ready | **Staff declined** |

### 4. Staff can decline a brief (11.2)

- `PATCH /api/staff/briefs/{id}` accepts `declined` from `sent` or `acknowledged`. A started or completed brief cannot be declined.
- Staff see **Can’t do it** with a confirmation step. Declined briefs move to **Declined or withdrawn**.
- Managers see the order as **Staff declined**, a “1 declined · Reassign with Change plan” Staff column, and a warning plus a Declined counter in the Execution tab. **Change plan** withdraws the briefs so a new person can be assigned.
- `StaffProgress` gained a `Declined` count.

### 5. Order archive (15.2)

- Manager/admin **Orders** has **Active orders** (default) and **Archive** (completed, expired and cancelled; newest first). The status filter lists only statuses present in the current list.
- Client **My bookings** → the **Closed** tab is now **Archive**.
- Archiving still never deletes records: it sets `ArchivedAt`; invoices, payments and statements stay.

### 6. Period picker (18.1)

- One button opens a calendar with two months and presets (This month, Last month, Last 30 days, This quarter, This half-year, Previous half-year, This year, Last year). Click the first and last day, then **Apply**. Days more than 366 days away are disabled. Esc or clicking outside closes it. On phones it opens as a bottom sheet with one month.
- The analytics API already accepted any `from`/`to`; the UI now sends the chosen days (end exclusive).
- The **Biannual audit** keeps its own half-year selector, since story 18.2 is defined per half-year. **Export half-year CSV** moved into that block.

### 7. Busy-period analysis (18.1)

Under the report totals, the **Busy periods** panel shows:

- **Key figures:** peak day/week/month, busiest time slot, busiest weekday and the number of idle periods.
- **Occupancy by weekday and time of day:** a heatmap of reserved venue-hours in 2-hour slots. Each booking is spread over the hours it occupies. A single green ramp is used: darker means busier. Hovering a cell shows its exact value.
- **Demand over the period:** a line chart of reserved hours or bookings per day (≤ 31 days), week (≤ 120 days) or month. It has gridlines, axis ticks, the annotated peak and a hover crosshair.
- **Summary:** generated by fixed rules from the same numbers. No free text is written by hand or by AI. It names the peak, the busiest slot and weekday, the idle periods and the highest/lowest venue utilization.

Cancelled and expired bookings are excluded. The panel uses local time; the server report tables keep UTC months.

### 8. Review browser (19.2)

- `GET /api/reviews/feedback` accepts:
  - `q` — matches the comment, order number, venue or service name; case-insensitive, with wildcards escaped;
  - `rating`, `premiseId`, `serviceId`;
  - `withComment`;
  - `sort` — `newest`, `oldest`, `highest`, `lowest` or `event`;
  - `pageSize` — up to 50.

  It returns the total, the average, star counts (ignoring the star filter) and the venue name and event date per review. Managers still see only their assigned bookings, and client identity is never returned.
- **Reports → Client feedback** shows the latest three reviews and **View all N reviews**. In **Venue and service ratings**, each name and the **Read reviews** button open the browser already filtered to that venue or service.
- The browser shows numbered review cards and highlights the search term. It pages ten reviews at a time.

## Files

- Backend:
  - `Controllers/ClientScheduleController.cs`
  - `Controllers/StaffBriefsController.cs`
  - `Controllers/ReviewsController.cs`
  - `Contracts/OrderingContracts.cs`
  - `Services/OrderingService.cs`
- Frontend, new:
  - `src/components/DateRangePicker.jsx`
  - `src/components/BusyPeriods.jsx`
  - `src/components/ReviewsExplorer.jsx`
- Frontend, updated:
  - `EventTimeline.jsx`
  - `ExecutionPanel.jsx`
  - `LifecyclePanels.jsx`
  - `PeriodReports.jsx`
  - `Analytics.jsx`
  - `OrderQueue.jsx`
  - `MyEvents.jsx`
  - `StaffWorkspace.jsx`
  - `utils.js`
  - `execution.js`
  - `useLiveData.js`
  - `services/api.js`
  - `styles/sprint-additions.css`

No database migration is needed: brief status is a string column, and the new fields are computed.

## Verification (5 December 2026)

- **Backend tests:** 42 of 42 passed against a local PostgreSQL instance (`HAPPYHOLIDAY_TEST_POSTGRES`). No tests were skipped.
- **Frontend tests:** `node --test tests/frontend.test.js`, 29 of 29 passed. The production Vite build passed.
- **API checks on the local database:**
  - the schedule returns `progress: completed`;
  - declining a brief changes the order's staff counts to `declined: 1`; the brief was restored afterwards;
  - review filters (`q`, `rating`, `withComment`, `sort`) return the expected counts;
  - `pageSize=99` is rejected with 400.
- **Browser walkthrough (admin):**
  - the period picker recalculates the report (this half-year: 23 bookings; last year: 0);
  - the busy-period heatmap and trend render, with hover tooltips;
  - review search for “cold” highlights one review; the 2★ filter and “Lowest rating” sort work;
  - the Archive tab and the new status labels render.

### Demo data added to the local database (not part of the repository)

These records were added to the local development database only, all through the API except where noted. They are not in the repository.

- **Ended unpaid booking (Expired):** invoice delivered, never paid; the lifecycle worker expired it.
- **Ended partially paid booking:** paid, then a longer rental was approved, leaving a balance due. It stays flagged in the audit as “Ended bookings with a payment on record”.
- **Ten completed, paid bookings with client reviews (ratings 1–5)** for the review browser. The comments are invented demo text.

To make the bookings end in the past, their dates were moved directly in the database.
