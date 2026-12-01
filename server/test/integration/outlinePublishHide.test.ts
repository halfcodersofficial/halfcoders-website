import { beforeAll, describe, expect, it } from "vitest";
import { api, createAccount, owner, type TestAccount } from "../helpers/fixtures";
import { assignMentor, createCourse, enrol } from "../helpers/learning";

const inDays = (days: number) => new Date(Date.now() + days * 24 * 60 * 60_000).toISOString();

const itemRow = async (id: string) => (await owner.query(`SELECT "isPublished", "release" FROM learning.outline_item WHERE id = $1`, [id])).rows[0];

/**
 * Publish and hide on the Outline Maker. A bootcamp item goes live on its
 * date unless staff publish it early or hide it; a whole week can be hidden
 * on either course type. Students never receive what's hidden.
 */
describe("outline publish and hide", () => {
    let admin: TestAccount;
    let mentor: TestAccount;
    let student: TestAccount;

    beforeAll(async () => {
        [admin, mentor, student] = await Promise.all([createAccount("ADMIN"), createAccount("MENTOR"), createAccount("STUDENT")]);
        await api().get("/api/v1/auth/me").set("Cookie", student.cookie);
    });

    const addWeek = async (courseId: string) =>
        (await api().post("/api/v1/outline/weeks").set("Cookie", mentor.cookie).send({ courseId })).body.data.id as string;
    const addItem = async (weekId: string, body: object) =>
        (
            await api()
                .post("/api/v1/outline/items")
                .set("Cookie", mentor.cookie)
                .send({ weekId, title: "Arrays", ...body })
        ).body.data.id as string;
    const updateItem = (itemId: string, body: object) => api().patch(`/api/v1/outline/items/${itemId}`).set("Cookie", mentor.cookie).send(body);
    const updateWeek = (weekId: string, body: object) => api().patch(`/api/v1/outline/weeks/${weekId}`).set("Cookie", mentor.cookie).send(body);
    const studentOutline = async (slug: string) => (await api().get(`/api/v1/learning/courses/${slug}/outline`).set("Cookie", student.cookie)).body.data;

    const bootcamp = async () => {
        const course = await createCourse({ courseType: "BOOTCAMP" });
        await assignMentor(course.id, mentor.id);
        await enrol(student.id, course.id);
        return course;
    };

    describe("a bootcamp item", () => {
        it("goes live on its date until someone publishes or hides it", async () => {
            const course = await bootcamp();
            const weekId = await addWeek(course.id);
            const later = await addItem(weekId, { scheduledAt: inDays(3) });
            expect((await itemRow(later)).release).toBe("ON_DATE");

            const early = await updateItem(later, { release: "PUBLISHED" });
            expect(early.status).toBe(200);
            expect((await itemRow(later)).release).toBe("PUBLISHED");
            expect((await studentOutline(course.slug)).weeks[0].items[0]).toMatchObject({ id: later, release: "PUBLISHED" });

            await updateItem(later, { release: "HIDDEN" });
            expect((await studentOutline(course.slug)).weeks[0].items).toEqual([]);

            await updateItem(later, { release: "ON_DATE" });
            expect((await studentOutline(course.slug)).weeks[0].items).toHaveLength(1);
        });

        it("refuses the traditional publish switch", async () => {
            const course = await bootcamp();
            const itemId = await addItem(await addWeek(course.id), { scheduledAt: inDays(1) });
            const res = await updateItem(itemId, { isPublished: true });
            expect(res.status).toBe(400);
        });
    });

    it("refuses a release on a traditional item", async () => {
        const course = await createCourse({ courseType: "TRADITIONAL" });
        await assignMentor(course.id, mentor.id);
        const itemId = await addItem(await addWeek(course.id), {});
        const res = await updateItem(itemId, { release: "PUBLISHED" });
        expect(res.status).toBe(400);
    });

    it("publishes a bootcamp week's waiting items at once, leaving hidden ones and past ones alone", async () => {
        const course = await bootcamp();
        const weekId = await addWeek(course.id);
        const upcoming = await addItem(weekId, { scheduledAt: inDays(2) });
        const tba = await addItem(weekId, {});
        const past = await addItem(weekId, { scheduledAt: inDays(-1) });
        const hidden = await addItem(weekId, { scheduledAt: inDays(4) });
        const gap = await addItem(weekId, { kind: "NO_MODULE", title: "No module", scheduledAt: inDays(5) });
        await updateItem(hidden, { release: "HIDDEN" });

        const res = await api().patch(`/api/v1/outline/course/${course.id}/publish-all`).set("Cookie", mentor.cookie).send({ weekId });
        expect(res.status).toBe(200);
        expect(res.body.data.count).toBe(2);

        expect((await itemRow(upcoming)).release).toBe("PUBLISHED");
        expect((await itemRow(tba)).release).toBe("PUBLISHED");
        expect((await itemRow(past)).release).toBe("ON_DATE");
        expect((await itemRow(hidden)).release).toBe("HIDDEN");
        expect((await itemRow(gap)).release).toBe("ON_DATE");
    });

    it("keeps a hidden week, and everything in it, off the student outline", async () => {
        const course = await bootcamp();
        const shown = await addWeek(course.id);
        const hidden = await addWeek(course.id);
        await addItem(shown, { scheduledAt: inDays(1) });
        await addItem(hidden, { scheduledAt: inDays(8) });

        const res = await updateWeek(hidden, { isHidden: true });
        expect(res.status).toBe(200);
        expect(res.body.data.isHidden).toBe(true);
        expect((await studentOutline(course.slug)).weeks.map((week: { id: string }) => week.id)).toEqual([shown]);

        // Staff still see it, marked.
        const staff = await api().get(`/api/v1/outline/course/${course.id}`).set("Cookie", mentor.cookie);
        expect(staff.body.data.map((week: { isHidden: boolean }) => week.isHidden)).toEqual([false, true]);

        await updateWeek(hidden, { isHidden: false });
        expect((await studentOutline(course.slug)).weeks).toHaveLength(2);
    });

    it("carries publish and hide over when the course stops being a bootcamp", async () => {
        const course = await bootcamp();
        const weekId = await addWeek(course.id);
        const early = await addItem(weekId, { scheduledAt: inDays(6) });
        const hidden = await addItem(weekId, { scheduledAt: inDays(-2) });
        const onDate = await addItem(weekId, { scheduledAt: inDays(-1) });
        await updateItem(early, { release: "PUBLISHED" });
        await updateItem(hidden, { release: "HIDDEN" });

        const res = await api().patch(`/api/v1/courses/manage/${course.id}`).set("Cookie", admin.cookie).send({ courseType: "TRADITIONAL" });
        expect(res.status).toBe(200);

        expect(await itemRow(early)).toEqual({ isPublished: true, release: "ON_DATE" });
        expect(await itemRow(hidden)).toEqual({ isPublished: false, release: "ON_DATE" });
        expect(await itemRow(onDate)).toEqual({ isPublished: true, release: "ON_DATE" });
    });
});
