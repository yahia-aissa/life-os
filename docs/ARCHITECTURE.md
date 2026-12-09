# البنية المعمارية — Life OS

## الطبقات

```
apps/web (App Shell)      ← يسجّل الوحدات، يبني المسارات من الـ manifests
   │
modules/* (الوحدات)        ← planning, habits, notes, goals, reviews, learning, analytics, ai
   │   (لا تستورد بعضها أبداً)
packages/ui               ← نظام التصميم RTL
packages/kernel           ← العقد، السجل، الأحداث، الروابط، التخزين المحلي
```

## عقد الوحدة (Module Contract)

كل وحدة تصدّر `defineModule({...})` يحتوي:

| الحقل | الوظيفة |
|---|---|
| `id` | معرّف ثابت للأبد (يدخل في أسماء الجداول) |
| `storage.tables` | جداول الوحدة (Dexie schema)، تُسبق تلقائياً بـ `<id>_` |
| `nav` / `routes` | عناصر القائمة والصفحات |
| `widgets` | بطاقات في لوحة "اليوم" أو التحليلات |
| `subscriptions` | الاستماع لأحداث الوحدات الأخرى |
| `aiTools` | أدوات يستعملها المساعد الذكي (Zod للتحقق، `mutates` يفرض موافقة المستخدم) |
| `reviewQuestions` | أسئلة تُضاف للمراجعات الدورية |
| `dependsOn` | اعتماديات صلبة (نادرة — الأفضل الأحداث) |

## التواصل بين الوحدات

1. **الأحداث** — `ctx.events.emit("planning.task.completed", …)`؛ أي وحدة تستمع عبر `subscriptions`.
2. **الروابط** — `ctx.links.link({type:"note",id}, {type:"book",id}, "about")` بدل المفاتيح الأجنبية بين الوحدات.
3. **سجل النشاط** — النواة تسجل كل إنشاء/تعديل/حذف في `core_activity` (يغذي التحليلات والمساعد).

## التخزين

- Local-first: IndexedDB عبر Dexie. المخطط يُجمع من الوحدات عند الإقلاع، والإصدار يرتفع تلقائياً عند التغيير، وجداول الوحدات المُزالة تُحفظ.
- كل كيان: `id (UUID v7) · createdAt · updatedAt · deletedAt · meta`.
- المزامنة مع Supabase (Postgres) تُضاف خلف هذه الطبقة — انظر ADR-0003.
