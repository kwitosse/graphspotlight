# Edit a proofing schedule

Edit a dependency in a small schedule and see dates move or a cycle get
rejected. Use this as a recipe for editable schedules in your own app.

<a href="/storybook/?path=/story/dependency-schedule--edit-review-input" target="_self">Open the editable schedule</a>. Four synthetic jobs share two team lanes. Choose **Make proof** and apply the dependency. Review begins on May 13 and handoff moves to May 14. Choose **Hand off** and apply again to see the cycle rejection. **Reset schedule** restores every original date and dependency.

The host owns one editable finish-to-start link, `review-input`. Its target is always `review`. The saved dependency list identifies both endpoints and labels the two fixed links. Applying an edit builds a candidate graph and passes it to `analyzeCriticalPath`. Only an acyclic candidate replaces the saved schedule. The team-lane recipe supplies lane membership and order. The time-window recipe tests the workday slots against each job interval.

## Copy into a React app

Use React and its TypeScript types with compatible installed versions of `@graphspotlight/core`, `@graphspotlight/analytics`, `@graphspotlight/layouts`, `@graphspotlight/renderer` and `@graphspotlight/engine`. Expand the three source panels in the story and use **Copy code** to save each file under its displayed name in the same directory. Render the component in your app:

```tsx
import { DependencySchedule } from './dependency-schedule.js'

export function App() {
  return <DependencySchedule />
}
```

## Read the dates

The six-column window starts on Thursday, May 7, 2026 and ends on Thursday, May 14. Each column represents one full UTC weekday. The job dates shown under the labels include both the first and last occupied workday. Friday and Monday are adjacent slots. A job finishing on Friday releases its successor for Monday. Durations and slack use the same workday units. The last project workday includes all jobs, even when handoff is earlier.

The fixture has fixed positive durations, shared weekdays and finish-to-start links with zero lag. Teams group jobs for reading. There is no capacity limit, holiday list or persistence. Reloading starts a fresh copy. In the repository, run `node scripts/check-dependency-schedule-consumer.mjs` after building the Storybook to verify the browser copy against locally packed packages.
