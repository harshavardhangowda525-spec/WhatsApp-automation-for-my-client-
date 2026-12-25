# Testing

Start the local database as described in the README, then:

```bash
npm test
```

Run `npm run test:unit` alone if you have no database. Do not run the worker, or a second copy of the integration tests, at the same time: they share one queue and would take each other's messages. The integration tests refuse to run against anything but a local database.

## Results, 24 December 2026

| Check | Result |
|---|---|
| Unit tests | 88 of 88 passed |
| Integration tests, on a real local Postgres | 57 of 57 passed |
| Same access and booking tests against the hosted Neon database | 16 access tests and 4 booking tests passed |
| Type check, production build | Passed |
| `npm audit`, production packages | 0 vulnerabilities |
| Browser run of the production build | Every page opened on desktop and phone sizes without console errors; booking, conflict, takeover, calendar and settings changes worked |
| Signed webhooks over HTTP, production build, stand-in Meta server | Acknowledged in about 25 ms; replies in 80 to 130 ms with the built-in engine |

## Acceptance scenarios

| Scenario | Automated test (`tests/integration`) |
|---|---|
| Asks for consultation fees; opening hours | receptionist: answers fees, hours, location and FAQs |
| Requests an appointment tomorrow, selects a slot, confirms | receptionist: books end to end |
| Appointment appears in the dashboard | Checked in the browser; live updates confirmed |
| Two patients attempt the same slot | receptionist: one wins, the other gets alternatives; 20 simultaneous transactions produce one booking; the database refuses an overlap |
| Reschedules; cancels | receptionist: reschedules atomically; cancels after showing the policy |
| Communicates in Kannada | receptionist: books in Kannada |
| Asks an unsupported question | receptionist: does not guess and flags it for staff |
| Requests medical advice; a human | receptionist: declines medical advice; hands over to a person |
| Duplicate webhook events | external: ignores duplicate deliveries |
| WhatsApp delivery fails temporarily | external: retries a rate-limited message without duplicating it |
| AI provider becomes unavailable | external: falls back to the built-in engine |
| Unauthorized appointment access | receptionist: never reveals another patient's appointment; access: row level security |

## Not tested yet

These ran only against stand-ins or not at all:

- Real patient messages through Meta's WhatsApp API, and template approval (the credentials, webhook verification and connection check have passed against Meta)
- Real Gemini or OpenAI replies. Groq was tried with short conversations in English, Kannada and Hindi: replies took 0.5 to 2 seconds
- Copying to a real Google Calendar
- Deployment to Render
- Kannada and Hindi wording has not been reviewed by a native speaker
