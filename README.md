# Placement Viewer

A local website that turns the IITB placement blog into searchable lists and statistics.

It runs on your own computer and is not meant to be hosted.

## What It Does

- Finds any roll number, name or company with `Ctrl K`
- Shows who is on a selection list
- Shows who is not on one yet
- Lists every shortlist and waitlist for each student
- Lists roles, CPI cutoff and shortlists for each company
- Shows selections and companies for each placement day
- Shows what changed at the last sync
- Searches all blog posts
- Reports problems found in the posts

## Tech Stack

- Python 3 with Flask
- BeautifulSoup for posts
- `openpyxl` and `pdfplumber` for linked lists
- Playwright with Google Chrome for the login window
- Plain JavaScript and CSS

## Project Structure

```text
placement/
  session.py     login window and saved session
  fetch.py       downloads blog posts
  files.py       downloads and reads linked lists
  companies.py   merges company name spellings
  parse.py       reads one post
  build.py       combines everything into statistics
  changes.py     compares the data before and after a sync
  app.py         local web server
  static/        web pages
    ui.js        shared text, links, tooltips and page state
    tables.js    sortable tables and filters
    charts.js    charts
    search.js    search window
    pages.js     overview, what's new, days, posts, data notes
    people.js    students and companies
    app.js       page switching, loading and syncing
tests/           focused tests
data/            private, ignored by git
```

## Core Workflow

```text
IITB SSO login
  |
  v
data/posts.json and data/files/
  |
  v
data/derived.json
  |
  v
http://127.0.0.1:5050
```

## Run Locally

### 1. Install

```bash
python3 -m venv .venv
.venv/bin/pip install -r requirements.txt
```

### 2. Start the website

```bash
.venv/bin/python -m placement.app
```

### 3. Open it

```text
http://127.0.0.1:5050
```

### 4. Get the data

1. Press `Sync`
2. Sign in if the page asks you to
3. Wait for the login window to close by itself

## Other Commands

Run the tests:

```bash
.venv/bin/python -m pytest
```

The page tests need Google Chrome and are skipped without it.

Download every post again, which also drops deleted posts:

```bash
.venv/bin/python -m placement.fetch --full
```

Rebuild the statistics after editing the code:

```bash
.venv/bin/python -m placement.build
```

## Fixing a Duplicate Company

1. Add a line to `ALIASES` in `placement/companies.py`
2. Run `placement.build`
3. Reload the page

## Limitations

- Selection posts never name the company
- The company shown is inferred from the day and the interview lists
- Some interview days are estimated from when lists were posted
- These inferences are not checked against real offers
- A missing selection does not prove a student is unplaced
- Scanned lists cannot be read
- `data/` holds personal data of students, so keep it private
