# Configure cover storage for a local test

Biblioteca works without Supabase. Upload and replacement require storage configuration; the catalog and ordinary book edits do not.

1. Use a dedicated Supabase **Free** test project. Check current [plan limits](https://supabase.com/pricing) before enabling it; do not start a trial or upgrade.
2. In **Storage**, create a public bucket named `book-covers`. Set a 2 MiB object limit and allow `image/png` and `image/jpeg`. Do not grant anonymous uploads or deletes. Anyone with a cover URL can read it, so use only public test images.
3. In the backend's private environment, set `SUPABASE_URL` to the HTTPS project URL and `SUPABASE_SECRET_KEY` to its server-only `sb_secret_` key. Never put that key in frontend variables, version control, or chat.
4. In the admin panel, edit an active test book. Upload a cover, confirm it appears in the public catalog and detail, then replace it. Archive and verify it is hidden from the catalog, then permanently delete the test book and verify both managed objects are absent in Storage.

## If cleanup is interrupted

An old object stays recorded on the book until cleanup succeeds. The next replacement retries it before writing an image; permanent deletion also retries it. An interrupted upload or an ambiguous database result can leave a candidate object in Storage; the backend logs its URL without credentials. Before removing such objects manually, verify they are not referenced as current or retired by the test database. Do not switch project URLs or rename the bucket while references remain.
