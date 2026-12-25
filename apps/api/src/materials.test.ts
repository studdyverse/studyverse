import assert from "node:assert/strict";
import { mkdtemp, readdir, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { after, before, describe, it } from "node:test";
import { contentDisposition, KEY_PATTERN } from "./lib/storage";
import { parseRange } from "./modules/materials";
import { makeApp, ORIGIN, signup } from "./test-helpers";

let dir: string;
before(async () => {
  dir = await mkdtemp(path.join(tmpdir(), "sv-lib-"));
});
after(async () => {
  await rm(dir, { recursive: true, force: true });
});

describe("range parsing", () => {
  it("handles the shapes browsers send for video seeking", () => {
    assert.deepEqual(parseRange("bytes=0-99", 1000), { start: 0, end: 99 });
    assert.deepEqual(parseRange("bytes=500-", 1000), { start: 500, end: 999 });
    assert.deepEqual(parseRange("bytes=-100", 1000), { start: 900, end: 999 });
    assert.deepEqual(parseRange("bytes=900-5000", 1000), { start: 900, end: 999 });
    for (const bad of ["bytes=1000-", "bytes=5-2", "bytes=-0", "bytes=-", "items=0-1", "bytes=a-b"]) {
      assert.equal(parseRange(bad, 1000), null, bad);
    }
  });
  it("builds a safe content-disposition and strict storage keys", () => {
    assert.match(contentDisposition('Notes "v2" é.pdf', true), /^inline; filename="Notes _v2_ _\.pdf"; filename\*=UTF-8''/);
    assert.equal(KEY_PATTERN.test("../../etc/passwd"), false);
    assert.equal(KEY_PATTERN.test("0b1c2d3e-0000-4000-8000-000000000000.mp4"), true);
  });
});

async function setup() {
  const ctx = await makeApp({ storageDir: dir, now: () => new Date("2026-06-01T00:00:00Z") });
  const admin = await signup(ctx.app, "admin@example.com");
  [...ctx.state.users.values()].find((u) => u.email === "admin@example.com")!.role = "ADMIN";
  const student = await signup(ctx.app, "student@example.com");
  const studentId = [...ctx.state.users.values()].find((u) => u.email === "student@example.com")!.id;
  const grantAccess = () =>
    ctx.state.subscriptions.set(studentId, { id: "s1", userId: studentId, plan: "YEARLY", status: "ACTIVE", currentPeriodEnd: new Date("2027-01-01T00:00:00Z") });

  const create = (cookies: Record<string, string>, body: object) =>
    ctx.app.inject({ method: "POST", url: "/api/admin/materials", headers: ORIGIN, cookies, payload: body });

  /** Full upload through the real signed URL, like the browser does. */
  async function uploadFile(name: string, content: Buffer, extra: Record<string, unknown> = {}) {
    const res = await create(admin.cookies, { title: "Kinematics", subject: "Physics", fileName: name, sizeBytes: content.length, ...extra });
    assert.equal(res.statusCode, 201, res.body);
    const { material, upload } = res.json();
    const url = new URL(upload.url);
    const put = await ctx.app.inject({
      method: "PUT",
      url: url.pathname + url.search,
      headers: { ...upload.headers, origin: "http://localhost:3000" },
      payload: content,
    });
    return { material, put, url };
  }
  const complete = (id: string) =>
    ctx.app.inject({ method: "POST", url: `/api/admin/materials/${id}/complete`, headers: ORIGIN, cookies: admin.cookies });
  const publish = (id: string, published = true) =>
    ctx.app.inject({ method: "PATCH", url: `/api/admin/materials/${id}`, headers: ORIGIN, cookies: admin.cookies, payload: { published } });

  return { ...ctx, admin, student, grantAccess, create, uploadFile, complete, publish };
}

describe("who can do what", () => {
  it("keeps upload and management admin-only", async () => {
    const c = await setup();
    const body = { title: "Notes", subject: "Physics", fileName: "a.pdf", sizeBytes: 10 };
    assert.equal((await c.create({}, body)).statusCode, 401);
    const asStudent = await c.create(c.student.cookies, body);
    assert.equal(asStudent.statusCode, 403);
    assert.equal(asStudent.json().error.code, "admin_only");
    assert.equal((await c.app.inject({ url: "/api/admin/materials", cookies: c.student.cookies })).statusCode, 403);
  });
  it("blocks the library for students without a paid plan, and opens it once they pay", async () => {
    const c = await setup();
    const blocked = await c.app.inject({ url: "/api/materials", cookies: c.student.cookies });
    assert.equal(blocked.statusCode, 402);
    assert.equal(blocked.json().error.code, "subscription_required");
    c.grantAccess();
    assert.equal((await c.app.inject({ url: "/api/materials", cookies: c.student.cookies })).statusCode, 200);
  });
  it("exposes the role on /api/me", async () => {
    const c = await setup();
    assert.equal((await c.app.inject({ url: "/api/me", cookies: c.admin.cookies })).json().user.role, "ADMIN");
    assert.equal((await c.app.inject({ url: "/api/me", cookies: c.student.cookies })).json().user.role, "STUDENT");
  });
});

describe("uploading", () => {
  it("rejects dangerous or oversized files before creating anything", async () => {
    const c = await setup();
    for (const fileName of ["virus.exe", "page.html", "x.svg"]) {
      const res = await c.create(c.admin.cookies, { title: "Bad file", subject: "Physics", fileName, sizeBytes: 10 });
      assert.equal(res.statusCode, 400, fileName);
      assert.equal(res.json().error.code, "invalid_file");
    }
    const big = await c.create(c.admin.cookies, { title: "Huge", subject: "Physics", fileName: "a.mp4", sizeBytes: 2 * 1024 ** 3 });
    assert.equal(big.statusCode, 400);
    assert.equal(c.state.materials.size, 0);
  });
  it("uploads, verifies, publishes, and lets a subscriber download the exact bytes", async () => {
    const c = await setup();
    const content = Buffer.from("%PDF-1.4 pretend notes ".repeat(200));
    const { material, put } = await c.uploadFile("Thermo notes.pdf", content);
    assert.equal(put.statusCode, 200);
    assert.equal(put.headers["access-control-allow-origin"], "http://localhost:3000");

    assert.equal((await c.publish(material.id)).statusCode, 409); // not READY yet
    const done = await c.complete(material.id);
    assert.equal(done.json().status, "READY");
    assert.equal((await c.publish(material.id)).json().published, true);

    c.grantAccess();
    const list = (await c.app.inject({ url: "/api/materials", cookies: c.student.cookies })).json();
    assert.equal(list.materials.length, 1);
    assert.deepEqual(list.subjects, ["Physics"]);

    const file = await c.app.inject({ url: `/api/materials/${material.id}/file`, cookies: c.student.cookies });
    assert.equal(file.statusCode, 200);
    assert.equal(file.headers["content-type"], "application/pdf");
    assert.match(String(file.headers["content-disposition"]), /^inline;/);
    assert.deepEqual(file.rawPayload, content);
    const dl = await c.app.inject({ url: `/api/materials/${material.id}/file?download=1`, cookies: c.student.cookies });
    assert.match(String(dl.headers["content-disposition"]), /^attachment;/);
  });
  it("streams video ranges so the player can seek", async () => {
    const c = await setup();
    const video = Buffer.from(Array.from({ length: 5000 }, (_, i) => i % 251));
    const { material } = await c.uploadFile("lesson.mp4", video, { title: "Lesson 1" });
    await c.complete(material.id);
    await c.publish(material.id);
    c.grantAccess();

    const part = await c.app.inject({ url: `/api/materials/${material.id}/file`, cookies: c.student.cookies, headers: { range: "bytes=1000-1999" } });
    assert.equal(part.statusCode, 206);
    assert.equal(part.headers["content-range"], "bytes 1000-1999/5000");
    assert.equal(part.headers["accept-ranges"], "bytes");
    assert.deepEqual(part.rawPayload, video.subarray(1000, 2000));
    const tail = await c.app.inject({ url: `/api/materials/${material.id}/file`, cookies: c.student.cookies, headers: { range: "bytes=-100" } });
    assert.deepEqual(tail.rawPayload, video.subarray(4900));
    const bad = await c.app.inject({ url: `/api/materials/${material.id}/file`, cookies: c.student.cookies, headers: { range: "bytes=9000-" } });
    assert.equal(bad.statusCode, 416);
  });
  it("hides unpublished files from students but not from the admin", async () => {
    const c = await setup();
    const { material } = await c.uploadFile("draft.pdf", Buffer.from("draft"));
    await c.complete(material.id);
    c.grantAccess();
    assert.equal((await c.app.inject({ url: `/api/materials/${material.id}`, cookies: c.student.cookies })).statusCode, 404);
    assert.equal((await c.app.inject({ url: `/api/materials/${material.id}`, cookies: c.admin.cookies })).json().title, "Kinematics");
    assert.equal((await c.app.inject({ url: "/api/materials", cookies: c.student.cookies })).json().materials.length, 0);
    assert.equal((await c.app.inject({ url: `/api/materials/${material.id}/file`, cookies: c.student.cookies })).statusCode, 404);
    assert.equal((await c.app.inject({ url: `/api/materials/${material.id}/file`, cookies: c.admin.cookies })).statusCode, 200);
  });
  it("filters by subject, kind and search", async () => {
    const c = await setup();
    for (const [name, title, subject] of [["a.pdf", "Optics notes", "Physics"], ["b.mp4", "Organic lesson", "Chemistry"]] as const) {
      const { material } = await c.uploadFile(name, Buffer.from("x".repeat(50)), { title, subject });
      await c.complete(material.id);
      await c.publish(material.id);
    }
    c.grantAccess();
    const get = async (qs: string) => (await c.app.inject({ url: `/api/materials?${qs}`, cookies: c.student.cookies })).json();
    assert.equal((await get("")).materials.length, 2);
    assert.deepEqual((await get("")).subjects, ["Chemistry", "Physics"]);
    assert.equal((await get("subject=physics")).materials[0].title, "Optics notes");
    assert.equal((await get("kind=VIDEO")).materials[0].title, "Organic lesson");
    assert.equal((await get("q=optic")).materials.length, 1);
  });
});

describe("upload safety", () => {
  it("rejects forged, expired, mismatched and oversized uploads and leaves no file behind", async () => {
    const c = await setup();
    const content = Buffer.from("A".repeat(300));
    const res = await c.create(c.admin.cookies, { title: "Safe check", subject: "Physics", fileName: "z.pdf", sizeBytes: 300 });
    const { upload } = res.json();
    const url = new URL(upload.url);
    const put = (search: string, payload: Buffer) =>
      c.app.inject({ method: "PUT", url: url.pathname + search, headers: { ...upload.headers, origin: "http://localhost:3000" }, payload });

    const forged = new URLSearchParams(url.search);
    forged.set("sig", "0".repeat(64));
    assert.equal((await put(`?${forged}`, content)).statusCode, 403);

    const expired = new URLSearchParams(url.search);
    expired.set("exp", "1000");
    assert.equal((await put(`?${expired}`, content)).statusCode, 403);

    const bigger = new URLSearchParams(url.search);
    bigger.set("size", "9999999");
    assert.equal((await put(`?${bigger}`, content)).statusCode, 403); // signature covers size

    assert.equal((await put(url.search, Buffer.from("A".repeat(299)))).statusCode, 400); // header says 299, link says 300
    const leftovers = (await readdir(dir)).filter((f) => f.includes(String(res.json().material.id)));
    assert.deepEqual(leftovers, []);
    assert.equal((await c.complete(res.json().material.id)).statusCode, 409); // nothing arrived
  });
  it("deletes the stored file together with its record", async () => {
    const c = await setup();
    const { material } = await c.uploadFile("gone.pdf", Buffer.from("bye"));
    assert.ok((await readdir(dir)).some((f) => f.startsWith(material.id)));
    const del = await c.app.inject({ method: "DELETE", url: `/api/admin/materials/${material.id}`, headers: ORIGIN, cookies: c.admin.cookies });
    assert.equal(del.statusCode, 204);
    assert.ok(!(await readdir(dir)).some((f) => f.startsWith(material.id)));
    assert.equal(c.state.materials.size, 0);
  });
  it("answers the browser's CORS preflight only for the site's own origin", async () => {
    const c = await setup();
    const res = await c.app.inject({ method: "OPTIONS", url: "/api/storage/local/0b1c2d3e-0000-4000-8000-000000000000.mp4", headers: { origin: "http://localhost:3000" } });
    assert.equal(res.statusCode, 204);
    assert.equal(res.headers["access-control-allow-origin"], "http://localhost:3000");
    assert.equal(res.headers["access-control-allow-methods"], "PUT, OPTIONS");
  });
});

