# Scout frontend design

## Accepted direction — 8 October 2026

Abhinav selected the second (neutral Grok-style) image reference, retaining the top-right **New Chat** placement from the first reference. This supersedes the earlier CFIN slate visual direction. The reference governs appearance; Scout's expense workflow and permission boundaries remain authoritative.

## Visual system

| Role | Token |
| --- | --- |
| Sidebar / canvas | `#F7F7F8` |
| Main surface | `#FFFFFF` |
| Text | `#25262A` |
| Supporting text | `#696B73` |
| Borders | `#E7E7EB` |
| Selected navigation accent | `#6353AD` |

Locally bundled Inter Variable; 13–14px interface text, 21–24px section headings, 27–32px page titles. Left-aligned heading and composer sit centrally in the available main space. The Scout wordmark replaces the reference's brand. No browser chrome, promotional footer, model switcher or unsupported tools are copied.

```text
[ Scout        ] [                                      New Chat ]
[ Chat         ] [                                              ]
[ Inbox        ] [       Unlearn traditional expenses.            ]
[ Integrations ] [       [ Expense report | Policy question ]     ]
[ Past Chats   ] [       [ Shared composer                  ]     ]
[ Saved chats  ] [       [ Attach · Microphone          Send ]     ]
[ Company policy] [                                              ]
[ Role / profile] [                                              ]
```

Opening a saved report puts Scout alongside the report, with original receipts and editable expense facts available for review. On mobile, navigation opens in a drawer and the report stacks below chat. Past Chats lists saved report conversations and policy-only conversations. New Chat opens a fresh conversation; policy conversations can be reopened by their first question.

## Content and interaction

- Keep task copy short. Show explanations at the relevant decision instead of repeating them across panels.
- Policy is one document, grouped into five sections with anchor navigation; clauses are fully visible. Render policy tables, lists and emphasis without changing the source wording.
- Integrations contains a compact Gmail tile. Connection and scan states come from the API. Report-window consent appears only when the user chooses to find receipts. No scan runs merely by opening the page.
- The Employee/Manager role toggle remains in the sidebar. Manager view excludes employee drafts and Gmail controls.
- Changing navigation preserves the active chat, unsaved form inputs and receipt selection. New Chat explicitly starts a fresh intake.
- Header confirmation, correction review, submission preview and manager approval remain explicit actions. Amount calculations and eligibility remain on the backend.
- Status colours accompany text; no invented confidence or production readiness claims.

React/Vite and the existing API are retained. Voice uses the privately supplied ElevenLabs key. OpenAI policy answers retain the existing enablement flags and persistent budget. Nothing is deployed.


## Composer behavior

- Receipt attachment is always available. Before a report exists, files are staged in the tab with a clear unsaved notice; confirmation creates the report and then uploads the files. Failed uploads retain the selection for retry. Existing evidence deduplication and ownership checks apply.
- Expense report / Policy question choices make routing explicit. Saved reports retain a policy composer with report or selected-expense context. Policy answers show saved citations; current-policy links navigate to the cited section. There is no implicit report submission or approval from chat.
- Microphone starts only on a click. Stop transcribes; Cancel and navigation stop capture. The transcript appends to the editable draft and never auto-sends. Recording/transcribing indicators, permission errors and typed fallback are visible.
- Company policy is a secondary sidebar reference and a contextual link in policy responses, with the existing single navigable document. The composer has no policy or voice footer. Employee grade labels are A: Analyst, B: Senior Analyst, C: Manager; stored grade codes and authorization remain unchanged. Organization policy administration remains future work.
