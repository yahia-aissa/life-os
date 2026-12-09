import { createKernel } from "@life-os/kernel";
import { describe, expect, it } from "vitest";
import { notesModule } from "./manifest";
import { backlinks, createNotesService, extractTags, extractWikiLinks, preview, similarNotes } from "./service";

describe("note parsing", () => {
  it("extracts wiki links and tags", () => {
    const text = "أضف إلى [[خطة رمضان 1448]] و [[ملخص الكتاب]] و[[خطة رمضان 1448]] #كتب #أفكار_جديدة لا#وسم";
    expect(extractWikiLinks(text)).toEqual(["خطة رمضان 1448", "ملخص الكتاب"]);
    expect(extractTags(text)).toEqual(["كتب", "أفكار_جديدة"]);
  });

  it("builds previews without repeating the title", () => {
    expect(preview({ title: "عنوان", text: "عنوان\nسطر أول" })).toBe("سطر أول");
  });
});

describe("notes service", () => {
  it("creates, saves, links and finds backlinks", async () => {
    const kernel = await createKernel({ modules: [notesModule], dbName: `notes-${Math.random()}` });
    const service = createNotesService(kernel.context("notes"));
    const a = await service.create({ title: "خطة رمضان 1448" });
    const b = await service.create({ title: "ملخص العادات الذرية" });
    await service.saveContent(b.id, b.title, {}, "ربط الفكرة بـ [[خطة رمضان ١٤٤٨]] #كتب");
    // Arabic-normalized title match works even with different digit/letter forms
    const opened = await service.openByTitle("خطه رمضان 1448");
    expect(opened.id).toBe(a.id);

    // [[…]] written with Arabic-Indic digits still resolves
    expect(backlinks(await service.notes.list(), (await service.notes.get(a.id))!).map((n) => n.title)).toEqual(["ملخص العادات الذرية"]);

    const created = await service.openByTitle("فكرة جديدة");
    expect(created.title).toBe("فكرة جديدة");
    expect((await service.search("العادات")).map((n) => n.id)).toEqual([b.id]);
    kernel.close();
  });

  it("suggests similar notes by shared tags", () => {
    const n = (id: string, title: string, tags: string[]) => ({ id, title, tags, text: "", wikiLinks: [], content: null, pinned: false, inbox: false, createdAt: "", updatedAt: "", deletedAt: null });
    const all = [n("1", "أ", ["كتب", "عادات"]), n("2", "ب", ["كتب", "عادات"]), n("3", "ج", ["كتب"]), n("4", "د", ["طبخ"])];
    expect(similarNotes(all, all[0]!).map((x) => x.id)).toEqual(["2", "3"]);
  });
});
