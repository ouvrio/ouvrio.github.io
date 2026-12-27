# EU Tenders Monitor (TED)

Search public tenders from **TED**, the official journal of EU public procurement, and get one clean row per notice. It uses the official public API, so there is no scraping and no login.

## What you get

- Title, description, buyer, city and country
- **Deadline** (the earliest one when there are several lots) and publication date. `deadlineFor` says if it is for the tender or for the request to participate
- Estimated value, CPV codes, places of performance
- Links to the tender documents, the submission page, the notice and its PDF
- For awarded contracts: winners and awarded value

## Daily monitoring

Turn on **Only new notices**, save the run as a task and add a schedule. Each run returns only what earlier runs of the same search have not delivered, so you never pay twice for the same notice. Connect it to Google Sheets, Slack, email or a webhook from the Integrations tab.

## Price

**$0.002 per notice** saved. A run that finds nothing new costs you next to nothing. The run stops at the spending limit you set.

## Input

```json
{ "keywords": ["cloud", "data center"], "buyerCountries": ["FR", "DE"], "cpvCodes": ["72"], "publishedWithinDays": 7, "onlyNew": true }
```

Keywords are alternatives (one is enough). Countries, CPV codes, dates and stage are combined. CPV codes work with the first digits: `72` is all IT services, `45` all construction works.

## Output

```json
{
  "noticeId": "123456-2027",
  "title": "Hosting and cloud services",
  "buyerName": "Example City Council",
  "buyerCountry": "FRA",
  "publicationDate": "2027-01-04",
  "deadlineDate": "2027-02-01",
  "deadlineTime": "12:00:00+01:00",
  "mainCpv": "72000000",
  "estimatedValue": 296000,
  "estimatedCurrency": "EUR",
  "documentsUrl": "https://...",
  "noticeUrl": "https://ted.europa.eu/en/notice/-/detail/123456-2027"
}
```

(Made-up example.)

## Good to know

- Text stays in the language of the notice when TED has no translation. `noticeTitle` is translated by TED in all EU languages.
- Many buyers do not publish a value: the field is then empty. Placeholder amounts of 1 or less are treated as empty.
- When a notice only gives values per lot, `estimatedValue` is their sum.
- Contact names, emails and phone numbers are not returned.

Data: TED, Publications Office of the European Union, free to reuse. This tool is independent and not affiliated with the EU. Always check the official notice before you bid.
