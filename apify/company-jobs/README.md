# Company Career Page Jobs API

Get fresh job openings **straight from the companies**, not from a job board that copied them. The tool reads the public feeds behind career pages built with **Greenhouse, Lever, Ashby, SmartRecruiters and Recruitee**.

- **Search without a list.** Leave the companies empty and search about 350 tech companies by keyword, from OpenAI and Stripe to Spotify and Bosch.
- **Or bring your own companies.** Paste career page links, or just names.
- **Same columns everywhere.** Title, company, locations, remote, salary, department, posting date, apply link.
- **Never pay twice.** Turn on *Only new jobs* and a daily run returns only what appeared since the last one.
- **$2 per 1,000 jobs.** No monthly fee. Starting a run costs $0.00005, and jobs that do not match cost nothing.

## What people use it for

- Job boards and newsletters that need fresh, direct apply links.
- Sales teams: a company that hires ten salespeople is about to buy tools.
- Recruiters who follow the openings of a list of companies.
- Job seekers and AI agents that apply on the first day.
- Market research on pay ranges and remote work.

## Input

Remote data jobs posted this week at any company of the list:

```json
{ "keywords": ["data engineer", "analytics engineer"], "remoteOnly": true, "postedWithinDays": 7 }
```

All openings of three companies:

```json
{ "companies": ["https://boards.greenhouse.io/stripe", "https://jobs.lever.co/spotify", "ramp"] }
```

## Output

```json
{
  "title": "Senior Data Engineer",
  "company": "Example Inc",
  "location": "Paris, France | Remote - EU",
  "locations": ["Paris, France", "Remote - EU"],
  "remote": true,
  "department": "Data",
  "employmentType": "Full Time",
  "salaryMin": 80000,
  "salaryMax": 105000,
  "salaryCurrency": "EUR",
  "salaryInterval": "year",
  "postedAt": "2026-12-28T09:00:00.000Z",
  "url": "https://jobs.example.com/123",
  "source": "ashby"
}
```

## Get only new jobs every morning

1. Save your search as a task and turn on *Only new jobs*.
2. Add a daily schedule.
3. Send the results to Slack, Google Sheets or your own webhook from the Integrations tab.

## Good to know

- The newest jobs come first, up to *Maximum jobs*.
- The salary comes from the feed when the company gives it, otherwise from the pay range written in the ad. When there is none, the field is `null`. It is never guessed.
- A company that uses another hiring system (Workday, for example) is listed in the log as not found.
- Names of recruiters are not returned as fields.

## Questions

**My company is not found.** Open its career page, click a job and copy the link: if it contains greenhouse.io, lever.co, ashbyhq.com, smartrecruiters.com or recruitee.com, paste it in *Companies*.

**Something is missing?** Open an issue on the Issues tab with the company name.
