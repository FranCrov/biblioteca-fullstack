# Biblioteca oral defense guide

Show how a book moves from the admin form into MongoDB and back to the public catalog. Record verification results separately in the [STEP-21 tracker](step-21-academic-delivery.md).

## Demo sequence

| Role | What to show in Chrome | What to explain |
| --- | --- | --- |
| Visitor | Open the catalog and a book detail. Visit `/admin` signed out. | Browsing is public; administration requires a session and the `admin` role. |
| Reader | Register a dedicated review account. Show a visible login error, then sign in correctly. Try `/admin` and sign out. | New accounts are readers by default. A valid session does not grant admin rights. Logout returns to the home page. |
| Administrator | Create a synthetic book with a unique ISBN, edit it, and confirm both changes in the public catalog. Archive it, confirm it disappears publicly, then permanently delete only that test book. | Archival hides a record without deleting it. Loan availability is a separate field. Permanent deletion requires archival first. |

## Code walkthrough: creating one book

Follow the React form and its state into `POST /api/v1/books`. Show where Express checks the session and role, where it validates the input, and how the controller and persistence layer save the record. Finish with the public catalog reading the saved book back from MongoDB.

## Evidence and handoff

- In Chrome DevTools, capture `201` for creation, `400` for invalid input, `401` without a session, `403` as a reader, and `404` when requesting the archived book's public detail by ID.
- Rehearse only the optional features verified on the revision being delivered: Google sign-in, pagination, Swagger, role and session administration, cover upload, and catalog chat. For chat, show that an admin write requires confirmation.
- Before the exam, record the deployed frontend and backend URLs and their revisions. Send the repository and service links at least one week before the exam. Share dedicated review credentials privately, never in the repository or screenshots.
