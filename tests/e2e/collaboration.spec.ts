import { expect, test, type Page } from "@playwright/test";

const api = process.env.AUTHORHUB_TEST_SUPABASE_URL;
const key = process.env.AUTHORHUB_TEST_SUPABASE_KEY;
const web = process.env.AUTHORHUB_TEST_URL;
const disposable = (address?: string) =>
  !!address &&
  ["localhost", "127.0.0.1", "[::1]"].includes(new URL(address).hostname);

async function signIn(page: Page, email: string, password: string) {
  await page.goto("/sign-in");
  await page.getByLabel("Email", { exact: true }).fill(email);
  await page.getByLabel("Password", { exact: true }).fill(password);
  await page.getByRole("button", { name: "Sign in", exact: true }).click();
  await expect(page).toHaveURL(/library/);
}

test("a book-only reviewer tracks feedback and owns their private profile", async ({
  browser,
  page: owner,
  request,
}) => {
  test.skip(
    !disposable(api) || !disposable(web) || !key,
    "Requires explicitly configured disposable loopback Supabase and app.",
  );
  const revision = Date.now();
  const password = "Disposable-Test-Password-123!";
  const emails = ["owner", "reviewer", "outsider"].map(
    (role) => `${role}-${revision}@example.test`,
  );
  const ids: string[] = [];
  for (const email of emails) {
    const signup = await request.post(`${api}/auth/v1/signup`, {
      headers: { apikey: key! },
      data: { email, password },
    });
    expect(signup.ok(), "Disposable signup failed").toBeTruthy();
    const data = await signup.json();
    ids.push(data.user?.id ?? data.id);
    expect(ids.at(-1)).toMatch(/^[0-9a-f-]{36}$/);
  }

  const reviewer = await browser.newPage({ baseURL: web });
  const outsider = await browser.newPage({ baseURL: web });
  try {
    await signIn(owner, emails[0], password);
    await signIn(reviewer, emails[1], password);
    await signIn(outsider, emails[2], password);

    await owner
      .getByLabel("Title", { exact: true })
      .fill(`Private textbook ${revision}`);
    await owner
      .getByRole("button", { name: "Create book", exact: true })
      .click();
    await expect(owner).toHaveURL(/books\//);
    await owner.getByLabel("New chapter title").fill("Private chapter");
    await owner.getByRole("button", { name: "+ Add chapter" }).click();
    const editor = owner.getByRole("textbox", {
      name: "Chapter manuscript editor",
    });
    await expect(editor).toBeVisible();
    await editor.fill("Synthetic manuscript prose.");
    await expect(
      owner.getByRole("status").filter({ hasText: "All changes saved" }),
    ).toBeVisible();
    const nodeId = new URL(owner.url()).searchParams.get("node")!;
    const bookId = new URL(owner.url()).pathname.split("/").at(-1)!;
    const team = `/books/${bookId}/team?chapter=${nodeId}`;

    await outsider.goto(team);
    await expect(
      outsider.getByRole("heading", { name: "Textbook team" }),
    ).toHaveCount(0);
    await owner.getByRole("link", { name: "Team & review" }).click();
    await owner.getByLabel("Existing AuthorHub account ID").fill(ids[1]);
    await owner.getByRole("button", { name: "Give reviewer access" }).click();
    await expect(owner.getByText("Reviewer access added.")).toBeVisible();

    await reviewer.goto(team);
    await expect(
      reviewer.getByRole("heading", { name: "Textbook team" }),
    ).toBeVisible();
    await reviewer.getByRole("link", { name: "Open chapter" }).click();
    await expect(
      reviewer.getByRole("textbox", { name: "Read-only chapter manuscript" }),
    ).toContainText("Synthetic manuscript prose.");
    await expect(
      reviewer.getByRole("button", { name: "Save snapshot" }),
    ).toHaveCount(0);
    await expect(
      reviewer.getByRole("button", { name: "+ Add chapter" }),
    ).toHaveCount(0);
    await reviewer.getByRole("link", { name: "Team & review" }).click();

    await reviewer.getByLabel("Display name").fill("Synthetic reviewer");
    await reviewer.getByLabel("Credentials").fill("NRP");
    await reviewer
      .getByLabel("Short bio")
      .fill("A test profile for the review pilot.");
    await reviewer
      .getByLabel(/Photo \(PNG or JPEG/)
      .setInputFiles("tests/fixtures/figure.png");
    await reviewer
      .getByRole("button", { name: "Save my contributor profile" })
      .click();
    await expect(
      reviewer.getByText("Contributor profile saved."),
    ).toBeVisible();
    const photo = `/api/books/${bookId}/contributors/${ids[1]}/photo`;
    const image = await reviewer.request.get(photo);
    expect(image.status()).toBe(200);
    expect(image.headers()["content-type"]).toBe("image/png");
    expect(image.headers()["cache-control"]).toContain("no-store");
    expect((await outsider.request.get(photo)).status()).toBe(404);
    expect((await request.get(photo)).status()).toBe(404);

    await reviewer
      .getByLabel("Review decision")
      .selectOption("changes_requested");
    await reviewer
      .getByLabel("Review notes")
      .fill("Clarify the final example.");
    await reviewer
      .getByRole("button", { name: /Submit review for version/ })
      .click();
    await expect(
      reviewer.getByText("Clarify the final example."),
    ).toBeVisible();

    await owner.reload();
    await expect(owner.getByText("Clarify the final example.")).toBeVisible();
    await expect(
      owner.getByRole("link", { name: /Private chapter Changes requested/ }),
    ).toBeVisible();
    await owner.getByText("Manage access", { exact: true }).click();
    await owner.getByRole("checkbox", { name: /Remove book access/ }).check();
    await owner.getByRole("button", { name: "Revoke reviewer access" }).click();
    await expect(owner.getByText("Clarify the final example.")).toBeVisible();
    await expect(owner.getByText(/Former contributor/)).toBeVisible();
    await reviewer.goto(team);
    await expect(
      reviewer.getByRole("heading", { name: "Textbook team" }),
    ).toHaveCount(0);
    expect((await reviewer.request.get(photo)).status()).toBe(404);
  } finally {
    await reviewer.close();
    await outsider.close();
  }
});
