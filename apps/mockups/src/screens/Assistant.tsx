import { Badge, Button, Card, Checkbox, Icon } from "@life-os/ui";
import { Frame } from "../kit";

export function AssistantScreen() {
  return (
    <Frame active="assistant">
      <div className="mx-auto grid max-w-6xl gap-4 lg:grid-cols-[1fr_280px]">
        <div className="flex min-h-[calc(100dvh-4rem)] flex-col">
          <div className="mb-4 flex items-center gap-3">
            <span className="grid size-10 place-items-center rounded-2xl bg-accent text-on-accent"><Icon name="sparkles" /></span>
            <div>
              <h1 className="text-lg font-bold">المساعد</h1>
              <p className="text-xs text-muted">يرى مهامك وعاداتك وأهدافك وملاحظاتك — ولا يغيّر شيئاً دون موافقتك.</p>
            </div>
          </div>

          <div className="flex-1 space-y-5">
            {/* user — own messages sit on the end side in RTL chat */}
            <div className="flex justify-end">
              <div className="max-w-[80%] rounded-2xl rounded-se-md bg-accent px-4 py-3 text-sm leading-7 text-on-accent">
                خطّط لي يوم غد. عندي موعد الطبيب الساعة 11 وأريد التقدم في المتجر.
              </div>
            </div>
            {/* assistant */}
            <div className="flex justify-start">
              <div className="w-full max-w-[88%] space-y-3">
                <div className="rounded-2xl rounded-ss-md border border-line bg-surface px-4 py-3 text-sm leading-7">
                  غداً الخميس عادةً أقل أيامك إنتاجية، لذا جعلت الخطة خفيفة: كتلة عمل واحدة قبل الموعد، والمهمة المؤجلة منذ أسبوع («اختيار مزود الدفع») في البداية لأنها تفتح بقية المشروع.
                </div>
                <Card className="border-accent/40 p-4">
                  <div className="mb-3 flex items-center justify-between">
                    <p className="flex items-center gap-2 text-sm font-semibold"><Icon name="calendar" className="size-4 text-accent" />خطة الخميس 10 ديسمبر</p>
                    <Badge tone="warn">بانتظار موافقتك</Badge>
                  </div>
                  <ul className="space-y-2 text-sm">
                    {[
                      ["8:30 – 9:00", "روتين الصباح", "موجود"],
                      ["9:00 – 10:30", "وقت عميق: اختيار مزود الدفع (مقارنة 3 خيارات)", "حجز وقت"],
                      ["11:00 – 12:00", "موعد الطبيب", "موجود"],
                      ["15:00 – 15:30", "كتابة وصف 5 منتجات", "مهمة جديدة"],
                      ["مساءً", "اتصل بأحمد", "نقل من اليوم"],
                    ].map(([t, x, k]) => (
                      <li key={x} className="flex items-center gap-3">
                        <Checkbox checked={k !== "موجود"} onChange={() => {}} label={x ?? ""} />
                        <span className="w-24 shrink-0 text-xs text-muted">{t}</span>
                        <span className="flex-1">{x}</span>
                        <Badge tone={k === "موجود" ? "neutral" : "accent"}>{k}</Badge>
                      </li>
                    ))}
                  </ul>
                  <div className="mt-4 flex flex-wrap gap-2 border-t border-line pt-3">
                    <Button size="sm"><Icon name="check" className="size-4" />اعتماد 3 تغييرات</Button>
                    <Button size="sm" variant="subtle">تعديل</Button>
                    <Button size="sm" variant="ghost">رفض</Button>
                  </div>
                </Card>
              </div>
            </div>
          </div>

          <div className="sticky bottom-0 mt-6 bg-canvas pb-2 pt-2">
            <div className="mb-2 flex flex-wrap gap-2">
              {["خطّط يومي", "راجع أسبوعي", "ماذا أقرأ بعد؟", "لماذا أتأخر في هدفي؟", "التقط فكرة"].map((c) => (
                <span key={c} className="rounded-full border border-line bg-surface px-3 py-1.5 text-xs text-muted">{c}</span>
              ))}
            </div>
            <div className="flex items-center gap-2 rounded-2xl border border-line bg-surface p-2 shadow-sm">
              <span className="flex-1 px-3 text-sm text-faint">اكتب أو تحدّث… «أضف عادة شرب الماء 8 أكواب يومياً»</span>
              <Button size="icon" className="size-10"><Icon name="send" className="size-4 -scale-x-100" /></Button>
            </div>
          </div>
        </div>

        <div className="space-y-4">
          <Card>
            <p className="mb-3 flex items-center gap-2 text-sm font-semibold"><Icon name="brain" className="size-4 text-accent" />ما يعرفه عنك</p>
            <ul className="space-y-2 text-xs leading-relaxed text-muted">
              <li>• أكثر تركيزاً صباحاً، والخميس أقل أيامك إنتاجية</li>
              <li>• عطلتك الجمعة والسبت</li>
              <li>• يفضّل المهام الصغيرة (أقل من ساعة)</li>
              <li>• الأولوية هذا الربع: إطلاق المتجر</li>
            </ul>
            <Button size="sm" variant="ghost" className="mt-2 px-0 text-accent">تعديل الذاكرة</Button>
          </Card>
          <Card>
            <p className="mb-3 text-sm font-semibold">المحادثات</p>
            <ul className="space-y-2 text-sm">
              <li className="rounded-lg bg-accent/10 px-2 py-1.5 text-accent">خطة الخميس</li>
              <li className="px-2 text-muted">مراجعة نوفمبر</li>
              <li className="px-2 text-muted">ترتيب أهداف 2027</li>
            </ul>
          </Card>
          <Card>
            <p className="mb-1 text-sm font-semibold">الاستهلاك هذا الشهر</p>
            <p className="text-2xl font-bold">1.84$</p>
            <p className="text-xs text-muted">من سقف 10$ · 212 طلباً</p>
          </Card>
        </div>
      </div>
    </Frame>
  );
}
