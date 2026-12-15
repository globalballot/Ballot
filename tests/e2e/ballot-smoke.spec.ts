import { expect, test } from "@playwright/test";

test.describe("Ballot public, security, and auth-guard smoke tests", () => {
  test("GET /api/health returns 200 JSON with strict security and cache headers", async ({
    request,
  }) => {
    const response = await request.get("/api/health");
    expect(response.status()).toBe(200);

    const headers = response.headers();
    expect(headers["x-content-type-options"]).toBe("nosniff");
    expect(headers["x-frame-options"]).toBe("DENY");
    expect(headers["cache-control"]).toContain("no-store");

    const body = (await response.json()) as {
      status?: string;
      timestampUtc?: string;
    };
    expect(body.status).toBe("ok");
    expect(typeof body.timestampUtc).toBe("string");
    expect(Number.isNaN(Date.parse(body.timestampUtc ?? ""))).toBe(false);
  });

  test("home page loads Ballot branding, status tabs, and zero console/page errors", async ({
    page,
  }) => {
    const consoleErrors: string[] = [];
    const pageErrors: string[] = [];

    page.on("console", (msg) => {
      if (msg.type() === "error") {
        consoleErrors.push(msg.text());
      }
    });
    page.on("pageerror", (err) => {
      pageErrors.push(err.message);
    });

    await page.goto("/");

    await expect(page).toHaveTitle(/Ballot/);
    await expect(
      page.getByRole("heading", { level: 1, name: /Ballot:/i })
    ).toBeVisible();
    await expect(page.getByRole("link", { name: "Open Polls" })).toBeVisible();
    await expect(
      page.getByRole("link", { name: "Closed Results" })
    ).toBeVisible();

    expect(consoleErrors).toEqual([]);
    expect(pageErrors).toEqual([]);
  });

  test("unauthenticated visits to /create and /admin/moderation redirect to /login", async ({
    page,
  }) => {
    await page.goto("/create");
    await expect(page).toHaveURL(/\/login\?next=%2Fcreate/);

    await page.goto("/admin/moderation");
    await expect(page).toHaveURL(/\/login\?next=%2Fadmin%2Fmoderation/);
  });

  test("unauthenticated POST /api/polls returns 401", async ({ request }) => {
    const response = await request.post("/api/polls", {
      data: {},
    });
    expect(response.status()).toBe(401);
  });

  test("open poll detail hides tallies until closure when an open poll exists", async ({
    page,
  }) => {
    await page.goto("/?status=open");

    const firstPollLink = page.locator('article h3 a[href^="/polls/"]').first();
    const count = await firstPollLink.count();
    if (count === 0) {
      await expect(
        page.getByRole("link", { name: "Create a Poll" }).first()
      ).toBeVisible();
      return;
    }

    await firstPollLink.click();
    await expect(
      page.getByText("Results remain hidden until closure")
    ).toBeVisible();
    await expect(page.getByText("Published Final Results")).toHaveCount(0);
    await expect(page.getByRole("progressbar")).toHaveCount(0);
  });
});
