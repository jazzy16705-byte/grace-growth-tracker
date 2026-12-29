# Grace growth tracker

A tracker for a small sales team. It works out each lead's stage and next step from messages, calls and contact rules, so nobody updates a status by hand.

![Dashboard with follow ups due and outreach by week, on sample data](dashboard/screenshot.png)

**All data in this repository is made up.** No real clinics, people or phone numbers are included.

## How it works

1. `db/00_outreach_core.sql` is a minimal version of the outreach tables (accounts, messages, calls, phone checks).
2. `db/01_tracker.sql` adds three tables and three views. `tracker_board` is the main one.
3. `dashboard/` draws the follow ups, weekly outreach, leads and content.

## Rules worth noticing

- **An opt out always wins**, whatever else is true about the lead.
- **A number on the federal do not call list** becomes "Email only", or "Skip, no email".
- **A phone check older than 31 days** counts as out of date.
- **An automatic reply** such as "We are closed" doesn't count as someone waiting. The first version got this wrong, and a test now covers it.
- **Row level security** is on, and signed out visitors can't read anything.

## Run it

Open `dashboard/index.html` in a browser to see the dashboard with sample data.

To test the database rules (Node 20 or newer):

```
npm install
npm test
```

The tests load the SQL into an in memory Postgres, so you don't need a database.

## Limits

The original dashboard was hosted and read live data from Supabase. This version uses sample data and a small stand in, `dashboard/runtime.js`.

Requirements and rules by the project owner. Code written with Claude, an AI model.
